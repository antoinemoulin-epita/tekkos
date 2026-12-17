/**
 * Disposition « constellations » de la galaxie (THE_PLAN §4.6), sans dépendance à three :
 * fonctions pures, testées par Vitest (tests/front/layout.test.js).
 *
 * - Une constellation par document, posée dans un disque épais et incliné autour du prisme (ORBIT) : spirale
 *   à angle d'or dont le rayon croît avec √rang, écarts semés en rayon, en angle et en hauteur. Le disque est
 *   incliné vers la caméra : les documents de devant sont plus bas et plus proches, ceux du fond plus hauts et
 *   plus lointains ; l'anneau entoure le prisme sans le couvrir (rayon intérieur, et une grande constellation
 *   est éloignée de son propre rayon). Le centre d'un document ne dépend que de son rang (documents triés par
 *   id) et de sa propre taille : un nouveau document (id plus grand) se pose au bord du disque sans déplacer
 *   les autres.
 * - Chaque document a sa forme, semée par son id (SHAPES) : coquille aplatie, disque, anneau, nuage diffus ou
 *   petite spirale, avec une orientation, une densité de poussière et un aplatissement propres. Sa taille suit
 *   √n (n : nombre réel de passages). Ses étoiles (une par passage) y sont placées dans l'ordre du texte : d'un
 *   pôle à l'autre (coquille, nuage), du centre vers le bord (disque, spirale), en faisant le tour (anneau).
 *   Petit écart semé par chunk_id. La position d'une étoile ne dépend que de son document, de son rang et du
 *   nombre de passages du document : l'échantillonnage au-delà du plafond ne déplace pas les étoiles gardées.
 * - Nébuleuse d'un document (nebulaPoints) : grains neutres, décoratifs, qui dessinent la forme ; ils ne sont pas
 *   des passages (couleur neutre, jamais celle du type : seules les étoiles colorées sont des données).
 * - Mêmes entrées, mêmes positions, à chaque visite : aucun tirage dépendant de l'heure ou de Math.random.
 */
import { hash01, hash32, mulberry32 } from './rng.js';

/**
 * Disque des documents autour du prisme (unités du monde) : rayon intérieur, pas radial (rayon = inner +
 * step × √(rang + 0,5)), écart radial semé, demi-épaisseur, étirement de l'ellipse : plus étroite en largeur
 * (stretchX), peu profonde devant (front, côté caméra : aucune nébuleuse géante au premier plan) et profonde
 * derrière (back) ; la profondeur ne prend pas de place à l'écran et laisse libre la zone de lecture.
 * Inclinaison vers la caméra (autour de x) et roulis (autour de z), en radians.
 */
export const ORBIT = Object.freeze({
  inner: 3.2,
  step: 0.56,
  jitter: 1,
  thickness: 1.1,
  stretchX: 0.7,
  front: 0.85,
  back: 1.5,
  tiltX: 0.38,
  tiltZ: -0.12,
});
/** Au-delà, échantillonnage régulier (THE_PLAN §4.8 : 20 000 étoiles en un appel de dessin). */
export const MAX_STARS = 20000;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Rayon d'une constellation : BASE + PER_SQRT × √n, plafonné à MAX (unités du monde). */
export const CONSTELLATION_RADIUS = Object.freeze({ base: 0.2, perSqrt: 0.085, max: 1.6 });
/** Formes des constellations (attribut `kind` de ConstellationShape). */
export const SHAPES = Object.freeze(['shell', 'disc', 'ring', 'cloud', 'spiral']);
/** Poids des formes : les formes calmes (coquille, nuage) dominent, anneaux et spirales restent rares. */
const SHAPE_WEIGHTS = Object.freeze([0.28, 0.2, 0.15, 0.22, 0.15]);
/** Canal de hachage du choix de la forme (arbitraire, fixe : même forme à chaque visite). */
const SHAPE_CHANNEL = 364;
/** Graine des nébuleuses (combinée à l'id du document). */
const NEBULA_SEED = 0x4e62;
/** Part des grains de nébuleuse posés sur la coquille (le reste remplit faiblement son volume). */
const NEBULA_SHELL = 0.86;
/** Enroulement des petites spirales (radians du centre au bord). */
const SPIRAL_TWIST = 2.4;

/** Codes de type des étoiles (attribut aType du shader). */
export const TYPE_CODES = Object.freeze({ pdf: 0, docx: 1, txt: 2 });
/** Code réservé à la poussière de fond (pas un passage). */
export const DUST_TYPE = 3;

/** Inclinaison du disque : rotation autour de x (le devant descend), puis roulis autour de z. */
const TILT = (() => {
  const cx = Math.cos(ORBIT.tiltX);
  const sx = Math.sin(ORBIT.tiltX);
  const cz = Math.cos(ORBIT.tiltZ);
  const sz = Math.sin(ORBIT.tiltZ);
  // Rz × Rx, par lignes.
  return [
    [cz, -sz * cx, sz * sx],
    [sz, cz * cx, -cz * sx],
    [0, sx, cx],
  ];
})();

/**
 * Point du plan du disque (x, hauteur y, z) vers le monde.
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

/** Normale du plan du disque (monde). */
export const ORBIT_NORMAL = Object.freeze(tiltPoint(0, 1, 0));

/**
 * Code numérique d'un type de document ; « txt » par défaut pour une valeur inconnue.
 * @param {string} type
 * @returns {number}
 */
export function typeCode(type) {
  return TYPE_CODES[type] ?? TYPE_CODES.txt;
}

/**
 * Centre de la constellation de rang `rank` (0 pour le plus petit id), dans le disque incliné. Une grande
 * constellation est éloignée d'autant (`radius`) : elle ne mord jamais sur le prisme. Le centre ne dépend que
 * du rang et de la taille du document lui-même, jamais des autres documents.
 * @param {number} rank
 * @param {number} [radius] rayon de la constellation (constellationRadius)
 * @returns {[number, number, number]}
 */
export function documentCenter(rank, radius = 0) {
  const { inner, step, jitter, thickness, stretchX, front, back } = ORBIT;
  const theta = rank * GOLDEN_ANGLE + (hash01(rank, 21) - 0.5) * 0.7;
  const r =
    inner +
    step * Math.sqrt(rank + 0.5) +
    (hash01(rank, 22) - 0.5) * jitter +
    Math.max(0, radius - 0.5) * 0.9;
  // Hauteur hors du plan : loi triangulaire (deux tirages), plus de documents près du plan.
  const h = (hash01(rank, 23) + hash01(rank, 24) - 1) * thickness;
  const depth = Math.sin(theta);
  const out = tiltPoint(Math.cos(theta) * r * stretchX, h, depth * r * (depth > 0 ? front : back));
  return /** @type {[number, number, number]} */ (out);
}

/**
 * Rayon d'un document de `n` passages.
 * @param {number} n
 */
export function constellationRadius(n) {
  const { base, perSqrt, max } = CONSTELLATION_RADIUS;
  return Math.min(max, base + perSqrt * Math.sqrt(Math.max(1, n)));
}

/**
 * Forme de la constellation d'un document : genre (SHAPES), repère (axe et deux vecteurs du plan équatorial),
 * aplatissement, phase, rayon et densité de poussière. Tout est semé par l'id : chaque document a son allure,
 * la même à chaque visite.
 * @param {[number, number, number]} _center
 * @param {number} documentId
 * @param {number} n nombre de passages du document
 * @returns {ConstellationShape}
 */
export function constellationShape(_center, documentId, n) {
  let pick = hash01(documentId, SHAPE_CHANNEL);
  let k = 0;
  while (k < SHAPES.length - 1 && pick >= SHAPE_WEIGHTS[k]) pick -= SHAPE_WEIGHTS[k++];
  const kind = SHAPES[k];
  // Axe : direction quelconque de la sphère (orientation propre à chaque document).
  const z = hash01(documentId, 7) * 2 - 1;
  const phi = hash01(documentId, 10) * Math.PI * 2;
  const ring = Math.sqrt(Math.max(0, 1 - z * z));
  const axis = [ring * Math.cos(phi), z, ring * Math.sin(phi)];
  const u = normalize(Math.abs(axis[1]) > 0.95 ? cross(axis, [1, 0, 0]) : cross(axis, [0, 1, 0]));
  const v = cross(axis, u);
  const h = hash01(documentId, 8);
  const flat = { shell: 0.45 + 0.45 * h, disc: 0.08, ring: 0.2, cloud: 0.55 + 0.4 * h, spiral: 0.07 }[kind];
  return {
    kind,
    axis,
    u,
    v,
    flat,
    phase: hash01(documentId, 9) * Math.PI * 2,
    radius: constellationRadius(n),
    density: 0.55 + 1.05 * hash01(documentId, 13),
  };
}

/**
 * Position d'une étoile dans sa constellation, selon la forme, dans l'ordre du texte.
 * @param {[number, number, number]} center centre de la constellation
 * @param {ConstellationShape} shape
 * @param {number} rank rang de l'étoile dans son document (ordre de position)
 * @param {number} n nombre de passages du document
 * @param {number} chunkId
 * @param {Float32Array} out tableau de sortie
 * @param {number} offset indice de départ (x) dans `out`
 */
function constellationPoint(center, shape, rank, n, chunkId, out, offset) {
  const R = shape.radius;
  const s = (rank + 0.5) / Math.max(1, n);
  const j1 = hash01(chunkId, 1) - 0.5;
  const j2 = hash01(chunkId, 2) - 0.5;
  const j3 = hash01(chunkId, 3) - 0.5;
  let lx;
  let ly;
  let lz;
  switch (shape.kind) {
    case 'disc': {
      // Du centre vers le bord (phyllotaxie).
      const r = R * Math.sqrt(s) * (1 + j1 * 0.1);
      const theta = rank * GOLDEN_ANGLE + shape.phase;
      lx = Math.cos(theta) * r;
      lz = Math.sin(theta) * r;
      ly = j2 * R * shape.flat * 2;
      break;
    }
    case 'ring': {
      // Le tour de l'anneau, dans l'ordre du texte.
      const theta = shape.phase + s * Math.PI * 2;
      const tube = R * shape.flat * (0.2 + 1.6 * Math.abs(j1));
      const a = j2 * Math.PI * 2;
      const r = R * 0.85 + Math.cos(a) * tube;
      lx = Math.cos(theta) * r;
      lz = Math.sin(theta) * r;
      ly = Math.sin(a) * tube;
      break;
    }
    case 'spiral': {
      // Deux bras, du centre vers le bord.
      const arm = rank % 2;
      const r = R * (0.12 + 0.88 * s) * (1 + j1 * 0.25);
      const theta = shape.phase + arm * Math.PI + s * SPIRAL_TWIST + j2 * 0.7;
      lx = Math.cos(theta) * r;
      lz = Math.sin(theta) * r;
      ly = j3 * R * shape.flat * 2;
      break;
    }
    default: {
      // Coquille et nuage : spirale de Fibonacci d'un pôle à l'autre ; le nuage remplit son volume.
      const y = n > 1 ? 1 - 2 * s : 0;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = rank * GOLDEN_ANGLE + shape.phase;
      const r =
        shape.kind === 'cloud' ? R * (0.3 + 0.7 * Math.cbrt(hash01(chunkId, 4))) : R * (1 + j1 * 0.14);
      const jitter = R * 0.035;
      lx = Math.cos(theta) * ring * r + j2 * jitter;
      ly = y * r * shape.flat;
      lz = Math.sin(theta) * ring * r + j3 * jitter;
    }
  }
  for (let k = 0; k < 3; k++) {
    out[offset + k] = center[k] + shape.u[k] * lx + shape.axis[k] * ly + shape.v[k] * lz;
  }
}

/**
 * Grains de la nébuleuse d'un document (décor, pas des passages), selon sa forme. Normales (repère de la
 * galaxie) : celle de la surface pour la coquille et l'anneau (le shader éclaire leur silhouette), nulle
 * pour le disque, la spirale et le nuage (leur densité dessine la forme). Mêmes grains à chaque visite
 * (graine dérivée de l'id).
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
  const { u, v, axis, flat, radius: R } = shape;
  const local = [0, 0, 0];
  const normal = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    normal[0] = normal[1] = normal[2] = 0;
    nebulaGrain(shape, R, flat, rng, local, normal);
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = center[k] + u[k] * local[0] + axis[k] * local[1] + v[k] * local[2];
      normals[i * 3 + k] = u[k] * normal[0] + axis[k] * normal[1] + v[k] * normal[2];
    }
    seeds[i] = rng();
  }
  return { positions, normals, seeds };
}

/**
 * Un grain de nébuleuse dans le repère de la constellation (x, hauteur sur l'axe, z), et sa normale.
 * @param {ConstellationShape} shape
 */
function nebulaGrain(shape, R, flat, rng, p, q) {
  switch (shape.kind) {
    case 'disc': {
      // Cœur plus dense (loi exponentielle), bord qui s'efface.
      const r = R * Math.min(1.2, -Math.log(Math.max(1e-6, rng())) * 0.42);
      const theta = rng() * Math.PI * 2;
      p[0] = Math.cos(theta) * r;
      p[2] = Math.sin(theta) * r;
      p[1] = gaussian(rng) * R * flat * (1 - 0.5 * Math.min(1, r / R));
      return;
    }
    case 'ring': {
      const theta = rng() * Math.PI * 2;
      const a = rng() * Math.PI * 2;
      const tube = R * flat * Math.abs(gaussian(rng) * 0.9);
      const cr = Math.cos(a);
      const sr = Math.sin(a);
      const r = R * 0.85 + cr * tube;
      p[0] = Math.cos(theta) * r;
      p[2] = Math.sin(theta) * r;
      p[1] = sr * tube;
      q[0] = Math.cos(theta) * cr;
      q[1] = sr;
      q[2] = Math.sin(theta) * cr;
      return;
    }
    case 'spiral': {
      if (rng() < 0.3) {
        // Halo diffus du disque.
        const r = R * Math.sqrt(rng()) * 1.05;
        const theta = rng() * Math.PI * 2;
        p[0] = Math.cos(theta) * r;
        p[2] = Math.sin(theta) * r;
        p[1] = gaussian(rng) * R * flat;
        return;
      }
      const s = rng() ** 0.75;
      const arm = rng() < 0.5 ? 0 : Math.PI;
      const r = R * (0.08 + 0.95 * s);
      const theta = shape.phase + arm + s * SPIRAL_TWIST + gaussian(rng) * (0.3 + 0.15 * s);
      p[0] = Math.cos(theta) * r;
      p[2] = Math.sin(theta) * r;
      p[1] = gaussian(rng) * R * flat;
      return;
    }
    case 'cloud': {
      // Nuage gaussien, aplati le long de l'axe, plafonné à 1,3 R.
      const sigma = R * 0.45;
      for (let tries = 0; tries < 4; tries++) {
        p[0] = gaussian(rng) * sigma;
        p[1] = gaussian(rng) * sigma * flat;
        p[2] = gaussian(rng) * sigma;
        if (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] < 1.69 * R * R) return;
      }
      return;
    }
    default: {
      // Coquille aplatie : la plupart des grains sur la coquille, avec une faible épaisseur ; le reste dans
      // son volume. Normale du sphéroïde x² + z² + (y / flat)² = R² : gradient (x, y / flat², z).
      const y = rng() * 2 - 1;
      const theta = rng() * Math.PI * 2;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const onShell = rng() < NEBULA_SHELL;
      const g = gaussian(rng);
      const r = onShell ? R * (1 + g * 0.035) : R * Math.cbrt(rng()) * 0.9;
      const lx = Math.cos(theta) * ring;
      const lz = Math.sin(theta) * ring;
      p[0] = lx * r;
      p[1] = y * flat * r;
      p[2] = lz * r;
      if (onShell) {
        const ny = y / flat;
        const l = Math.hypot(lx, ny, lz) || 1;
        q[0] = lx / l;
        q[1] = ny / l;
        q[2] = lz / l;
      }
    }
  }
}

/**
 * @typedef {{id: number, title: string, type: string}} GalaxyDocument
 * @typedef {{chunk_id: number, document_id: number, position: number}} GalaxyStar
 * @typedef {{kind: string, axis: number[], u: number[], v: number[], flat: number, phase: number,
 *   radius: number, density: number}} ConstellationShape genre (SHAPES), repère (axe, plan équatorial),
 *   aplatissement (ou épaisseur relative), phase, rayon, densité de poussière (multiplicateur)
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
    const center = documentCenter(rank, constellationRadius(stars.length));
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
  const center = documentCenter(rank, constellationRadius(list.length));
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
 * dessine un disque galactique à deux bras spiraux autour du prisme, dans le plan incliné des documents
 * (ORBIT), le reste remplit un grand volume aplati. Elle donne de la profondeur et une allure de galaxie,
 * sans couleur de type.
 * @param {number} count
 * @param {() => number} random générateur de rng.js
 * @param {{inner?: number, outer?: number, disc?: number}} [options] rayons du volume ; disc : part du disque
 * @returns {{positions: Float32Array, seeds: Float32Array}}
 */
export function dustField(count, random, { inner = 4, outer = 46, disc = 0.62 } = {}) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const inDisc = Math.round(count * disc);
  for (let i = 0; i < count; i++) {
    if (i < inDisc) {
      // Bras spiraux logarithmiques : angle = enroulement × ln(r) + bras, écart gaussien qui s'élargit.
      const r = 2.6 + 15 * random() ** 1.35;
      const arm = (Math.floor(random() * 2) % 2) * Math.PI;
      const spread = gaussian(random) * (0.16 + r * 0.012);
      const angle = 2.2 * Math.log(r) + arm + spread;
      const height = gaussian(random) * (0.08 + r * 0.02);
      tiltPoint(Math.cos(angle) * r, height, Math.sin(angle) * r, positions, i * 3);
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
