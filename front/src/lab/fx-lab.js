/**
 * fx-lab : banc d'essai du monde (THE_PLAN §4.5), page /fx-lab.php (404 hors APP_ENV=local).
 *
 * La page PHP rend un <script type="application/json" id="fx-lab-params"> avec les paramètres validés
 * (null si absents) : play, preset, seed, quality, data, t, freeze, debug. `preset` (préréglages statiques
 * du palier 2 : papier, sonde, onde…) l'emporte sur `play` quand il désigne un préréglage connu. Ce module :
 * 1. impose le niveau et la graine, crée le monde (sans gouverneur, sans galaxy_data.php) ;
 * 2. charge les données de démonstration (fixtures) et les émet par tekkos:galaxy, comme en vrai ;
 * 3. applique le préréglage, ou joue la séquence (play=m04 à m07, sequences/lab.js) ; si freeze, rend une
 *    seule image au temps t et arrête la boucle ;
 * 4. pose document.documentElement.dataset.labReady = "1" quand l'image est prête (attendu par Playwright).
 */
import { emit } from '../bridge/events.js';
import { detectQuality, isLevel } from '../boot/quality.js';
import { startWorld } from '../boot/world-loader.js';
import { isSequenceId } from '../sequences/ids.js';
import { applyPreset, presetId, setLabGalaxy, stopPresetDemo } from './presets.js';

const DATA_SETS = new Set(['demo', 'empty', 'demo20k']);

/**
 * @typedef {{play: string, seed: number, quality: string | null, data: 'demo' | 'empty' | 'demo20k',
 *   t: number, freeze: boolean, debug: boolean}} LabParams
 */

/**
 * Préréglage demandé : `preset` s'il est connu, sinon `play`.
 * @param {{play?: unknown, preset?: unknown}} raw
 * @returns {string}
 */
function requestedPreset(raw) {
  if (presetId(raw.preset) === raw.preset) return /** @type {string} */ (raw.preset);
  // Séquences écrites (m04 à m07) : jouées par sequences/lab.js.
  if (isSequenceId(raw.play)) return /** @type {string} */ (raw.play);
  return presetId(raw.play);
}

/**
 * Lit et valide les paramètres (la page PHP valide déjà ; on ne fait confiance à rien).
 * @param {Document} [doc]
 * @returns {LabParams}
 */
export function readLabParams(doc = document) {
  let raw;
  try {
    raw = JSON.parse(doc.getElementById('fx-lab-params')?.textContent ?? '{}') ?? {};
  } catch {
    raw = {};
  }
  const seed = Number.parseInt(String(raw.seed ?? ''), 10);
  const t = Number.parseFloat(String(raw.t ?? ''));
  return {
    play: requestedPreset(raw),
    seed: Number.isFinite(seed) && seed >= 0 ? seed : 1,
    quality: isLevel(raw.quality) ? raw.quality : null,
    data: DATA_SETS.has(raw.data) ? raw.data : 'demo',
    t: Number.isFinite(t) && t >= 0 ? t : 0,
    freeze: raw.freeze === true || raw.freeze === 1 || raw.freeze === '1',
    debug: raw.debug === true || raw.debug === 1 || raw.debug === '1',
  };
}

/**
 * Données de démonstration : 20 documents fictifs annoncés comme exemple, environ 1 500 passages.
 * « empty » : les mêmes documents sans étoiles (cas réel tant que list_chunk_refs() n'existe pas).
 * « demo20k » : 80 documents et 20 000 passages (plafond de THE_PLAN §4.8, mesure de la carte M10),
 * fabriqués à la volée à partir des mêmes titres (pas de fichier d'un mégaoctet dans le dépôt).
 * @param {'demo' | 'empty' | 'demo20k'} name
 */
async function loadData(name) {
  const { default: demo } = await import('./fixtures/demo-galaxy.json');
  if (name === 'demo20k') return largeGalaxy(demo, 80, 20000);
  return name === 'empty' ? { ...demo, stars: [] } : demo;
}

/**
 * Galaxie d'exemple de grande taille, déterministe (aucun tirage : tailles par une suite fixe).
 * @param {{documents: Array<{id: number, title: string, type: string}>}} demo
 * @param {number} documentCount
 * @param {number} starCount
 */
export function largeGalaxy(demo, documentCount, starCount) {
  const documents = [];
  const weights = [];
  for (let k = 0; k < documentCount; k++) {
    const source = demo.documents[k % demo.documents.length];
    const volume = Math.floor(k / demo.documents.length) + 1;
    documents.push({ id: 1001 + k, title: `${source.title} (vol. ${volume})`, type: source.type });
    // Tailles variées (de 1 à 4 environ), sans hasard : 0,5 + |sin(k × 2,4)| × 3.
    weights.push(0.5 + Math.abs(Math.sin(k * 2.4)) * 3);
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  const counts = weights.map((w) => Math.floor((w / sum) * starCount));
  counts[0] += starCount - counts.reduce((a, b) => a + b, 0);
  const stars = [];
  let chunk = 200000;
  documents.forEach((doc, k) => {
    for (let position = 0; position < counts[k]; position++) {
      stars.push({ chunk_id: chunk++, document_id: doc.id, position });
    }
  });
  return { version: 1, layout: 'constellations', example: true, documents, stars };
}

/**
 * Monte le banc d'essai sur #page[data-page="fx-lab"].
 * @param {HTMLElement} root
 * @returns {Promise<() => void>} démontage
 */
export async function mountLab(root) {
  const params = readLabParams();
  const html = document.documentElement;
  delete html.dataset.labReady;
  const quality = params.quality ?? detectQuality({ commit: false }).level;
  /** @type {(() => void) | null} */
  let stopSequence = null;

  const world = await startWorld({
    lab: true,
    quality,
    seed: params.seed,
    galaxyData: false,
    immediate: true,
  });
  if (world) {
    const data = await loadData(params.data);
    emit('galaxy', data);
    setLabGalaxy(data);
    if (isSequenceId(params.play)) {
      const lab = await import('../sequences/lab.js');
      lab.setLabBase(data);
      stopSequence = lab.stopLabSequence;
      await lab.runLabSequence(world, params.play, { t: params.t, freeze: params.freeze, root });
    } else {
      await applyPreset(world, params.play, { immediate: true, t: params.t, freeze: params.freeze });
      if (params.freeze) world.freezeAt(params.t);
      else world.seek(params.t);
    }
  }
  writeStatus(root, params, world);
  // Deux images : la dernière rendue est bien à l'écran avant la capture.
  await nextFrame();
  await nextFrame();
  html.dataset.labPreset = params.play;
  html.dataset.labReady = '1';

  return () => {
    stopSequence?.();
    stopPresetDemo();
    delete html.dataset.labReady;
    delete html.dataset.labPreset;
  };
}

/** Résumé lisible dans [data-lab-status] (texte seulement). */
function writeStatus(root, params, world) {
  const status = root.querySelector('[data-lab-status]');
  if (!status) return;
  const fmt = new Intl.NumberFormat('fr-FR');
  if (!world) {
    status.textContent = `Niveau repli : pas de monde 3D. Préréglage « ${params.play} ».`;
    return;
  }
  const info = world.info();
  const stats = world.stats();
  status.textContent =
    `Préréglage « ${params.play} », niveau ${info.quality}, graine ${params.seed}, t = ${params.t} s` +
    `${params.freeze ? ' (figé)' : ''}. ${fmt.format(info.stars)} étoiles pour ${fmt.format(info.documents)} documents, ` +
    `${stats.scene.calls} appels de dessin pour la scène.`;
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
