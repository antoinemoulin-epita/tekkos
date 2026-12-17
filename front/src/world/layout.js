/**
 * Disposition « constellations » de la galaxie (THE_PLAN §4.6), sans dépendance à three :
 * fonctions pures, testées par Vitest (tests/front/layout.test.js).
 *
 * - Une constellation par document. Les centres sont posés sur une coquille (rayon 9) par une spirale
 *   à angle d'or dont la hauteur suit la suite du nombre d'or : le centre d'un document ne dépend que
 *   de son rang (documents triés par id). Un nouveau document (id plus grand) ne déplace pas les autres.
 * - Chaque document est une petite coquille aplatie (sphéroïde aplati, orientation et aplatissement semés par
 *   son id) dont le rayon croît avec √n (plafonné). Ses étoiles y sont réparties par une spirale de Fibonacci,
 *   dans l'ordre de `position` : la première près d'un pôle, la dernière près de l'autre (l'ordre du texte se
 *   lit comme une latitude, et l'arrivée de M4 balaie la coquille d'un pôle à l'autre). Petit écart semé par
 *   chunk_id. La position d'une étoile ne dépend que de son document, de son rang et du nombre de passages du
 *   document : l'échantillonnage au-delà du plafond ne déplace pas les étoiles gardées.
 * - Nébuleuse d'un document (nebulaPoints) : grains neutres, décoratifs, sur la même coquille et un peu dans
 *   son volume ; ils dessinent la forme de la constellation mais ne sont pas des passages (couleur neutre,
 *   jamais celle du type : seules les étoiles colorées sont des données).
 * - Mêmes entrées, mêmes positions, à chaque visite : aucun tirage dépendant de l'heure ou de Math.random.
 */
import { hash01, hash32, mulberry32 } from './rng.js';

export const SHELL_RADIUS = 9;
/** Aplatissement vertical de la coquille : la galaxie remplit mieux un écran large. */
export const SHELL_FLATTEN = 0.62;
/** Au-delà, échantillonnage régulier (THE_PLAN §4.8 : 20 000 étoiles en un appel de dessin). */
export const MAX_STARS = 20000;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const INV_PHI = (Math.sqrt(5) - 1) / 2;
/** Rayon d'une constellation : BASE + PER_SQRT × √n, plafonné à MAX (unités du monde). */
export const CONSTELLATION_RADIUS = Object.freeze({ base: 0.3, perSqrt: 0.06, max: 1.6 });
/** Graine des nébuleuses (combinée à l'id du document). */
const NEBULA_SEED = 0x4e62;
/** Part des grains de nébuleuse posés sur la coquille (le reste remplit faiblement son volume). */
const NEBULA_SHELL = 0.86;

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
 * Rayon de la coquille d'un document de `n` passages.
 * @param {number} n
 */
export function constellationRadius(n) {
  const { base, perSqrt, max } = CONSTELLATION_RADIUS;
  return Math.min(max, base + perSqrt * Math.sqrt(Math.max(1, n)));
}

/**
 * Forme de la constellation d'un document : repère (axe polaire et deux vecteurs du plan équatorial),
 * aplatissement, phase de la spirale et rayon. Axe polaire penché entre la verticale et la normale de la
 * coquille de la galaxie, orientation et aplatissement semés par l'id : chaque constellation a son allure.
 * @param {[number, number, number]} center
 * @param {number} documentId
 * @param {number} n nombre de passages du document
 * @returns {ConstellationShape}
 */
export function constellationShape(center, documentId, n) {
  const len = Math.hypot(center[0], center[1], center[2]) || 1;
  const outward = [center[0] / len, center[1] / len, center[2] / len];
  const tilt = 0.25 + 0.5 * hash01(documentId, 7);
  const spin = hash01(documentId, 10) * Math.PI * 2;
  const side = normalize(cross(outward, [0, 1, 0]).map((v, k) => v + (k === 1 ? 0.001 : 0)));
  const lean = [
    Math.cos(spin) * side[0] + Math.sin(spin) * outward[0],
    Math.cos(spin) * side[1] + Math.sin(spin) * outward[1],
    Math.cos(spin) * side[2] + Math.sin(spin) * outward[2],
  ];
  const axis = normalize([lean[0] * tilt, 1 - tilt + lean[1] * tilt, lean[2] * tilt]);
  const u = normalize(Math.abs(axis[1]) > 0.95 ? cross(axis, [1, 0, 0]) : cross(axis, [0, 1, 0]));
  const v = cross(axis, u);
  return {
    axis,
    u,
    v,
    flat: 0.36 + 0.46 * hash01(documentId, 8),
    phase: hash01(documentId, 9) * Math.PI * 2,
    radius: constellationRadius(n),
  };
}

/**
 * Position d'une étoile sur la coquille de son document (spirale de Fibonacci, ordre du texte).
 * @param {[number, number, number]} center centre de la constellation
 * @param {ConstellationShape} shape
 * @param {number} rank rang de l'étoile dans son document (ordre de position)
 * @param {number} n nombre de passages du document
 * @param {number} chunkId
 * @param {Float32Array} out tableau de sortie
 * @param {number} offset indice de départ (x) dans `out`
 */
function constellationPoint(center, shape, rank, n, chunkId, out, offset) {
  const y = n > 1 ? 1 - (2 * (rank + 0.5)) / n : 0;
  const ring = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = rank * GOLDEN_ANGLE + shape.phase;
  const r = shape.radius * (1 + (hash01(chunkId, 1) - 0.5) * 0.14);
  const jitter = shape.radius * 0.035;
  const lx = Math.cos(theta) * ring * r + (hash01(chunkId, 2) - 0.5) * jitter;
  const ly = y * r * shape.flat;
  const lz = Math.sin(theta) * ring * r + (hash01(chunkId, 3) - 0.5) * jitter;
  for (let k = 0; k < 3; k++) {
    out[offset + k] = center[k] + shape.u[k] * lx + shape.axis[k] * ly + shape.v[k] * lz;
  }
}

/**
 * Grains de la nébuleuse d'un document (décor, pas des passages) : la plupart sur la coquille, avec une
 * faible épaisseur, le reste dans son volume. Normales (repère de la galaxie) : celle du sphéroïde pour les
 * grains de la coquille, nulle pour ceux du volume (le shader n'éclaire selon l'angle de vue que la coquille).
 * Mêmes grains à chaque visite (graine dérivée de l'id).
 * @param {[number, number, number]} center
 * @param {ConstellationShape} shape
 * @param {number} documentId
 * @param {number} count
 * @returns {{positions: Float32Array, normals: Float32Array, seeds: Float32Array}}
 */
export function nebulaPoints(center, shape, documentId, count) {
  const n = Math.max(0, Math.floor(count));
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const seeds = new Float32Array(n);
  const rng = mulberry32(hash32(documentId) ^ NEBULA_SEED);
  const { u, v, axis, flat, radius } = shape;
  for (let i = 0; i < n; i++) {
    const y = rng() * 2 - 1;
    const theta = rng() * Math.PI * 2;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const onShell = rng() < NEBULA_SHELL;
    // Épaisseur gaussienne de la coquille ; volume rempli vers le centre.
    const g = Math.sqrt(-2 * Math.log(Math.max(1e-6, rng()))) * Math.cos(rng() * Math.PI * 2);
    const r = onShell ? radius * (1 + g * 0.035) : radius * Math.cbrt(rng()) * 0.9;
    const lx = Math.cos(theta) * ring;
    const ly = y;
    const lz = Math.sin(theta) * ring;
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = center[k] + (u[k] * lx + axis[k] * ly * flat + v[k] * lz) * r;
    }
    if (onShell) {
      // Normale du sphéroïde x² + z² + (y / flat)² = R² : gradient (x, y / flat², z) au point (x, y × flat, z).
      const nx = lx;
      const ny = ly / flat;
      const nz = lz;
      const l = Math.hypot(nx, ny, nz) || 1;
      for (let k = 0; k < 3; k++) normals[i * 3 + k] = (u[k] * nx + axis[k] * ny + v[k] * nz) / l;
    }
    seeds[i] = rng();
  }
  return { positions, normals, seeds };
}

/**
 * @typedef {{id: number, title: string, type: string}} GalaxyDocument
 * @typedef {{chunk_id: number, document_id: number, position: number}} GalaxyStar
 * @typedef {{axis: number[], u: number[], v: number[], flat: number, phase: number, radius: number}}
 *   ConstellationShape repère (axe polaire, plan équatorial), aplatissement, phase de la spirale, rayon
 * @typedef {{
 *   count: number, total: number, sampled: boolean,
 *   positions: Float32Array, types: Float32Array, seeds: Float32Array,
 *   chunkIds: number[], index: Map<number, number>,
 *   documents: Array<{id: number, title: string, type: string, typeCode: number,
 *     center: [number, number, number], stars: number, shape: ConstellationShape}>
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
    const center = documentCenter(rank);
    return {
      id: doc.id,
      title: String(doc.title ?? ''),
      type: doc.type,
      typeCode: typeCode(doc.type),
      center,
      stars: stars.length,
      shape: constellationShape(center, doc.id, stars.length),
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
    for (let rank = 0; rank < doc.list.length; rank++, global++) {
      // Garde l'étoile si la partie entière de (i × ratio) change : exactement `count` étoiles, réparties.
      if (sampled && Math.floor((global + 1) * ratio) === Math.floor(global * ratio)) continue;
      if (written >= count) break;
      const star = doc.list[rank];
      constellationPoint(doc.center, doc.shape, rank, doc.list.length, star.chunk_id, positions, written * 3);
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
 *   seeds: Float32Array, chunkIds: number[], shape: ConstellationShape}} positions dans l'ordre de
 *   `chunkIds` (ordre de position)
 */
export function layoutDocument(doc, rank, stars) {
  const list = stars
    .filter((s) => Number.isFinite(s?.chunk_id))
    .sort((a, b) => a.position - b.position || a.chunk_id - b.chunk_id);
  const center = documentCenter(rank);
  const shape = constellationShape(center, doc.id, list.length);
  const positions = new Float32Array(list.length * 3);
  const seeds = new Float32Array(list.length);
  list.forEach((star, i) => {
    constellationPoint(center, shape, i, list.length, star.chunk_id, positions, i * 3);
    seeds[i] = hash01(star.chunk_id, 0);
  });
  return {
    center,
    typeCode: typeCode(doc.type),
    positions,
    seeds,
    chunkIds: list.map((s) => s.chunk_id),
    shape,
  };
}

/**
 * Poussière ambiante : grains neutres, décoratifs (pas des passages), tirés avec la graine donnée. Une part
 * dessine un disque galactique fin à deux bras spiraux autour du prisme (le plan de la galaxie), le reste
 * remplit un grand volume aplati. Elle donne de la profondeur et une allure de galaxie, sans couleur de type.
 * @param {number} count
 * @param {() => number} random générateur de rng.js
 * @param {{inner?: number, outer?: number, disc?: number}} [options] rayons du volume ; disc : part du disque
 * @returns {{positions: Float32Array, seeds: Float32Array}}
 */
export function dustField(count, random, { inner = 4, outer = 46, disc = 0.55 } = {}) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const inDisc = Math.round(count * disc);
  for (let i = 0; i < count; i++) {
    if (i < inDisc) {
      // Bras spiraux logarithmiques : angle = enroulement × ln(r) + bras, écart gaussien qui s'élargit.
      const r = 3.2 + 26 * random() ** 0.8;
      const arm = (Math.floor(random() * 2) % 2) * Math.PI;
      const spread = gaussian(random) * (0.22 + r * 0.012);
      const angle = 2.4 * Math.log(r) + arm + spread;
      const height = gaussian(random) * (0.12 + r * 0.018);
      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = height;
      positions[i * 3 + 2] = Math.sin(angle) * r;
    } else {
      const y = random() * 2 - 1;
      const theta = random() * Math.PI * 2;
      const ring = Math.sqrt(1 - y * y);
      const r = inner + (outer - inner) * Math.sqrt(random());
      positions[i * 3] = Math.cos(theta) * ring * r;
      positions[i * 3 + 1] = y * r * 0.6;
      positions[i * 3 + 2] = Math.sin(theta) * ring * r;
    }
    seeds[i] = random();
  }
  return { positions, seeds };
}

/**
 * Tirage gaussien centré réduit (Box-Muller).
 * @param {() => number} random
 */
function gaussian(random) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-6, random()))) * Math.cos(random() * Math.PI * 2);
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
