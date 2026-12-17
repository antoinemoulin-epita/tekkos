/**
 * Outils de mise au point du monde, chargés seulement en dev (import.meta.env.DEV) ou sur la page fx-lab
 * (qui répond 404 hors APP_ENV=local). Jamais chargés en production.
 *
 * - window.__tekkos : quality, setQuality, play, seek, resume, stats, info, leakCheck ;
 * - ?debug : stats-gl (images par seconde, temps CPU et GPU) et lil-gui (réglages en direct).
 */
import { getQuality, isLevel, LEVELS, setQuality } from './quality.js';
import { applyPreset, PRESETS, presetId } from '../lab/presets.js';
import { isSequenceId, SEQUENCE_IDS } from '../sequences/ids.js';

/** Séquences du banc d'essai, chargées à la demande. */
const lab = () => import('../sequences/lab.js');

/**
 * @param {import('../world/World.js').World} world
 * @param {{panel?: boolean}} [options]
 * @returns {() => void} retrait (API et panneaux)
 */
export function installDebug(world, { panel = false } = {}) {
  const api = {
    /** Le monde lui-même (mise au point dans la console ; jamais exposé en production). */
    get world() {
      return world;
    },
    /** Niveau courant. */
    get quality() {
      return getQuality();
    },
    /** @param {string} level */
    setQuality(level) {
      return isLevel(level) ? setQuality(level, 'debug') : false;
    },
    /**
     * Joue un préréglage, ou une séquence (m04 à m07) avec ses fixtures et des événements simulés.
     * @param {string} id
     * @param {{immediate?: boolean, t?: number}} [options]
     */
    play(id, { immediate = false, t = 0 } = {}) {
      if (isSequenceId(id)) return lab().then((m) => m.runLabSequence(world, id, { t }).then(() => id));
      return applyPreset(world, id, { immediate }).then((preset) => {
        world.resume();
        return preset;
      });
    },
    /**
     * Fige le monde à l'instant `at` : préréglage (secondes), ou séquence (étiquette ou secondes).
     * @param {string} id
     * @param {number | string} [at]
     */
    seek(id, at = 0) {
      if (isSequenceId(id)) {
        const label = typeof at === 'string' && !Number.isFinite(Number(at)) ? at : null;
        const t = label === null ? Number(at) || 0 : 0;
        return lab()
          .then((m) => m.runLabSequence(world, id, { freeze: true, label, t }))
          .then(({ time }) => ({ id, time }));
      }
      return applyPreset(world, id, { immediate: true }).then(() => {
        world.freezeAt(Number(at) || 0);
        return presetId(id);
      });
    },
    resume() {
      world.resume();
    },
    stats() {
      return world.stats();
    },
    info() {
      return world.info();
    },
    presets() {
      return Object.keys(PRESETS);
    },
    /** Séquences disponibles. */
    sequences() {
      return [...SEQUENCE_IDS];
    },
    /**
     * Étiquettes d'une séquence avec leurs instants (secondes) et sa durée.
     * @param {string} id
     */
    labels(id) {
      return isSequenceId(id) ? lab().then((m) => m.labelsOf(world, id)) : Promise.resolve(null);
    },
    /**
     * Vérifie les fuites : bascule plusieurs fois de niveau (reconstruction des grains du prisme, de la
     * galaxie et du post-traitement) puis compare renderer.info.memory avant et après. Asynchrone : les cibles
     * de rendu du post-traitement (bloom) sont créées au premier rendu qui suit, on laisse donc passer quelques
     * images avant de compter.
     * @param {number} [cycles]
     * @returns {Promise<{before: object, after: object, ok: boolean}>}
     */
    async leakCheck(cycles = 3) {
      const settle = async () => {
        for (let i = 0; i < 10; i++) {
          world.renderFrame(0);
          await new Promise((resolve) => setTimeout(resolve, 30));
        }
      };
      const level = world.quality;
      const other = level === 'basse' ? 'haute' : 'basse';
      await settle();
      const before = { ...world.renderer.info.memory };
      for (let i = 0; i < cycles; i++) {
        world.setQuality(other);
        world.renderFrame(0);
        world.setQuality(level);
        world.renderFrame(0);
      }
      await settle();
      const after = { ...world.renderer.info.memory };
      return {
        before,
        after,
        ok: before.geometries === after.geometries && before.textures === after.textures,
      };
    },
  };
  window.__tekkos = api;

  /** @type {Array<() => void>} */
  const offs = [];
  if (panel) {
    loadPanel(world, api).then((off) => offs.push(off));
  }

  return () => {
    offs.forEach((off) => off());
    if (window.__tekkos === api) delete window.__tekkos;
  };
}

async function loadPanel(world, api) {
  const [{ default: Stats }, { GUI }] = await Promise.all([
    import('stats-gl'),
    import('lil-gui'),
    // Feuille de lil-gui servie comme fichier : son injection de <style> serait bloquée par la CSP.
    import('../../../node_modules/lil-gui/dist/lil-gui.css'),
  ]);

  const stats = new Stats({ trackGPU: true, logsPerSecond: 4, samplesGraph: 60 });
  stats.init(world.renderer);
  document.body.append(stats.dom);
  const offFrame = world.addFrameListener(() => stats.update());

  const gui = new GUI({ title: 'Monde', injectStyles: false });
  const state = {
    quality: getQuality(),
    preset: 'monde',
    prismState: world.prism.state,
    pulse: () => world.prism.pulse(),
    freeze: () => world.freezeAt(world.loop.motionTime),
    resume: () => world.resume(),
  };
  gui
    .add(state, 'quality', LEVELS)
    .name('Niveau')
    .onChange((level) => api.setQuality(level));
  gui
    .add(state, 'preset', Object.keys(PRESETS))
    .name('Préréglage')
    .onChange((id) => api.play(id));
  const prism = gui.addFolder('Prisme');
  prism
    .add(state, 'prismState', ['idle', 'thinking', 'answer', 'alert'])
    .name('État')
    .onChange((s) => world.prism.setState(s));
  prism.add(world.prism, 'glow', 0, 1.5, 0.01).name('Éclat');
  prism.add(state, 'pulse').name('Impulsion');
  const galaxy = gui.addFolder('Galaxie');
  galaxy.add(world.galaxy, 'opacity', 0, 1, 0.01).name('Opacité');
  galaxy.add(world.galaxy, 'brightness', 0, 3, 0.01).name('Éclat');
  galaxy.add(world.galaxy, 'field', 0, 1, 0.01).name('Distances');
  if (world.postfx.composer) gui.add(world.postfx, 'bloom', 0, 3, 0.01).name('Bloom');
  gui.add(state, 'freeze').name('Figer');
  gui.add(state, 'resume').name('Reprendre');

  return () => {
    offFrame();
    gui.destroy();
    stats.dom.remove();
    stats.dispose?.();
  };
}
