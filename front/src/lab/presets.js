/**
 * Préréglages de fx-lab : un état du monde reproductible par identifiant.
 *
 * - `?play=` : préréglages du palier 1 (monde, prisme, galaxie), puis les séquences m01 à m10 quand elles
 *   existeront (la page PHP n'accepte que ces noms) ;
 * - `?preset=` : préréglages statiques des objets du palier 2 (papier, sonde, onde…), pour voir un objet
 *   dans un état donné sans séquence. Ils posent les paramètres publics des objets, jamais leurs uniforms.
 *
 * Exemple : /fx-lab.php?preset=onde&quality=haute&data=demo&seed=1&t=2&freeze=1
 * Palier 4 : fracture, reassemble (M9), finale-logo et carte (M10 ; data=demo20k pour 20 000 étoiles).
 * Prisme de lumière : prisme-reflexion, prisme-reponse, prisme-alerte (états du prisme en gros plan) ; le
 * pointeur agit en direct (sans freeze), l'entrée se voit au chargement sans freeze.
 * Les données viennent des fixtures de lab/fixtures/ (inventées, annoncées comme exemples).
 */
import { Vector3 } from 'three';
import { fibonacciSphere } from '../objects/particle-grid.js';
import { renderDocumentPage, SOURCE_WIDTH, typesetQuestion } from '../objects/page-source.js';
import { ORB } from '../world/layout.js';
import { isInterfaceTarget } from '../world/pointer.js';
import { screenToWorld } from '../world/screen.js';
import { SPRING_PRESETS } from '../world/spring.js';

/**
 * @typedef {import('../world/World.js').World} World
 * @typedef {{retrieval?: any, notfound?: any, ingest?: any}} Fixtures
 * @typedef {object} Preset
 * @property {string} title
 * @property {string} station station de camera-rig.js
 * @property {{state?: string, glow?: number}} [prism]
 * @property {{opacity?: number, brightness?: number, field?: number}} [galaxy]
 * @property {Array<keyof Fixtures>} [fixtures] fixtures chargées avant setup
 * @property {(world: World, fixtures: Fixtures, options: PresetOptions) => (void | Promise<void>)} [setup]
 *   état des objets du palier 2
 */

/**
 * @typedef {object} PresetOptions
 * @property {number} t instant demandé (s) : les démos à ressort (page-globe, question-lettres) simulent
 *   leur script jusqu'à cet instant
 * @property {boolean} freeze image figée : la démo s'arrête à t (objet en pause) ; sinon elle continue
 */

/** Point fixe de la sonde dans les préréglages (entre la caméra « lab-probe » et la galaxie). */
const PROBE_POINT = Object.freeze([1.2, 0.7, 4.2]);

/** @type {Readonly<Record<string, Preset>>} */
export const PRESETS = Object.freeze({
  monde: {
    title: 'Monde (station accueil)',
    station: 'home',
    prism: { state: 'idle', glow: 0 },
    galaxy: { opacity: 1, brightness: 1, field: 0 },
  },
  prisme: {
    title: 'Prisme en gros plan',
    station: 'lab-prism',
    prism: { state: 'idle', glow: 0.3 },
    galaxy: { opacity: 0.85, brightness: 1, field: 0 },
  },
  'prisme-reflexion': {
    title: 'Prisme de lumière · réflexion (scintillement, léger tourbillon)',
    station: 'lab-prism',
    prism: { state: 'thinking' },
    galaxy: { opacity: 0.85 },
  },
  'prisme-reponse': {
    title: 'Prisme de lumière · réponse (lumière chaude qui monte de l’intérieur)',
    station: 'lab-prism',
    prism: { state: 'answer', glow: 0.3 },
    galaxy: { opacity: 0.85 },
  },
  'prisme-alerte': {
    title: 'Prisme de lumière · alerte (teinte rouge, frémissement)',
    station: 'lab-prism',
    prism: { state: 'alert' },
    galaxy: { opacity: 0.85 },
    setup(world) {
      world.prism.alertGlow = 0.6;
    },
  },
  galaxie: {
    title: 'Galaxie entière',
    station: 'lab-galaxy',
    prism: { state: 'idle', glow: 0 },
    galaxy: { opacity: 1, brightness: 1.1, field: 0 },
  },

  // --- M4 : dépôt ---
  papier: {
    title: 'M4 · feuille pendant l’envoi (62 %)',
    station: 'documents',
    setup(world) {
      const paper = placePaper(world, 'pdf');
      paper.opacity = 1;
      paper.progress = 0.62;
    },
  },
  'papier-traitement': {
    title: 'M4 · feuille pendant le traitement (balayage)',
    station: 'documents',
    setup(world) {
      const paper = placePaper(world, 'docx');
      paper.opacity = 1;
      paper.progress = 1;
      paper.scan = 1;
    },
  },
  'papier-dissolution': {
    title: 'M4 · dissolution en 42 particules vers le nouveau segment de l’anneau',
    station: 'documents',
    fixtures: ['ingest'],
    setup(world, { ingest }) {
      const paper = placePaper(world, ingest.document.type);
      paper.opacity = 1;
      paper.progress = 1;
      const stars = world.galaxy.addStars(ingest.chunks, ingest.document);
      paper.prepareDissolve(stars.positions, { space: stars.space });
      paper.dissolve = 0.62;
      world.galaxy.birth = paper.arrived;
    },
  },
  'papier-erreur': {
    title: 'M4 · erreur : feuille froissée et rougie',
    station: 'documents',
    setup(world) {
      const paper = placePaper(world, 'txt');
      paper.opacity = 1;
      paper.progress = 0.35;
      paper.crumpled = 0.85;
    },
  },

  // --- M5 : question ---
  sonde: {
    title: 'M5 · sonde condensée, en attente de retrieval',
    station: 'lab-probe',
    prism: { state: 'thinking' },
    setup(world) {
      world.probe.showAt(probePoint());
      world.probe.setWaiting(true);
    },
  },
  'sonde-condensation': {
    title: 'M5 · lettres de la question qui se condensent (à mi-course)',
    station: 'chat',
    setup(world) {
      const v = world.viewport;
      const rect = { left: v.width * 0.3, top: v.height * 0.82, width: v.width * 0.4, height: 44 };
      world.probe.condenseFrom(rect, { depth: 4.5 });
      world.probe.condense = 0.45;
    },
  },
  onde: {
    title: 'M5 · onde de choc à mi-parcours, distances réelles (field de 500)',
    station: 'lab-galaxy',
    prism: { state: 'thinking' },
    fixtures: ['retrieval'],
    setup(world, { retrieval }) {
      const galaxy = world.galaxy;
      const origin = probePoint();
      world.probe.showAt(origin);
      galaxy.setRetrieval(retrieval);
      galaxy.setShockOrigin(origin);
      galaxy.shockRadius = galaxy.shockExtent(origin) * 0.55;
      galaxy.shockWidth = 1.8;
      galaxy.shockGlow = 1;
      galaxy.field = 1;
      galaxy.ignite = 0;
    },
  },
  'top-k': {
    title: 'M5 · top-K allumé, étiquettes de distance, fils tracés',
    station: 'lab-question',
    prism: { state: 'thinking' },
    fixtures: ['retrieval'],
    setup(world, { retrieval }) {
      const { galaxy, probe } = world;
      probe.showAt(probePoint());
      galaxy.setRetrieval(retrieval);
      galaxy.field = 1;
      galaxy.ignite = retrieval.top.length;
      const targets = topTargets(world, retrieval.top);
      world.labels.setLabels(
        targets.items.map((t) => ({ position: t.local, distance: t.distance, chunkId: t.chunkId })),
        { space: galaxy.object3d, threshold: retrieval.threshold },
      );
      world.threads.setStrands(
        probe.center,
        targets.items.map((t) => t.local),
        { space: galaxy.object3d, types: targets.items.map((t) => t.type) },
      );
      for (const strand of world.threads.strands) strand.progress = 1;
      world.threads.highlight(2);
      galaxy.highlight(retrieval.top[1].chunk_id);
      return world.labels.whenReady();
    },
  },
  capsule: {
    title: 'M5 · fils qui refluent, capsule en route vers le prisme',
    station: 'lab-question',
    prism: { state: 'thinking', glow: 0.2 },
    fixtures: ['retrieval'],
    setup(world, { retrieval }) {
      const { galaxy, probe } = world;
      probe.showAt(probePoint());
      probe.opacity = 0.5;
      galaxy.setRetrieval(retrieval);
      galaxy.field = 1;
      const targets = topTargets(world, retrieval.top);
      world.threads.setStrands(
        probe.center,
        targets.items.map((t) => t.local),
        { space: galaxy.object3d, types: targets.items.map((t) => t.type) },
      );
      for (const strand of world.threads.strands) strand.progress = 1;
      world.threads.retract = 0.7;
      const capsule = world.capsule;
      capsule.position.copy(probe.center).lerp(new Vector3(0, 0, 0), 0.5);
      capsule.opacity = 1;
      capsule.glow = 0.8;
    },
  },

  // --- M6 : source ---
  'source-pdf': {
    title: 'M6 · page PDF localisée, passage surligné',
    station: 'chat',
    fixtures: ['retrieval'],
    async setup(world, { retrieval }) {
      const top = retrieval.top[0];
      await openSource(world, top, { type: 'pdf', pdf: true });
    },
  },
  'source-texte': {
    title: 'M6 · page typographiée (DOCX)',
    station: 'chat',
    fixtures: ['retrieval'],
    async setup(world, { retrieval }) {
      await openSource(world, retrieval.top[4], { type: 'docx' });
    },
  },
  'source-introuvable': {
    title: 'M6 · PDF où le passage n’est pas trouvé : carte de repli',
    station: 'chat',
    fixtures: ['retrieval'],
    async setup(world, { retrieval }) {
      await openSource(world, retrieval.top[2], { type: 'pdf', pdf: true });
    },
  },

  // --- M7 : introuvable ---
  seuil: {
    title: 'M7 · anneau du seuil, échos hors de l’anneau, sonde froide',
    station: 'lab-probe',
    fixtures: ['notfound'],
    setup(world, { notfound }) {
      const { galaxy, probe, thresholdRing: ring } = world;
      probe.showAt(probePoint());
      probe.coldness = 1;
      galaxy.setRetrieval(notfound.retrieval);
      galaxy.field = 1;
      ring.follow(probe.center);
      ring.setThreshold(notfound.notfound.threshold);
      ring.setEchoes(notfound.notfound.top.map((t) => t.distance));
      ring.opacity = 1;
      ring.echoProgress = 1;
    },
  },

  // --- M9 : panne ---
  fracture: {
    title: 'M9 · prisme fracturé : éclats écartés, lueur rouge, brouillage',
    station: 'lab-prism',
    galaxy: { opacity: 0.85 },
    setup(world) {
      world.prism.shatter = 1;
      world.prism.alertGlow = 1;
      world.postfx.setGlitch(0.7);
    },
  },
  reassemble: {
    title: 'M9 · recomposition à mi-course (le secours répond)',
    station: 'lab-prism',
    galaxy: { opacity: 0.85 },
    setup(world) {
      world.prism.shatter = 0.35;
      world.prism.alertGlow = 0.25;
      world.postfx.setGlitch(0.15);
    },
  },

  // --- M10 : finale et carte ---
  'finale-logo': {
    title: 'M10 · finale : les étoiles forment le logo TEKKOS',
    station: 'lab-galaxy',
    async setup(world) {
      const { galaxy, logoStars } = world;
      await logoStars.prepare();
      // Logo au-dessus du prisme : les étoiles (additives, sans profondeur) ne le masquent pas.
      galaxy.setMorphTargets(logoStars.getTargets(galaxy.morphCapacity, { distance: 16, offsetY: 0.2 }));
      galaxy.morph = 1;
    },
  },
  carte: {
    title: 'M10 · carte : orbite libre, noms des documents, clic sur une étoile',
    station: 'map',
    setup(world) {
      world.enterMapMode({
        onStarClick: (chunkId) => {
          const status = document.querySelector('[data-lab-status]');
          if (status) status.textContent = `Étoile cliquée : passage ${chunkId}.`;
        },
      });
      return world.mapLabels.whenReady();
    },
  },

  // --- Documents en particules (ParticleImage, ressort) ---
  'page-globe': {
    title:
      'Document en particules : la page coule en ressort dans l’orbe puis revient (maintenir le pointeur : globe)',
    station: 'home',
    setup: (world, _fixtures, options) => pageDemo(world, 'pdf', options),
  },
  'page-texte': {
    title: 'Page TXT en particules (mise en page du texte), page nette posée, passage surligné',
    station: 'home',
    setup: (world, _fixtures, options) => pageStill(world, 'txt', options),
  },
  'page-docx': {
    title: 'Page DOCX lue dans le navigateur (zip, deflate), en particules',
    station: 'home',
    setup: (world, _fixtures, options) => pageStill(world, 'docx', options),
  },
  'page-erreur': {
    title: 'M4 · dépôt refusé : la page en particules rougit et se froisse',
    station: 'home',
    setup: async (world, _fixtures, options) => {
      await pageStill(world, 'pdf', options);
      world.particlePage.highlightRect(null, { duration: 0 });
      world.particlePage.alert = 0.85;
    },
  },
  'question-lettres': {
    title: 'M5 · la question en lettres de particules qui se condensent en sonde (ressort)',
    station: 'chat',
    setup: (world, _fixtures, options) => questionDemo(world, options),
  },

  // --- Mesure : tous les objets actifs en même temps (pire cas pour les budgets §4.8) ---
  charge: {
    title: 'Budget · onde + top-K + fils + étiquettes + capsule + anneau + feuille',
    station: 'lab-galaxy',
    prism: { state: 'thinking' },
    fixtures: ['retrieval', 'ingest'],
    setup(world, fixtures) {
      void PRESETS['top-k'].setup?.(world, fixtures);
      const { galaxy, probe } = world;
      galaxy.setShockOrigin(probe.center);
      galaxy.shockRadius = galaxy.shockExtent(probe.center) * 0.55;
      galaxy.shockGlow = 1;
      world.capsule.position.copy(probe.center).multiplyScalar(0.5);
      world.capsule.opacity = 1;
      world.thresholdRing.follow(probe.center);
      world.thresholdRing.setThreshold(fixtures.retrieval.threshold);
      world.thresholdRing.setEchoes(fixtures.retrieval.top.map((t) => t.distance));
      world.thresholdRing.opacity = 1;
      world.thresholdRing.echoProgress = 1;
      const paper = placePaper(world, 'pdf');
      paper.opacity = 1;
      paper.progress = 1;
      const stars = galaxy.addStars(fixtures.ingest.chunks, fixtures.ingest.document);
      paper.prepareDissolve(stars.positions, { space: stars.space });
      paper.dissolve = 0.5;
      galaxy.birth = paper.arrived;
      return world.labels.whenReady();
    },
  },
});

export const DEFAULT_PRESET = 'monde';

/** Fixtures chargées à la demande (morceaux séparés, jamais dans le JS des pages réelles). */
const FIXTURE_LOADERS = Object.freeze({
  retrieval: () => import('./fixtures/demo-retrieval.json'),
  notfound: () => import('./fixtures/demo-notfound.json'),
  ingest: () => import('./fixtures/demo-ingest.json'),
});

/** Données de la galaxie du banc d'essai, rétablies à chaque préréglage (addStars les modifie). */
let labGalaxy = null;

/**
 * Données de galaxie de référence (fx-lab les pose après les avoir émises).
 * @param {object | null} data
 */
export function setLabGalaxy(data) {
  labGalaxy = data;
}

/**
 * @param {unknown} id
 * @returns {string} identifiant connu, ou le préréglage par défaut
 */
export function presetId(id) {
  return typeof id === 'string' && Object.hasOwn(PRESETS, id) ? id : DEFAULT_PRESET;
}

/**
 * Applique un préréglage au monde, sans transition (captures reproductibles). Les objets du palier 2 déjà
 * créés sont d'abord remis à zéro, et la galaxie retrouve ses données de référence.
 * @param {World} world
 * @param {string} id
 * @param {{immediate?: boolean, t?: number, freeze?: boolean}} [options] t et freeze : pour les démos à
 *   ressort (état simulé à l'instant t)
 * @returns {Promise<Preset>}
 */
export async function applyPreset(world, id, { immediate = true, t = 0, freeze = false } = {}) {
  const preset = PRESETS[presetId(id)];
  resetObjects(world);
  world.cameraRig.goTo(preset.station, { immediate });
  if (preset.prism?.state) world.prism.setState(/** @type {any} */ (preset.prism.state));
  world.prism.glow = preset.prism?.glow ?? 0;
  const g = preset.galaxy ?? {};
  world.galaxy.opacity = g.opacity ?? 1;
  world.galaxy.brightness = g.brightness ?? 1;
  world.galaxy.field = g.field ?? 0;
  if (preset.setup) {
    // Pose de caméra immédiate avant les objets qui se placent par rapport à l'écran.
    world.cameraRig.update(0, world.loop?.motionTime ?? 0);
    world.camera.updateMatrixWorld();
    const fixtures = await loadFixtures(preset.fixtures ?? []);
    await preset.setup(world, fixtures, { t, freeze });
  }
  return preset;
}

/** Arrête la démo en cours (script, écoute du pointeur) : démontage de fx-lab, autre préréglage. */
export function stopPresetDemo() {
  demo.script?.();
  demo.pointer?.();
  demo.script = null;
  demo.pointer = null;
}

/**
 * @param {Array<keyof Fixtures>} names
 * @returns {Promise<Fixtures>}
 */
export async function loadFixtures(names) {
  /** @type {Fixtures} */
  const out = {};
  await Promise.all(
    names.map(async (name) => {
      const module = await FIXTURE_LOADERS[name]();
      out[name] = module.default;
    }),
  );
  return out;
}

// --- Aides des préréglages ---

/** @param {World} world */
function resetObjects(world) {
  stopPresetDemo();
  if (world.mapMode) world.exitMapMode();
  const created = world.lazyObjects();
  if ('mapLabels' in created) world.mapLabels.clear();
  world.galaxy.setMorphTargets(null);
  world.galaxy.morph = 0;
  world.galaxy.setTypeFilter(null, { duration: 0 });
  world.galaxy.focusDocument(null, { duration: 0 });
  world.prism.resetFracture();
  world.postfx?.setGlitch(0);
  if ('paper' in created) world.paper.reset();
  if ('probe' in created) world.probe.reset();
  if ('threads' in created) world.threads.clear();
  if ('capsule' in created) world.capsule.reset();
  if ('labels' in created) world.labels.clear();
  if ('pdfPage' in created) world.pdfPage.reset();
  if ('thresholdRing' in created) world.thresholdRing.reset();
  if ('particlePage' in created) world.particlePage.reset();
  if ('particleText' in created) world.particleText.reset();
  if (labGalaxy) world.galaxy.setData(labGalaxy);
  world.galaxy.clearHits();
  world.prism.setState('idle');
}

function probePoint() {
  return new Vector3().fromArray(PROBE_POINT);
}

/**
 * Feuille posée au tiers gauche de l'écran, à 5 unités de la caméra.
 * @param {World} world
 * @param {string} type
 */
function placePaper(world, type) {
  const paper = world.paper;
  const v = world.viewport;
  paper.setType(type);
  paper.placeAtScreen(v.left + v.width * 0.32, v.top + v.height * 0.5, { depth: 5 });
  return paper;
}

/**
 * Étoiles du top dans le repère de la galaxie.
 * @param {World} world
 * @param {Array<{chunk_id: number, distance: number, type: string}>} top
 */
function topTargets(world, top) {
  const items = [];
  for (const t of top) {
    const local = world.galaxy.getStarLocalPosition(t.chunk_id);
    if (local) items.push({ local, distance: t.distance, chunkId: t.chunk_id, type: t.type });
  }
  return { items };
}

/**
 * Ouvre une source et attend que la page soit prête (le dépliage se termine au rendu figé).
 * @param {World} world
 * @param {any} top entrée du top (fixture)
 * @param {{type: string, pdf?: boolean}} options
 */
async function openSource(world, top, { type, pdf = false }) {
  const star = world.galaxy.getStarPosition(top.chunk_id) ?? new Vector3();
  world.cameraRig.focusOn(star, { immediate: true, distance: 3.2 });
  world.cameraRig.update(0, 0);
  world.camera.updateMatrixWorld();
  /** @type {any} */
  const source = { type, text: top.excerpt, title: top.title, position: top.position };
  if (pdf) {
    const { default: url } = await import('./fixtures/demo-source.pdf?url');
    // Même origine (build servi par Apache) : URL directe ; sinon (serveur Vite en dev) : octets.
    if (new URL(url, location.href).origin === location.origin) source.fileUrl = url;
    else source.data = await (await fetch(url)).arrayBuffer();
  }
  const opening = world.pdfPage.open(source, star);
  await Promise.race([waitFor(() => world.pdfPage.isOpen, 8000), opening]);
}

/**
 * @param {() => boolean} condition
 * @param {number} timeout ms
 */
function waitFor(condition, timeout) {
  return new Promise((resolve) => {
    const start = performance.now();
    const check = () => {
      if (condition() || performance.now() - start > timeout) resolve(undefined);
      else setTimeout(check, 30);
    };
    check();
  });
}

// --- Démos à ressort (ParticleImage) ---

/** Arrêts de la démo en cours : son script (étapes à l'heure) et l'écoute du pointeur. */
const demo = {
  /** @type {(() => void) | null} */
  script: null,
  /** @type {(() => void) | null} */
  pointer: null,
};

/** Question d'exemple (contrat de maintenance des fixtures). */
export const SAMPLE_QUESTION = 'Quel est le délai d’intervention prévu au contrat de maintenance ?';
/** Inclinaison de l'axe du globe (spirale de Fibonacci) : pôle « haut » vers la lumière. */
const GLOBE_TILT = /** @type {[number, number]} */ ([0.32, 0.38]);
/** Fixtures de documents (fichiers d'exemple, chargés comme un fichier choisi au dépôt). */
const DOCUMENT_FIXTURES = Object.freeze({
  pdf: {
    load: () => import('./fixtures/demo-page.pdf?url'),
    name: 'guide-planning.pdf',
    mime: 'application/pdf',
    title: 'Exemple · Guide de démarrage du logiciel de planning',
  },
  txt: {
    load: () => import('./fixtures/demo-note.txt?url'),
    name: 'notes-comite.txt',
    mime: 'text/plain',
    title: 'Exemple · Notes de réunion du comité de direction',
  },
  docx: {
    load: () => import('./fixtures/demo-procedure.docx?url'),
    name: 'procedure-retour.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    title: 'Exemple · Procédure de retour produit',
  },
});

/**
 * Fichier d'exemple, comme un File choisi au dépôt (même chemin de code que le vrai dépôt).
 * @param {'pdf' | 'txt' | 'docx'} type
 */
async function fixtureFile(type) {
  const fixture = DOCUMENT_FIXTURES[type];
  const { default: url } = await fixture.load();
  const bytes = await (await fetch(url)).arrayBuffer();
  return { file: new File([bytes], fixture.name, { type: fixture.mime }), title: fixture.title };
}

/**
 * Rectangle de la page dans les démos : à gauche de l'orbe, sur les trois quarts de la hauteur.
 * @param {World} world
 */
function pageRect(world) {
  const v = world.viewport;
  return {
    left: v.left + v.width * 0.06,
    top: v.top + v.height * 0.235,
    width: v.width * 0.3,
    height: v.height * 0.65,
  };
}

/**
 * Page d'un document posée à gauche, cibles sur l'orbe (repère de la galaxie : elles suivent sa rotation).
 * @param {World} world
 * @param {'pdf' | 'txt' | 'docx'} type
 */
async function placeDocument(world, type) {
  const page = world.particlePage;
  const { file, title } = await fixtureFile(type);
  const source = await renderDocumentPage(
    { file, title },
    { width: SOURCE_WIDTH[world.quality] ?? SOURCE_WIDTH.haute },
  );
  if (!source) return page;
  page.setSource(source.canvas);
  page.placeOnScreen(pageRect(world), 6);
  page.setTargets(fibonacciSphere(page.count, { radius: ORB.radius * 1.012, tilt: GLOBE_TILT }), {
    space: world.galaxy.object3d,
    light: true,
  });
  page.showCrisp(true);
  return page;
}

/**
 * page-globe : la page se dissout en ressort dans l'orbe (vague du haut vers le bas), puis revient et la page
 * nette apparaît quand tout est posé. Cycle de 8 s ; maintenir le pointeur forme le globe.
 * @param {World} world
 * @param {'pdf' | 'txt' | 'docx'} type
 * @param {PresetOptions} options
 */
async function pageDemo(world, type, options) {
  const page = await placeDocument(world, type);
  if (!page.active) return;
  runScript(
    page,
    [
      [0, () => page.formTargets()],
      [3.4, () => page.formImage()],
    ],
    { ...options, loop: 8 },
  );
  holdToForm(page);
}

/**
 * page-texte, page-docx : la page posée, nette (déjà en place à t = 0), avec une bande surlignée en haut de
 * la page, comme un passage cité (M6). Maintenir le pointeur forme le globe.
 * @param {World} world
 * @param {'pdf' | 'txt' | 'docx'} type
 * @param {PresetOptions} options
 */
async function pageStill(world, type, options) {
  const page = await placeDocument(world, type);
  if (!page.active) return;
  page.highlightRect([0.08, 0.205, 0.92, 0.262], { duration: 0 });
  // Page déjà posée et nette, puis l'instant demandé (aucune étape à jouer).
  page.advance(2);
  runScript(page, [], { ...options, loop: 0 });
  holdToForm(page);
}

/**
 * question-lettres : la question en lettres de particules à la place du champ, qui se condensent en sonde
 * (petit globe) puis se reforment. Cycle de 5 s ; maintenir le pointeur condense.
 * @param {World} world
 * @param {PresetOptions} options
 */
async function questionDemo(world, options) {
  const letters = world.particleText;
  const v = world.viewport;
  const rect = {
    left: v.left + v.width * 0.28,
    top: v.top + v.height * 0.78,
    width: v.width * 0.44,
    height: v.height * 0.08,
  };
  const canvas = await typesetQuestion(SAMPLE_QUESTION, { fontSize: 72, maxWidth: 3000 });
  // Environ 1,5 px CSS par particule : les lettres restent lisibles.
  letters.setSource(canvas, { columns: Math.round(rect.width / 1.5), skipBlank: true });
  letters.placeOnScreen(rect, 4.5);
  const center = screenToWorld(
    world.camera,
    v,
    v.left + v.width * 0.5,
    v.top + v.height * 0.4,
    7,
    new Vector3(),
  );
  letters.setTargets(
    fibonacciSphere(letters.count, { radius: 0.15, center: center.toArray(), tilt: GLOBE_TILT }),
    {
      size: 1.1,
      glow: 1,
      gain: 0.3,
      wobble: 0.014,
    },
  );
  letters.setWave({ origin: [0, 0.5], spread: 0.5, jitter: 0.3 });
  runScript(
    letters,
    [
      [0.1, () => letters.formTargets(SPRING_PRESETS.snappy)],
      [3, () => letters.formImage()],
    ],
    { ...options, loop: 5 },
  );
  holdToForm(letters);
}

/**
 * Script d'une démo : étapes [instant, action], répétées toutes les `loop` secondes (0 : une fois).
 * L'état à l'instant t est simulé par pas fixes (object.advance) : même image à chaque capture. Figé :
 * l'objet reste en pause à t. Joué : les étapes suivantes partent à l'heure (horloge du navigateur).
 * @param {import('../objects/ParticleImage.js').ParticleImage} object
 * @param {Array<[number, () => void]>} steps
 * @param {PresetOptions & {loop: number}} options
 */
function runScript(object, steps, { t, freeze, loop }) {
  const count = steps.length;
  const at = (/** @type {number} */ n) => Math.floor(n / count) * (loop > 0 ? loop : 0) + steps[n % count][0];
  const last = loop > 0 ? Infinity : count;
  let next = 0;
  let time = 0;
  while (count > 0 && next < last && at(next) <= t) {
    object.advance(at(next) - time);
    time = at(next);
    steps[next % count][1]();
    next++;
  }
  object.advance(Math.max(0, t - time));
  if (freeze) {
    object.paused = true;
    return;
  }
  if (count === 0 || next >= last) return;
  const start = performance.now() - t * 1000;
  const timer = setInterval(() => {
    const now = (performance.now() - start) / 1000;
    while (next < last && at(next) <= now) {
      steps[next % count][1]();
      next++;
    }
    if (next >= last) clearInterval(timer);
  }, 20);
  demo.script = () => clearInterval(timer);
}

/**
 * Maintenir le pointeur (hors interface) forme les cibles ; relâcher reforme l'image. La première pression
 * arrête le script de la démo.
 * @param {import('../objects/ParticleImage.js').ParticleImage} object
 */
function holdToForm(object) {
  let holding = false;
  const down = (/** @type {PointerEvent} */ event) => {
    if (event.button !== 0 || isInterfaceTarget(event.target)) return;
    demo.script?.();
    demo.script = null;
    holding = true;
    object.paused = false;
    void object.formTargets();
  };
  const up = () => {
    if (!holding) return;
    holding = false;
    void object.formImage();
  };
  window.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  demo.pointer = () => {
    window.removeEventListener('pointerdown', down);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
}
