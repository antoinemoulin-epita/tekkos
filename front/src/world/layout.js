/**
 * Disposition « anneau » de la galaxie (THE_PLAN §4.6), sans dépendance à three : fonctions pures, testées par
 * Vitest (tests/front/layout.test.js).
 *
 * Un seul héros : un grand orbe de grains fins (le prisme au centre) que parcourt une ceinture de lumière
 * inclinée, l'anneau des documents.
 * - Orbe (orbPoints) : coquille sphérique fine de rayon ORB.radius, décor jamais compté.
 * - Anneau (RING) : une grande ceinture de la sphère elle-même, posée sur sa surface et à peine gonflée
 *   (rayon RING.radius, environ 1 % au-dessus de l'orbe), inclinée une fois pour toutes (roulis puis
 *   ouverture vers la caméra : vu de l'accueil, un courant en diagonale qui monte vers la droite, passe devant
 *   le prisme par le bas puis derrière lui par le haut). Sa ligne médiane ondule doucement (waveLift : trois
 *   ondulations par tour, en travers de la ceinture) et chaque point reste à la distance voulue du centre :
 *   la ceinture épouse la courbure. Chaque document occupe un segment (ringSegments) : longueur
 *   proportionnelle à son nombre de passages (plus un), petit espace entre deux documents ; les documents se
 *   suivent par id croissant, un nouveau document (id plus grand) prend le dernier segment. Le centre d'un
 *   document est le milieu de son segment, sur la ligne médiane.
 * - Étoiles (une par passage) : le long du segment de leur document, dans l'ordre du texte, avec un léger
 *   étalement semé par chunk_id (en travers de la ceinture, en épaisseur, et un peu le long). La position d'une
 *   étoile ne dépend que des segments (donc du nombre de passages de chaque document) et de son rang :
 *   l'échantillonnage au-delà du plafond ne déplace pas les étoiles gardées. Ajouter ou retirer un document
 *   redistribue les segments : Galaxy anime alors la transition (aucun saut).
 * - Ceinture de décor (bandPoints) : grains neutres tout autour de l'anneau, un peu plus étalés que les
 *   étoiles, qui donnent à la ceinture la matière d'un courant (jamais comptés).
 * - Halo (haloPoints) : quelques milliers de grains clairsemés autour de l'orbe (décor).
 * - Mêmes entrées, mêmes positions, à chaque visite : aucun tirage dépendant de l'heure ou de Math.random.
 */
import { hash01 } from './rng.js';

const TAU = Math.PI * 2;

/** Orbe héros : rayon (unités du monde) et épaisseur relative de la coquille (écart type). */
export const ORB = Object.freeze({ radius: 2.9, thickness: 0.0035 });

/**
 * Anneau des documents (ceinture de l'orbe) : distance au centre (sur la surface, à peine gonflée),
 * étalement des étoiles (écart type en épaisseur, le long du rayon, puis en travers de la ceinture),
 * étalement des grains de décor, ondulation de la ligne médiane (amplitude en unités du monde, nombre
 * d'ondulations par tour, phase), inclinaison (ouverture vers la caméra autour de x, roulis autour de z,
 * radians), angle de départ du premier document, espace entre deux documents (radians, au plus `gapShare` du
 * tour en tout), étalement le long du segment (part de l'écart entre deux étoiles).
 */
export const RING = Object.freeze({
  radius: 2.93,
  spread: 0.012,
  lift: 0.07,
  decorSpread: 0.016,
  decorLift: 0.088,
  wave: 0.09,
  waveFreq: 3,
  wavePhase: Math.PI,
  tiltX: 0.04,
  tiltZ: 0.52,
  start: Math.PI + 0.55,
  gap: 0.075,
  gapShare: 0.3,
  along: 0.45,
});

/** Élargissement de la bande des étoiles : facteur √(total / ref), borné à max. */
export const WIDEN = Object.freeze({ ref: 1500, max: 1.6 });

/** Halo : rayon de départ et portée moyenne au-delà (parts du rayon de l'orbe), portée maximale. */
export const HALO = Object.freeze({ inner: 1.035, reach: 0.2, max: 0.85 });

/** Au-delà, échantillonnage régulier (THE_PLAN §4.8 : 20 000 étoiles en un appel de dessin). */
export const MAX_STARS = 20000;

/** Codes de type des étoiles (attribut aType du shader). */
export const TYPE_CODES = Object.freeze({ pdf: 0, docx: 1, txt: 2 });
/** Code réservé au décor (orbe, bande, halo : pas des passages). */
export const DECOR_TYPE = 3;

/** Inclinaison de l'anneau : ouverture autour de x (le devant descend), puis roulis autour de z. */
const TILT = (() => {
  const cx = Math.cos(RING.tiltX);
  const sx = Math.sin(RING.tiltX);
  const cz = Math.cos(RING.tiltZ);
  const sz = Math.sin(RING.tiltZ);
  // Rz × Rx, par lignes.
  return [
    [cz, -sz * cx, sz * sx],
    [sz, cz * cx, -cz * sx],
    [0, sx, cx],
  ];
})();

/**
 * Point du plan de l'anneau (x, hauteur y, z) vers le repère de la galaxie.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number[] | Float32Array} [out]
 * @param {number} [offset]
 */
export function tiltPoint(x, y, z, out = [0, 0, 0], offset = 0) {
  for (let k = 0; k < 3; k++) out[offset + k] = TILT[k][0] * x + TILT[k][1] * y + TILT[k][2] * z;
  return out;
}

/** Normale du plan de l'anneau (axe de sa rotation lente). */
export const RING_NORMAL = Object.freeze(tiltPoint(0, 1, 0));
/** Axes du plan de l'anneau (angle 0, puis angle π/2) : le shader y lit l'angle d'un grain (ondulation). */
export const RING_X = Object.freeze(tiltPoint(1, 0, 0));
export const RING_Z = Object.freeze(tiltPoint(0, 0, 1));

/**
 * Hauteur de la ligne médiane de la ceinture hors du plan de l'anneau, à l'angle `theta` du plan (radians) :
 * ondulation douce, RING.waveFreq fois par tour. Le shader de la galaxie (galaxy.vert.glsl, beltWave) calcule
 * la même pour les grains de décor qui coulent le long de la ceinture.
 * @param {number} theta
 */
export function waveLift(theta) {
  return RING.wave * Math.sin(RING.waveFreq * theta + RING.wavePhase);
}

/**
 * Point de la ceinture à l'abscisse `s` (radians, comptés depuis RING.start dans le sens du texte), à la
 * distance `radial` du centre (le point est sur la sphère de ce rayon : la ceinture épouse la courbure) et à
 * l'écart `across` de la ligne médiane ondulée, en travers de la ceinture.
 * @param {number} s
 * @param {number} radial
 * @param {number} across
 * @param {number[] | Float32Array} [out]
 * @param {number} [offset]
 */
export function ringPoint(s, radial, across, out = [0, 0, 0], offset = 0) {
  const theta = RING.start - s;
  const lift = waveLift(theta) + across;
  const flat = Math.sqrt(Math.max(0, radial * radial - lift * lift));
  return tiltPoint(Math.cos(theta) * flat, lift, Math.sin(theta) * flat, out, offset);
}

/**
 * Code numérique d'un type de document ; « txt » par défaut pour une valeur inconnue.
 * @param {string} type
 * @returns {number}
 */
export function typeCode(type) {
  return TYPE_CODES[type] ?? TYPE_CODES.txt;
}

/**
 * Segments de l'anneau : un par document, dans l'ordre donné, de longueur proportionnelle à (n + 1), séparés
 * par un petit espace (le même partout). Abscisses en radians depuis RING.start ; le tour est complet.
 * @param {number[]} counts nombre de passages de chaque document
 * @returns {Array<{start: number, span: number}>}
 */
export function ringSegments(counts) {
  const n = counts.length;
  if (n === 0) return [];
  const gap = Math.min(RING.gap, (TAU * RING.gapShare) / n);
  const available = TAU - n * gap;
  const weights = counts.map((c) => Math.max(0, Number(c) || 0) + 1);
  const sum = weights.reduce((a, b) => a + b, 0);
  let s = gap / 2;
  return weights.map((w) => {
    const span = (available * w) / sum;
    const segment = { start: s, span };
    s += span + gap;
    return segment;
  });
}

/**
 * Tirage gaussien centré réduit et semé (Box-Muller sur deux canaux de hash01), borné à ±2,6.
 * @param {number} id
 * @param {number} channel
 */
function seededGaussian(id, channel) {
  const u = Math.max(1e-6, hash01(id, channel));
  const v = hash01(id, channel + 1);
  const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  return Math.max(-2.6, Math.min(2.6, g));
}

/**
 * Position d'une étoile sur l'anneau : rang `rank` parmi `n` passages, dans le segment de son document.
 * @param {{start: number, span: number}} segment
 * @param {number} rank
 * @param {number} n
 * @param {number} chunkId
 * @param {number} widen élargissement de la bande (bandWiden)
 * @param {Float32Array} out
 * @param {number} offset
 */
function starPoint(segment, rank, n, chunkId, widen, out, offset) {
  const along = (hash01(chunkId, 3) - 0.5) * RING.along;
  const s = segment.start + (segment.span * (rank + 0.5 + along)) / Math.max(1, n);
  const radial = RING.radius + seededGaussian(chunkId, 5) * RING.spread * widen;
  const lift = seededGaussian(chunkId, 7) * RING.lift * widen;
  ringPoint(s, radial, lift, out, offset);
}

/**
 * Élargissement de la bande des étoiles pour `total` passages : 1 jusqu'à WIDEN.ref, puis √(total / ref),
 * au plus WIDEN.max.
 * @param {number} total
 */
export function bandWiden(total) {
  return Math.min(WIDEN.max, Math.max(1, Math.sqrt(Math.max(0, total) / WIDEN.ref)));
}

/**
 * @typedef {{id: number, title: string, type: string}} GalaxyDocument
 * @typedef {{chunk_id: number, document_id: number, position: number}} GalaxyStar
 * @typedef {{
 *   count: number, total: number, sampled: boolean,
 *   positions: Float32Array, types: Float32Array, seeds: Float32Array,
 *   chunkIds: number[], index: Map<number, number>,
 *   documents: Array<{id: number, title: string, type: string, typeCode: number,
 *     center: [number, number, number], stars: number, start: number, span: number}>
 * }} GalaxyLayout
 */

/**
 * Calcule la disposition en anneau.
 * Les étoiles dont le document est inconnu sont ignorées. Au-delà de `maxStars`, une étoile sur k est
 * gardée (échantillonnage régulier, `sampled: true`) ; les positions des étoiles gardées ne changent pas.
 * @param {{documents?: GalaxyDocument[], stars?: GalaxyStar[]} | null} data réponse de galaxy_data.php
 * @param {{maxStars?: number}} [options]
 * @returns {GalaxyLayout}
 */
export function layoutRing(data, { maxStars = MAX_STARS } = {}) {
  const documents = [...(data?.documents ?? [])]
    .filter((d) => Number.isFinite(d?.id))
    .sort((a, b) => a.id - b.id);
  const byDocument = new Map(documents.map((d) => [d.id, []]));
  for (const star of data?.stars ?? []) {
    const list = byDocument.get(star?.document_id);
    if (list && Number.isFinite(star.chunk_id)) list.push(star);
  }
  const lists = documents.map((doc) => {
    const stars = byDocument.get(doc.id);
    stars.sort((a, b) => a.position - b.position || a.chunk_id - b.chunk_id);
    return stars;
  });
  const segments = ringSegments(lists.map((l) => l.length));

  const docs = documents.map((doc, k) => {
    const { start, span } = segments[k];
    return {
      id: doc.id,
      title: String(doc.title ?? ''),
      type: doc.type,
      typeCode: typeCode(doc.type),
      center: /** @type {[number, number, number]} */ (ringPoint(start + span / 2, RING.radius, 0)),
      stars: lists[k].length,
      start,
      span,
    };
  });

  const total = docs.reduce((sum, d) => sum + d.stars, 0);
  const widen = bandWiden(total);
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
  docs.forEach((doc, k) => {
    const list = lists[k];
    for (let rank = 0; rank < list.length; rank++, global++) {
      // Garde l'étoile si la partie entière de (i × ratio) change : exactement `count` étoiles, réparties.
      if (sampled && Math.floor((global + 1) * ratio) === Math.floor(global * ratio)) continue;
      if (written >= count) break;
      const star = list[rank];
      starPoint(segments[k], rank, list.length, star.chunk_id, widen, positions, written * 3);
      types[written] = doc.typeCode;
      seeds[written] = hash01(star.chunk_id, 0);
      chunkIds[written] = star.chunk_id;
      index.set(star.chunk_id, written);
      written++;
    }
  });

  return {
    count: written,
    total,
    sampled,
    positions: written === count ? positions : positions.slice(0, written * 3),
    types: written === count ? types : types.slice(0, written),
    seeds: written === count ? seeds : seeds.slice(0, written),
    chunkIds: chunkIds.slice(0, written),
    index,
    documents: docs,
  };
}

/**
 * Orbe héros : coquille sphérique fine de grains (décor, jamais comptée), tirée uniformément. Mêmes grains à
 * chaque visite (graine fixe).
 * @param {number} count
 * @param {() => number} random générateur de rng.js
 * @param {number} [radius]
 * @returns {{positions: Float32Array, seeds: Float32Array}}
 */
export function orbPoints(count, random, radius = ORB.radius) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const theta = random() * TAU;
    const ring = Math.sqrt(1 - y * y);
    const r = radius * (1 + gaussian(random) * ORB.thickness);
    positions[i * 3] = Math.cos(theta) * ring * r;
    positions[i * 3 + 1] = y * r;
    positions[i * 3 + 2] = Math.sin(theta) * ring * r;
    seeds[i] = random();
  }
  return { positions, seeds };
}

/**
 * Halo : grains clairsemés autour de l'orbe, plus nombreux près de sa surface (loi exponentielle).
 * @param {number} count
 * @param {() => number} random
 * @param {number} [radius] rayon de l'orbe
 * @returns {{positions: Float32Array, seeds: Float32Array}}
 */
export function haloPoints(count, random, radius = ORB.radius) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const theta = random() * TAU;
    const ring = Math.sqrt(1 - y * y);
    const reach = Math.min(HALO.max, -Math.log(Math.max(1e-6, random())) * HALO.reach);
    const r = radius * (HALO.inner + reach);
    positions[i * 3] = Math.cos(theta) * ring * r;
    positions[i * 3 + 1] = y * r;
    positions[i * 3 + 2] = Math.sin(theta) * ring * r;
    seeds[i] = random();
  }
  return { positions, seeds };
}

/**
 * Grains de la ceinture (décor) : tout autour de l'anneau, sur la ligne médiane ondulée, étalés en travers un
 * peu plus que les étoiles ; une petite part s'écarte davantage (bord du courant, jamais tranché).
 * @param {number} count
 * @param {() => number} random
 * @returns {{positions: Float32Array, seeds: Float32Array}}
 */
export function bandPoints(count, random) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const wide = random() < 0.1 ? 2 : 1;
    const s = random() * TAU;
    const radial = RING.radius + gaussian(random) * RING.decorSpread * wide;
    const lift = gaussian(random) * RING.decorLift * wide;
    ringPoint(s, radial, lift, positions, i * 3);
    seeds[i] = random();
  }
  return { positions, seeds };
}

/**
 * Tirage gaussien centré réduit (Box-Muller).
 * @param {() => number} random
 */
function gaussian(random) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-6, random()))) * Math.cos(random() * TAU);
}
