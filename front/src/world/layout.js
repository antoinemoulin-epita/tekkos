/**
 * Disposition « constellations » de la galaxie (THE_PLAN §4.6), sans dépendance à three :
 * fonctions pures, testées par Vitest (tests/front/layout.test.js).
 *
 * - Une constellation par document. Les centres sont posés sur une coquille (rayon 9) par une spirale
 *   à angle d'or dont la hauteur suit la suite du nombre d'or : le centre d'un document ne dépend que
 *   de son rang (documents triés par id). Un nouveau document (id plus grand) ne déplace pas les autres.
 * - Les étoiles d'un document suivent un ruban hélicoïdal autour de son centre, dans l'ordre de `position`.
 *   Longueur du ruban proportionnelle à √n (plafonnée), petit décalage semé par chunk_id.
 * - Mêmes entrées, mêmes positions, à chaque visite : aucun tirage dépendant de l'heure ou de Math.random.
 */
import { hash01 } from './rng.js';

export const SHELL_RADIUS = 9;
/** Aplatissement vertical de la coquille : la galaxie remplit mieux un écran large. */
export const SHELL_FLATTEN = 0.62;
/** Au-delà, échantillonnage régulier (THE_PLAN §4.8 : 20 000 étoiles en un appel de dessin). */
export const MAX_STARS = 20000;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const INV_PHI = (Math.sqrt(5) - 1) / 2;
const RIBBON_PER_SQRT = 0.55;
const RIBBON_MAX = 7;

/** Codes de type des étoiles (attribut aType du shader). */
export const TYPE_CODES = Object.freeze({ pdf: 0, docx: 1, txt: 2 });
/** Code réservé à la poussière de fond (pas un passage). */
export const DUST_TYPE = 3;

/**
 * Code numérique d'un type de document ; « txt » par défaut pour une valeur inconnue.
 * @param {string} type
 * @returns {number}
 */
export function typeCode(type) {
  return TYPE_CODES[type] ?? TYPE_CODES.txt;
}

/**
 * Centre de la constellation de rang `rank` (0 pour le plus petit id).
 * @param {number} rank
 * @param {{radius?: number, flatten?: number}} [options]
 * @returns {[number, number, number]}
 */
export function documentCenter(rank, { radius = SHELL_RADIUS, flatten = SHELL_FLATTEN } = {}) {
  const frac = (0.5 + rank * INV_PHI) % 1;
  const y = 1 - 2 * frac;
  const ring = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = rank * GOLDEN_ANGLE;
  return [Math.cos(theta) * ring * radius, y * radius * flatten, Math.sin(theta) * ring * radius];
}

/**
 * Repère du ruban d'un document : axe tangent à la coquille (orientation semée par l'id),
 * plus deux vecteurs perpendiculaires pour l'hélice.
 * @param {[number, number, number]} center
 * @param {number} documentId
 */
function ribbonFrame(center, documentId) {
  const len = Math.hypot(center[0], center[1], center[2]) || 1;
  const n = [center[0] / len, center[1] / len, center[2] / len];
  // Premier vecteur tangent : n × haut (ou n × x si le centre est sur l'axe vertical).
  let t1 = Math.abs(n[1]) > 0.95 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]);
  t1 = normalize(t1);
  const t2 = cross(n, t1);
  const alpha = hash01(documentId, 7) * Math.PI;
  const axis = normalize([
    Math.cos(alpha) * t1[0] + Math.sin(alpha) * t2[0],
    Math.cos(alpha) * t1[1] + Math.sin(alpha) * t2[1],
    Math.cos(alpha) * t1[2] + Math.sin(alpha) * t2[2],
  ]);
  const v = cross(axis, n);
  return { axis, u: n, v };
}

/**
 * Position d'une étoile dans son ruban.
 * @param {[number, number, number]} center centre de la constellation
 * @param {ReturnType<typeof ribbonFrame>} frame
 * @param {number} rank rang de l'étoile dans son document (ordre de position)
 * @param {number} n nombre de passages du document
 * @param {number} chunkId
 * @param {Float32Array} out tableau de sortie
 * @param {number} offset indice de départ (x) dans `out`
 */
function ribbonPoint(center, frame, rank, n, chunkId, out, offset) {
  const root = Math.sqrt(n);
  const length = Math.min(RIBBON_MAX, RIBBON_PER_SQRT * root);
  const radius = Math.min(1.6, 0.22 + 0.035 * root);
  const turns = 1.25 + Math.min(2, root / 12);
  const s = n > 1 ? rank / (n - 1) - 0.5 : 0;
  const angle = s * turns * Math.PI * 2;
  const along = s * length;
  const jitter = 0.1 + 0.012 * root;
  const jx = (hash01(chunkId, 1) - 0.5) * jitter;
  const jy = (hash01(chunkId, 2) - 0.5) * jitter;
  const jz = (hash01(chunkId, 3) - 0.5) * jitter;
  const cu = Math.cos(angle) * radius;
  const sv = Math.sin(angle) * radius;
  for (let k = 0; k < 3; k++) {
    out[offset + k] = center[k] + frame.axis[k] * along + frame.u[k] * cu + frame.v[k] * sv;
  }
  out[offset] += jx;
  out[offset + 1] += jy;
  out[offset + 2] += jz;
}

/**
 * @typedef {{id: number, title: string, type: string}} GalaxyDocument
 * @typedef {{chunk_id: number, document_id: number, position: number}} GalaxyStar
 * @typedef {{
 *   count: number, total: number, sampled: boolean,
 *   positions: Float32Array, types: Float32Array, seeds: Float32Array,
 *   chunkIds: number[], index: Map<number, number>,
 *   documents: Array<{id: number, title: string, type: string, typeCode: number,
 *     center: [number, number, number], stars: number}>
 * }} GalaxyLayout
 */

/**
 * Calcule la disposition des constellations.
 * Les étoiles dont le document est inconnu sont ignorées. Au-delà de `maxStars`, une étoile sur k est
 * gardée (échantillonnage régulier, `sampled: true`) ; les positions des étoiles gardées ne changent pas.
 * @param {{documents?: GalaxyDocument[], stars?: GalaxyStar[]}} data réponse de galaxy_data.php
 * @param {{maxStars?: number}} [options]
 * @returns {GalaxyLayout}
 */
export function layoutConstellations(data, { maxStars = MAX_STARS } = {}) {
  const documents = [...(data?.documents ?? [])]
    .filter((d) => Number.isFinite(d?.id))
    .sort((a, b) => a.id - b.id);
  const byDocument = new Map(documents.map((d) => [d.id, []]));
  for (const star of data?.stars ?? []) {
    const list = byDocument.get(star?.document_id);
    if (list && Number.isFinite(star.chunk_id)) list.push(star);
  }

  const docs = documents.map((doc, rank) => {
    const stars = byDocument.get(doc.id);
    stars.sort((a, b) => a.position - b.position || a.chunk_id - b.chunk_id);
    return {
      id: doc.id,
      title: String(doc.title ?? ''),
      type: doc.type,
      typeCode: typeCode(doc.type),
      center: documentCenter(rank),
      stars: stars.length,
      list: stars,
    };
  });

  const total = docs.reduce((sum, d) => sum + d.stars, 0);
  const sampled = total > maxStars;
  const ratio = sampled ? maxStars / total : 1;
  const count = sampled ? Math.min(maxStars, total) : total;

  const positions = new Float32Array(count * 3);
  const types = new Float32Array(count);
  const seeds = new Float32Array(count);
  const chunkIds = new Array(count);
  const index = new Map();

  let global = 0;
  let written = 0;
  for (const doc of docs) {
    const frame = ribbonFrame(doc.center, doc.id);
    for (let rank = 0; rank < doc.list.length; rank++, global++) {
      // Garde l'étoile si la partie entière de (i × ratio) change : exactement `count` étoiles, réparties.
      if (sampled && Math.floor((global + 1) * ratio) === Math.floor(global * ratio)) continue;
      if (written >= count) break;
      const star = doc.list[rank];
      ribbonPoint(doc.center, frame, rank, doc.list.length, star.chunk_id, positions, written * 3);
      types[written] = doc.typeCode;
      seeds[written] = hash01(star.chunk_id, 0);
      chunkIds[written] = star.chunk_id;
      index.set(star.chunk_id, written);
      written++;
    }
  }

  return {
    count: written,
    total,
    sampled,
    positions: written === count ? positions : positions.slice(0, written * 3),
    types: written === count ? types : types.slice(0, written),
    seeds: written === count ? seeds : seeds.slice(0, written),
    chunkIds: chunkIds.slice(0, written),
    index,
    documents: docs.map(({ list: _list, ...doc }) => doc),
  };
}

/**
 * Étoiles d'un seul document (M4 : nouveau document déposé), sans toucher aux autres constellations.
 * Mêmes positions que layoutConstellations() pour ce document au même rang : `rank` est le rang du
 * document parmi tous les documents triés par id (le dernier pour un document qui vient d'être créé).
 * @param {{id: number, type: string}} doc
 * @param {number} rank
 * @param {GalaxyStar[]} stars étoiles du document (l'ordre d'entrée est libre : tri par position)
 * @returns {{center: [number, number, number], typeCode: number, positions: Float32Array,
 *   seeds: Float32Array, chunkIds: number[]}} positions dans l'ordre de `chunkIds` (ordre de position)
 */
export function layoutDocument(doc, rank, stars) {
  const list = stars
    .filter((s) => Number.isFinite(s?.chunk_id))
    .sort((a, b) => a.position - b.position || a.chunk_id - b.chunk_id);
  const center = documentCenter(rank);
  const frame = ribbonFrame(center, doc.id);
  const positions = new Float32Array(list.length * 3);
  const seeds = new Float32Array(list.length);
  list.forEach((star, i) => {
    ribbonPoint(center, frame, i, list.length, star.chunk_id, positions, i * 3);
    seeds[i] = hash01(star.chunk_id, 0);
  });
  return { center, typeCode: typeCode(doc.type), positions, seeds, chunkIds: list.map((s) => s.chunk_id) };
}

/**
 * Poussière de fond : points répartis dans une coquille lointaine, tirés avec la graine donnée.
 * @param {number} count
 * @param {() => number} random générateur de rng.js
 * @param {{inner?: number, outer?: number}} [options]
 * @returns {{positions: Float32Array, seeds: Float32Array}}
 */
export function dustField(count, random, { inner = 24, outer = 60 } = {}) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const theta = random() * Math.PI * 2;
    const ring = Math.sqrt(1 - y * y);
    const r = inner + (outer - inner) * Math.cbrt(random());
    positions[i * 3] = Math.cos(theta) * ring * r;
    positions[i * 3 + 1] = y * r * 0.8;
    positions[i * 3 + 2] = Math.sin(theta) * ring * r;
    seeds[i] = random();
  }
  return { positions, seeds };
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
