/**
 * Chargement différé du monde 3D (THE_PLAN §4.5).
 *
 * startWorld() est appelé une fois par main.js. Il :
 * 1. branche le menu « Effets » (même en repli : il permet de réactiver la 3D) ;
 * 2. attend le premier affichage (requestIdleCallback, sinon setTimeout) : la 3D ne retarde jamais l'HTML ;
 * 3. détecte le niveau (boot/quality.js) ; en repli, retire le canvas et s'arrête là ;
 * 4. importe world/World.js (morceau séparé), crée le monde sur #world, branche le gouverneur,
 *    le mouvement réduit et le pont de données (bridge/data.js) ;
 * 5. émet tekkos:world-ready {quality}.
 * Ensuite, tekkos:quality change le niveau du monde ; « repli » le libère, un autre niveau le recrée.
 *
 * Sur la page fx-lab, c'est lab/fx-lab.js qui crée le monde (niveau, graine et données imposés).
 */
import { emit, on } from '../bridge/events.js';
import { initGalaxyData } from '../bridge/data.js';
import { registerPage } from '../bridge/pages.js';
import { syncQualityMenus, initQualityToggle } from '../ui/quality-toggle.js';
import { readFlags } from './flags.js';
import {
  createGovernor,
  detectQuality,
  getQuality,
  getSessionDowngrades,
  isLevel,
  lowerLevel,
  onReducedMotionChange,
  prefersReducedMotion,
  setQuality,
} from './quality.js';

const LAB_PAGE = 'fx-lab';

/**
 * @typedef {object} StartOptions
 * @property {string} [quality] niveau imposé (fx-lab) ; sinon détection
 * @property {number} [seed] graine des tirages ; sinon ?seed=, sinon 1
 * @property {boolean} [galaxyData] récupérer galaxy_data.php (vrai par défaut, faux dans fx-lab)
 * @property {boolean} [immediate] ne pas attendre l'inactivité du navigateur
 * @property {boolean} [lab] appel venant de fx-lab (pas de gouverneur, API de debug installée)
 */

const state = {
  /** @type {import('../world/World.js').World | null} */
  world: null,
  /** @type {Promise<import('../world/World.js').World | null> | null} */
  starting: null,
  /** @type {StartOptions} */
  options: {},
  /** @type {Array<() => void>} */
  offs: [],
  listening: false,
  /** @type {WeakSet<HTMLElement>} */
  labRoots: new WeakSet(),
};

// Contrôleur de la page fx-lab : déclaré au chargement du module, avant initPages() de main.js.
registerPage(LAB_PAGE, (root) => mountLab(root));

/**
 * Démarre le monde (idempotent : un second appel renvoie le même monde).
 * @param {StartOptions} [options]
 * @returns {Promise<import('../world/World.js').World | null>} null en repli ou en cas d'échec
 */
export function startWorld(options = {}) {
  initQualityToggle();
  listenQuality();
  if (!options.lab && currentPage() === LAB_PAGE) {
    const root = document.getElementById('page');
    if (root) mountLab(root);
    return Promise.resolve(null);
  }
  if (state.world) return Promise.resolve(state.world);
  if (state.starting) return state.starting;
  state.options = options;
  // Le drapeau est posé avant que launch() ne s'exécute : un tekkos:quality émis pendant le démarrage
  // ne doit pas lancer un second monde sur le même canvas.
  state.starting = Promise.resolve()
    .then(() => launch(options))
    .finally(() => {
      state.starting = null;
    });
  return state.starting;
}

/**
 * Libère le monde (passage en repli, ou vérification des fuites dans fx-lab).
 * @param {{keepCanvas?: boolean}} [options] keepCanvas : remettre un canvas neuf (sinon il est retiré)
 * @returns {{baseline: object, memory: object} | null} compteurs de renderer.info.memory après libération
 */
export function stopWorld({ keepCanvas = false } = {}) {
  const world = state.world;
  if (!world) {
    if (!keepCanvas) removeCanvas();
    return null;
  }
  state.world = null;
  state.offs.forEach((off) => off());
  state.offs = [];
  const report = world.dispose();
  // Un canvas dont le contexte a servi ne peut pas en recevoir un neuf : on le remplace.
  const fresh = createCanvas();
  world.canvas.replaceWith(fresh);
  if (!keepCanvas) fresh.remove();
  document.documentElement.dataset.world = 'off';
  return report;
}

/** @returns {import('../world/World.js').World | null} */
export function getWorld() {
  return state.world;
}

// --- Interne ---

async function launch(options) {
  if (!options.immediate) await afterFirstPaint();
  emitProgress(0.05);
  const flags = readFlags();
  const level = isLevel(options.quality) ? forceLevel(options.quality) : detectQuality().level;
  document.documentElement.dataset.quality = level;
  syncQualityMenus();
  if (level === 'repli') {
    removeCanvas();
    document.documentElement.dataset.world = 'off';
    return null;
  }

  const canvas = ensureCanvas();
  let world = null;
  try {
    emitProgress(0.1);
    const { World } = await import('../world/World.js');
    emitProgress(0.55);
    world = new World(canvas, {
      quality: level,
      reducedMotion: prefersReducedMotion(),
      seed: options.seed ?? flags.seed ?? 1,
      page: currentPage(),
    });
    const initializing = world.init();
    // Assets (GLB, HDRI) chargés par le LoadingManager pendant init() : de 55 à 90 %.
    const offAssets = world.assets?.onProgress((p) => emitProgress(0.55 + 0.35 * p));
    try {
      await initializing;
    } finally {
      offAssets?.();
    }
  } catch (error) {
    // WebGL indisponible malgré la détection, ou erreur de chargement : le site reste intact, sans 3D.
    if (import.meta.env.DEV) console.warn('Monde 3D indisponible', error);
    world?.dispose();
    removeCanvas();
    document.documentElement.dataset.world = 'off';
    return null;
  }
  if (world.disposed) return null;
  // « Sans 3D » choisi pendant le chargement : on n'installe pas le monde.
  if (getQuality() === 'repli') {
    world.dispose();
    removeCanvas();
    document.documentElement.dataset.world = 'off';
    return null;
  }

  state.world = world;
  state.offs.push(onReducedMotionChange((reduced) => world.setReducedMotion(reduced)));
  if (!options.lab) state.offs.push(startGovernor(world));
  if (options.galaxyData !== false) state.offs.push(initGalaxyData());
  if (import.meta.env.DEV || options.lab) {
    const { installDebug } = await import('./debug.js');
    state.offs.push(installDebug(world, { panel: flags.debug }));
  }

  document.documentElement.dataset.world = 'ready';
  emit('world-ready', { quality: level });
  // Régisseur des séquences (morceau séparé, chargé avec le monde) : jamais dans fx-lab, qui les joue lui-même.
  if (!options.lab) startDirector(world);
  return world;
}

/**
 * Charge le régisseur des séquences (M4 à M7) et le libère avec le monde.
 * @param {import('../world/World.js').World} world
 */
function startDirector(world) {
  import('../sequences/director.js')
    .then(({ createDirector }) => {
      if (state.world !== world || world.disposed) return;
      const director = createDirector(world);
      state.offs.push(() => director.dispose());
    })
    .catch((error) => {
      // Sans régisseur, l'interface reste complète : seules les séquences manquent.
      if (import.meta.env.DEV) console.warn('Séquences indisponibles', error);
    });
}

/** Réagit aux changements de niveau (menu « Effets », gouverneur, debug). */
function listenQuality() {
  if (state.listening) return;
  state.listening = true;
  on('quality', ({ quality, reason }) => {
    document.documentElement.dataset.quality = quality;
    // Niveau imposé par fx-lab au démarrage : c'est startWorld() qui s'en occupe.
    if (reason === 'lab') return;
    if (quality === 'repli') {
      stopWorld();
    } else if (state.world) {
      state.world.setQuality(quality);
    } else if (!state.starting) {
      startWorld({ ...state.options, quality, immediate: true });
    }
  });
}

/**
 * Gouverneur : médiane du temps d'image > 22 ms sur 2 s, baisse d'un niveau (jamais sous « basse »,
 * 2 fois au plus par session, jamais de remontée automatique).
 * @param {import('../world/World.js').World} world
 * @returns {() => void}
 */
function startGovernor(world) {
  const governor = createGovernor({ downgradesSoFar: getSessionDowngrades() });
  const offQuality = on('quality', () => governor.reset());
  const offFrame = world.addFrameListener((frameMs) => {
    if (!governor.sample(frameMs)) return;
    const next = lowerLevel(/** @type {any} */ (getQuality() ?? world.quality));
    if (next && next !== 'repli') setQuality(next, 'governor');
  });
  return () => {
    offQuality();
    offFrame();
  };
}

/** Niveau imposé par fx-lab : retenu comme niveau courant sans être mémorisé. */
function forceLevel(level) {
  setQuality(level, 'lab');
  return level;
}

function mountLab(root) {
  if (state.labRoots.has(root)) return undefined;
  state.labRoots.add(root);
  let unmount = null;
  let cancelled = false;
  import('../lab/fx-lab.js').then(({ mountLab: mount }) => {
    if (cancelled) return;
    mount(root).then((fn) => {
      unmount = fn;
      if (cancelled) unmount?.();
    });
  });
  return () => {
    cancelled = true;
    state.labRoots.delete(root);
    unmount?.();
  };
}

function currentPage() {
  return document.getElementById('page')?.dataset.page ?? null;
}

function createCanvas() {
  const canvas = document.createElement('canvas');
  canvas.id = 'world';
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

function ensureCanvas() {
  const existing = document.getElementById('world');
  if (existing instanceof HTMLCanvasElement) return existing;
  const canvas = createCanvas();
  document.body.prepend(canvas);
  return canvas;
}

function removeCanvas() {
  document.getElementById('world')?.remove();
}

/**
 * Progression du chargement du monde (0 à 1), pour le fil de l'ouverture (M1) : étapes réelles (détection,
 * morceau du monde, init) et progression du LoadingManager. world-ready vaut 1.
 * @param {number} progress
 */
function emitProgress(progress) {
  emit('world-progress', { progress });
}

/** Promesse résolue après le premier affichage, quand le navigateur souffle. */
function afterFirstPaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      if ('requestIdleCallback' in window) window.requestIdleCallback(() => resolve(), { timeout: 1500 });
      else setTimeout(resolve, 120);
    });
  });
}
