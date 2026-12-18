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
 * - Chaque document a sa forme, semée par son id (SHAPES) : une surface fermée qui reste lisible sous tous les
 *   angles (coquille, ellipsoïde à trois axes, tore épais, forme lobée, deux lobes), avec une orientation, un
 *   étirement et une densité de poussière propres. Sa taille suit √n (n : nombre réel de passages). Ses étoiles
 *   (une par passage) sont posées sur cette surface dans l'ordre du texte : d'un pôle à l'autre, ou en faisant
 *   le tour de l'anneau du tore. Petit écart semé par chunk_id. La position d'une étoile ne dépend que de son
 *   document, de son rang et du nombre de passages du document : l'échantillonnage au-delà du plafond ne
 *   déplace pas les étoiles gardées.
 * - Nébuleuse d'un document (nebulaPoints) : grains neutres, décoratifs, tirés uniformément en aire sur la
 *   surface de la forme avec leur normale (le shader allume la silhouette, comme une coquille vue en
 *   projection) ; ils ne sont pas des passages (couleur neutre, jamais celle du type : seules les étoiles
 *   colorées sont des données).
 * - Poussière (dustFilaments) : filaments doux qui relient chaque nébuleuse à sa voisine, au lieu d'un nuage
 *   épars. Orbe (orbPoints) : grande coquille de grains très fins qui englobe la galaxie et le prisme.
 * - Mêmes entrées, mêmes positions, à chaque visite : aucun tirage dépendant de l'heure ou de Math.random.
 */
import { hash01, hash32, mulberry32 } from './rng.js';

/**
 * Disque des documents autour du prisme (unités du monde) : rayon intérieur, pas radial (rayon = inner +
 * step × √(rang + 0,5)), écart radial semé, demi-épaisseur, étirement de l'ellipse : plus étroite en largeur
 * (stretchX), peu profonde devant (front, côté caméra : aucune nébuleuse géante au premier plan) et profonde
 * derrière (back) ; la profondeur ne prend pas de place à l'écran et laisse libre la zone de lecture.
 * Inclinaison vers la caméra (autour de x) et roulis (autour de z), en radians. Vide minimal entre deux
 * nébuleuses (gap), pas et nombre maximal de pas de la poussée vers l'extérieur (documentCenter).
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
  gap: 0.3,
  push: 0.1,
  pushes: 60,
});
/** Au-delà, échantillonnage régulier (THE_PLAN §4.8 : 20 000 étoiles en un appel de dessin). */
export const MAX_STARS = 20000;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Rayon d'une constellation : BASE + PER_SQRT × √n, plafonné à MAX (unités du monde). */
export const CONSTELLATION_RADIUS = Object.freeze({ base: 0.16, perSqrt: 0.062, max: 1.25 });
/**
 * Formes des constellations (attribut `kind` de ConstellationShape) : des surfaces fermées, lisibles sous tous
 * les angles (aucune ne s'écrase en ligne vue par la tranche) : coquille presque ronde, ellipsoïde à trois axes,
 * tore épais, forme lobée (coquille déformée par trois ondes lentes), deux lobes soudés.
 */
export const SHAPES = Object.freeze(['shell', 'ellipsoid', 'torus', 'blob', 'twin']);
/** Poids des formes : coquilles et ellipsoïdes dominent, tores et doubles lobes restent plus rares. */
const SHAPE_WEIGHTS = Object.freeze([0.24, 0.26, 0.16, 0.2, 0.14]);
/** Canal de hachage du choix de la forme (arbitraire, fixe : même forme à chaque visite). */
const SHAPE_CHANNEL = 364;
/** Graine des nébuleuses (combinée à l'id du document). */
const NEBULA_SEED = 0x4e62;
/** Part des grains de nébuleuse posés sur la surface (le reste : voile très léger à l'intérieur). */
const NEBULA_SURFACE = 0.9;
/** Épaisseur de la surface (écart type, fraction du rayon) : un bord net, jamais tranché. */
const NEBULA_THICKNESS = 0.022;
/** Deux lobes : décalage des centres et rayon de chaque lobe (fractions du rayon). */
const TWIN = Object.freeze({ offset: 0.36, radius: 0.64 });
/**
 * Poussière : filaments qui relient chaque nébuleuse à sa voisine (longueur maximale, distance minimale au
 * prisme, courbure, épaisseur aux bouts et au milieu, en unités du monde).
 */
export const FILAMENT = Object.freeze({ maxLength: 5.2, clearance: 2.3, bend: 0.22, thin: 0.05, wide: 0.13 });
const FILAMENT_SEED = 0xf11a;
/** Orbe qui englobe la scène : marge au-delà du disque des documents, épaisseur relative de la coquille. */
export const ORB = Object.freeze({ margin: 0.9, thickness: 0.006 });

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
 * constellation est éloignée d'autant (`radius`) : elle ne mord jamais sur le prisme. Sans `placed`, le centre
 * ne dépend que du rang et de la taille du document. Avec `placed` (constellations des rangs précédents), il
 * est repoussé vers l'extérieur du disque, par petits pas, jusqu'à laisser un vide (ORBIT.gap) entre les deux
 * nébuleuses : jamais deux formes l'une dans l'autre. Les rangs suivants n'entrent pas en compte : un nouveau
 * document ne déplace aucun des autres.
 * @param {number} rank
 * @param {number} [radius] rayon de la constellation (constellationRadius)
 * @param {Array<{center: number[], radius: number}>} [placed] constellations des rangs précédents
 * @returns {[number, number, number]}
 */
export function documentCenter(rank, radius = 0, placed = []) {
  const { inner, step, jitter, thickness, stretchX, front, back, gap, push, pushes } = ORBIT;
  const theta = rank * GOLDEN_ANGLE + (hash01(rank, 21) - 0.5) * 0.7;
  const r =
    inner +
    step * Math.sqrt(rank + 0.5) +
    (hash01(rank, 22) - 0.5) * jitter +
    Math.max(0, radius - 0.5) * 0.9;
  // Hauteur hors du plan : loi triangulaire (deux tirages), plus de documents près du plan.
  const h = (hash01(rank, 23) + hash01(rank, 24) - 1) * thickness;
  /** Point du disque (rayon, angle, hauteur) vers le monde, avec l'étirement de l'ellipse. */
  const at = (rr, th, hh) => {
    const depth = Math.sin(th);
    return tiltPoint(Math.cos(th) * rr * stretchX, hh, depth * rr * (depth > 0 ? front : back));
  };
  let out = at(r, theta, h);
  // Écart le plus petit possible : à chaque pas, glissement le long de l'orbite, puis en hauteur (dans
  // l'épaisseur du disque), puis vers l'extérieur ; jamais vers le prisme.
  for (let k = 1; k <= pushes && crowded(out, radius, placed, gap); k++) {
    const m = k * push;
    for (const [dr, dt, dh] of PUSH_MOVES) {
      const hh = h + dh * m;
      if (Math.abs(hh) > thickness) continue;
      const candidate = at(r + dr * m, theta + (dt * m) / r, hh);
      out = candidate;
      if (!crowded(candidate, radius, placed, gap)) break;
    }
  }
  return /** @type {[number, number, number]} */ (out);
}

/** Directions de la poussée (rayon, angle, hauteur), dans l'ordre d'essai. */
const PUSH_MOVES = Object.freeze([
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0.6, 0.8, 0],
  [0.6, -0.8, 0],
  [1, 0, 0],
]);

/**
 * Vrai si une constellation de centre `c` et de rayon `radius` laisse moins de `gap` avec l'une des autres.
 * L'écart en profondeur (z, l'axe des vues principales) compte moins : deux nébuleuses l'une derrière l'autre
 * se chevaucheraient à l'écran, elles sont donc écartées sur les côtés ou en hauteur.
 * @param {number[]} c
 * @param {number} radius
 * @param {Array<{center: number[], radius: number}>} placed
 * @param {number} gap
 */
function crowded(c, radius, placed, gap) {
  return placed.some(
    (o) =>
      Math.hypot(c[0] - o.center[0], c[1] - o.center[1], (c[2] - o.center[2]) * DEPTH_WEIGHT) <
      radius + o.radius + gap,
  );
}

/** Poids de l'écart en profondeur dans le test de place (crowded). */
const DEPTH_WEIGHT = 0.5;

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
 * étirement selon ce repère, paramètres propres au genre (tube du tore, ondes de la forme lobée), phase, rayon
 * et densité de poussière. Tout est semé par l'id : chaque document a son allure, la même à chaque visite.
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
  const h2 = hash01(documentId, 11);
  // Étirement (u, axe, v) : jamais sous 0,5, pour qu'aucune forme ne devienne une ligne vue par la tranche.
  const scale = {
    shell: [1, 0.84 + 0.16 * h, 1],
    ellipsoid: [1, 0.5 + 0.18 * h, 0.7 + 0.2 * h2],
    torus: [1, 1, 1],
    blob: [1, 0.78 + 0.16 * h, 0.9 + 0.1 * h2],
    twin: [1, 0.88 + 0.12 * h, 0.92 + 0.08 * h2],
  }[kind];
  return {
    kind,
    axis,
    u,
    v,
    scale,
    tube: kind === 'torus' ? 0.3 + 0.08 * h : 0,
    lobes: kind === 'blob' ? blobLobes(documentId) : [],
    phase: hash01(documentId, 9) * Math.PI * 2,
    radius: constellationRadius(n),
    density: 0.8 + 0.45 * hash01(documentId, 13),
  };
}

/**
 * Trois ondes lentes qui déforment la coquille d'une forme lobée : direction, fréquence, phase, amplitude.
 * @param {number} documentId
 * @returns {number[][]}
 */
function blobLobes(documentId) {
  return [
    [1.7, 0.13],
    [2.9, 0.09],
    [4.3, 0.05],
  ].map(([freq, amp], k) => {
    const z = hash01(documentId, 30 + k) * 2 - 1;
    const phi = hash01(documentId, 40 + k) * Math.PI * 2;
    const ring = Math.sqrt(Math.max(0, 1 - z * z));
    return [ring * Math.cos(phi), z, ring * Math.sin(phi), freq, hash01(documentId, 50 + k) * 6.283, amp];
  });
}

/**
 * Point de la surface d'une forme étoilée (coquille, ellipsoïde, forme lobée, deux lobes) dans la direction
 * unitaire `d` (repère de la constellation, unité : le rayon), avec sa normale unitaire. Renvoie l'aire de
 * surface par unité d'angle solide dans cette direction (au facteur constant près) : le poids qui rend le
 * tirage des grains uniforme en aire (sinon les pôles d'un ellipsoïde aplati seraient quatre fois plus denses).
 * @param {ConstellationShape} shape
 * @param {number[]} d
 * @param {number[]} p sortie : point
 * @param {number[]} q sortie : normale
 * @returns {number}
 */
function starSurface(shape, d, p, q) {
  let r = 1;
  let nx = d[0];
  let ny = d[1];
  let nz = d[2];
  if (shape.kind === 'blob') {
    // r(d) = (1 + Σ a sin(f d·w + φ)) / (1 + Σ a) ; normale : d − ∇r tangentiel / r.
    let gx = 0;
    let gy = 0;
    let gz = 0;
    let sum = 1;
    let norm = 1;
    for (const [wx, wy, wz, f, ph, a] of shape.lobes) {
      const s = d[0] * wx + d[1] * wy + d[2] * wz;
      sum += a * Math.sin(f * s + ph);
      norm += a;
      const c = a * f * Math.cos(f * s + ph);
      gx += c * wx;
      gy += c * wy;
      gz += c * wz;
    }
    r = sum / norm;
    const gd = gx * d[0] + gy * d[1] + gz * d[2];
    nx = d[0] - (gx - gd * d[0]) / norm / r;
    ny = d[1] - (gy - gd * d[1]) / norm / r;
    nz = d[2] - (gz - gd * d[2]) / norm / r;
  } else if (shape.kind === 'twin') {
    // Union de deux sphères centrées en ±offset sur u : la sortie la plus lointaine du rayon issu du centre.
    const { offset: c, radius: rho } = TWIN;
    const b = d[0] * c;
    r = Math.abs(b) + Math.sqrt(Math.max(0, b * b - c * c + rho * rho));
    nx = (r * d[0] - Math.sign(b || 1) * c) / rho;
    ny = (r * d[1]) / rho;
    nz = (r * d[2]) / rho;
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l;
  ny /= l;
  nz /= l;
  const cos = Math.max(0.05, nx * d[0] + ny * d[1] + nz * d[2]);
  const [sx, sy, sz] = shape.scale;
  p[0] = r * d[0] * sx;
  p[1] = r * d[1] * sy;
  p[2] = r * d[2] * sz;
  // Étirement S : la normale devient S⁻¹n (normalisée), l'aire est multipliée par |S⁻¹n| (× det S, constant).
  const mx = nx / sx;
  const my = ny / sy;
  const mz = nz / sz;
  const m = Math.hypot(mx, my, mz) || 1;
  q[0] = mx / m;
  q[1] = my / m;
  q[2] = mz / m;
  return ((r * r) / cos) * m;
}

/**
 * Point du tore épais (rayon extérieur 1) aux angles theta (autour de l'anneau) et phi (autour du tube), et sa
 * normale. Renvoie le poids d'aire (rapport à l'équateur extérieur).
 * @param {ConstellationShape} shape
 * @param {number} theta
 * @param {number} phi
 * @param {number[]} p
 * @param {number[]} q
 */
function torusSurface(shape, theta, phi, p, q) {
  const tube = shape.tube;
  const major = 1 - tube;
  const ring = major + tube * Math.cos(phi);
  p[0] = Math.cos(theta) * ring;
  p[1] = Math.sin(phi) * tube;
  p[2] = Math.sin(theta) * ring;
  q[0] = Math.cos(theta) * Math.cos(phi);
  q[1] = Math.sin(phi);
  q[2] = Math.sin(theta) * Math.cos(phi);
  return ring / (major + tube);
}

/**
 * Position d'une étoile sur la surface de sa constellation, dans l'ordre du texte : d'un pôle à l'autre
 * (spirale de Fibonacci) pour les formes étoilées, en faisant le tour de l'anneau pour le tore.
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
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  if (shape.kind === 'torus') {
    // Le tour de l'anneau dans l'ordre du texte ; autour du tube, l'angle d'or répartit les étoiles sur toute
    // la surface (une hélice régulière dessinerait une ligne).
    const theta = shape.phase + s * Math.PI * 2 + j1 * 0.04;
    const phi = shape.phase * 1.7 + rank * GOLDEN_ANGLE + j2 * 0.3;
    torusSurface(shape, theta, phi, p, q);
  } else {
    const y = n > 1 ? 1 - 2 * s : 0;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = rank * GOLDEN_ANGLE + shape.phase + j2 * 0.08;
    starSurface(shape, [Math.cos(theta) * ring, y, Math.sin(theta) * ring], p, q);
  }
  // Légèrement hors de la surface (quelques pour cent du rayon), comme les grains de la nébuleuse.
  const lift = j1 * 0.05;
  const lx = (p[0] + q[0] * lift) * R;
  const ly = (p[1] + q[1] * lift) * R;
  const lz = (p[2] + q[2] * lift) * R;
  for (let k = 0; k < 3; k++) {
    out[offset + k] = center[k] + shape.u[k] * lx + shape.axis[k] * ly + shape.v[k] * lz;
  }
}

/**
 * Grains de la nébuleuse d'un document (décor, pas des passages) : tirés uniformément en aire sur la surface de
 * sa forme, avec une faible épaisseur, et une petite part en voile très léger à l'intérieur. Normales (repère
 * de la galaxie) : celle de la surface (le shader éclaire la silhouette), nulle pour le voile intérieur. Mêmes
 * grains à chaque visite (graine dérivée de l'id).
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
  const { u, v, axis, radius: R } = shape;
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  const d = [0, 0, 0];
  // Poids d'aire maximal (formes étoilées), estimé sur une sphère de directions régulière.
  let wmax = 1;
  if (shape.kind !== 'torus') {
    for (let k = 0; k < 256; k++) {
      const y = 1 - (2 * (k + 0.5)) / 256;
      const ring = Math.sqrt(1 - y * y);
      d[0] = Math.cos(k * GOLDEN_ANGLE) * ring;
      d[1] = y;
      d[2] = Math.sin(k * GOLDEN_ANGLE) * ring;
      wmax = Math.max(wmax, starSurface(shape, d, p, q));
    }
    wmax *= 1.15;
  }
  for (let i = 0; i < n; i++) {
    // Tirage uniforme en aire (rejet), quelques essais au plus.
    for (let tries = 0; tries < 12; tries++) {
      let w;
      if (shape.kind === 'torus') {
        w = torusSurface(shape, rng() * Math.PI * 2, rng() * Math.PI * 2, p, q);
        if (rng() < w) break;
      } else {
        const y = rng() * 2 - 1;
        const theta = rng() * Math.PI * 2;
        const ring = Math.sqrt(1 - y * y);
        d[0] = Math.cos(theta) * ring;
        d[1] = y;
        d[2] = Math.sin(theta) * ring;
        w = starSurface(shape, d, p, q);
        if (rng() * wmax < w) break;
      }
    }
    const onSurface = shape.kind === 'torus' || rng() < NEBULA_SURFACE;
    let lx;
    let ly;
    let lz;
    if (onSurface) {
      const lift = gaussian(rng) * NEBULA_THICKNESS;
      lx = (p[0] + q[0] * lift) * R;
      ly = (p[1] + q[1] * lift) * R;
      lz = (p[2] + q[2] * lift) * R;
    } else {
      // Voile intérieur : vers le centre, sans normale (lumière faible et égale).
      const f = 0.2 + 0.7 * Math.cbrt(rng());
      lx = p[0] * R * f;
      ly = p[1] * R * f;
      lz = p[2] * R * f;
      q[0] = q[1] = q[2] = 0;
    }
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = center[k] + u[k] * lx + axis[k] * ly + v[k] * lz;
      normals[i * 3 + k] = u[k] * q[0] + axis[k] * q[1] + v[k] * q[2];
    }
    seeds[i] = rng();
  }
  return { positions, normals, seeds };
}

/**
 * @typedef {{id: number, title: string, type: string}} GalaxyDocument
 * @typedef {{chunk_id: number, document_id: number, position: number}} GalaxyStar
 * @typedef {{kind: string, axis: number[], u: number[], v: number[], scale: number[], tube: number,
 *   lobes: number[][], phase: number, radius: number, density: number}} ConstellationShape genre (SHAPES),
 *   repère (axe, plan équatorial), étirement selon (u, axe, v), tube du tore, ondes de la forme lobée, phase,
 *   rayon, densité de poussière (multiplicateur)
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

  /** @type {Array<{center: number[], radius: number}>} */
  const placed = [];
  const docs = documents.map((doc, rank) => {
    const stars = byDocument.get(doc.id);
    stars.sort((a, b) => a.position - b.position || a.chunk_id - b.chunk_id);
    const radius = constellationRadius(stars.length);
    const center = documentCenter(rank, radius, placed);
    placed.push({ center, radius });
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
 * @param {Array<{center: number[], shape: {radius: number}}>} [previous] documents de la disposition courante,
 *   dans l'ordre des rangs : ceux des rangs précédents écartent la nouvelle constellation (documentCenter)
 * @returns {{center: [number, number, number], typeCode: number, positions: Float32Array,
 *   seeds: Float32Array, chunkIds: number[], shape: ConstellationShape}} positions dans l'ordre de
 *   `chunkIds` (ordre de position)
 */
export function layoutDocument(doc, rank, stars, previous = []) {
  const list = stars
    .filter((s) => Number.isFinite(s?.chunk_id))
    .sort((a, b) => a.position - b.position || a.chunk_id - b.chunk_id);
  const placed = previous.slice(0, rank).map((d) => ({ center: d.center, radius: d.shape.radius }));
  const center = documentCenter(rank, constellationRadius(list.length), placed);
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
 * Liens de poussière entre nébuleuses : chaque document, à partir du deuxième, est relié au plus proche des
 * documents qui le précèdent (rang plus petit), si le lien n'est pas trop long et ne frôle pas le prisme. Un
 * document ajouté (le dernier rang) ajoute au plus son propre lien, sans changer les autres.
 * @param {Array<{center: number[], shape: {radius: number}}>} documents dans l'ordre des rangs
 * @returns {Array<[number, number]>} paires d'indices dans `documents`
 */
export function filamentLinks(documents) {
  const links = [];
  for (let b = 1; b < documents.length; b++) {
    const B = documents[b].center;
    let best = -1;
    let bestD = Infinity;
    for (let a = 0; a < b; a++) {
      const A = documents[a].center;
      const d = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
      if (d < bestD && segmentClearance(A, B) > FILAMENT.clearance) {
        best = a;
        bestD = d;
      }
    }
    const gap = bestD - documents[b].shape.radius - (best >= 0 ? documents[best].shape.radius : 0);
    if (best >= 0 && gap < FILAMENT.maxLength && gap > 0.2) links.push([best, b]);
  }
  return links;
}

/**
 * Poussière qui relie les nébuleuses : un filament doux par lien (filamentLinks), courbé dans le plan des
 * documents, mince près des nébuleuses et plus large et plus ténu au milieu (comme un pont de matière entre
 * deux galaxies). Grains neutres, décoratifs (pas des passages). Chaque filament a sa propre graine (ids des
 * deux documents) : ajouter un document ne redessine pas les autres filaments, sauf au-delà du plafond.
 * @param {Array<{id: number, center: number[], shape: {radius: number}}>} documents dans l'ordre des rangs
 * @param {{perUnit?: number, cap?: number}} [options] grains par unité de longueur, plafond total
 * @returns {{positions: Float32Array, seeds: Float32Array}}
 */
export function dustFilaments(documents, { perUnit = 190, cap = Infinity } = {}) {
  const links = filamentLinks(documents);
  const paths = links.map(([a, b]) => filamentPath(documents[a], documents[b]));
  const wanted = paths.map((path) => path.length * perUnit);
  const sum = wanted.reduce((s, w) => s + w, 0);
  const ratio = sum > cap ? cap / sum : 1;
  const counts = wanted.map((w) => Math.round(w * ratio));
  const total = counts.reduce((s, c) => s + c, 0);
  const positions = new Float32Array(total * 3);
  const seeds = new Float32Array(total);
  let w = 0;
  paths.forEach((path, k) => {
    const [a, b] = links[k];
    const rng = mulberry32(hash32(documents[a].id * 7919 + documents[b].id) ^ FILAMENT_SEED);
    const { start, control, end } = path;
    for (let i = 0; i < counts[k]; i++, w++) {
      // Plus de grains près des nébuleuses, moins au milieu (rejet).
      let t = rng();
      for (let tries = 0; tries < 6 && rng() > 1 - 0.6 * Math.sin(Math.PI * t); tries++) t = rng();
      const s = 1 - t;
      const sigma = FILAMENT.thin + (FILAMENT.wide - FILAMENT.thin) * Math.sin(Math.PI * t);
      for (let c = 0; c < 3; c++) {
        const bez = s * s * start[c] + 2 * s * t * control[c] + t * t * end[c];
        positions[w * 3 + c] = bez + gaussian(rng) * sigma;
      }
      seeds[w] = rng();
    }
  });
  return { positions, seeds };
}

/**
 * Courbe d'un filament entre deux nébuleuses : départ et arrivée un peu sous leur surface (les grains se
 * fondent dans la nébuleuse), point de contrôle écarté sur le côté, dans le plan des documents.
 * @param {{id: number, center: number[], shape: {radius: number}}} A
 * @param {{id: number, center: number[], shape: {radius: number}}} B
 */
function filamentPath(A, B) {
  const dir = normalize([B.center[0] - A.center[0], B.center[1] - A.center[1], B.center[2] - A.center[2]]);
  const start = A.center.map((c, k) => c + dir[k] * A.shape.radius * 0.8);
  const end = B.center.map((c, k) => c - dir[k] * B.shape.radius * 0.8);
  const length = Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]);
  const side = normalize(cross(dir, ORBIT_NORMAL));
  const sign = hash01(A.id * 31 + B.id, 5) < 0.5 ? -1 : 1;
  const lift = (hash01(A.id * 31 + B.id, 6) - 0.5) * 0.12;
  const control = start.map(
    (c, k) => (c + end[k]) / 2 + side[k] * length * FILAMENT.bend * sign + ORBIT_NORMAL[k] * length * lift,
  );
  return { start, control, end, length };
}

/**
 * Plus courte distance entre le segment [A, B] et l'axe du prisme (droite verticale passant par l'origine,
 * dans le repère de la galaxie) : un filament ne traverse jamais le prisme.
 * @param {number[]} A
 * @param {number[]} B
 */
function segmentClearance(A, B) {
  let best = Infinity;
  for (let k = 0; k <= 16; k++) {
    const t = k / 16;
    const x = A[0] + (B[0] - A[0]) * t;
    const z = A[2] + (B[2] - A[2]) * t;
    best = Math.min(best, Math.hypot(x, z));
  }
  return best;
}

/**
 * Rayon de l'orbe qui englobe la scène : celui du disque des documents (rayon du dernier rang) plus une marge.
 * @param {number} documentCount
 */
export function orbRadius(documentCount) {
  return ORB.margin + ORBIT.inner + ORBIT.step * Math.sqrt(Math.max(0, documentCount));
}

/**
 * Orbe de particules très fines autour de la galaxie et du prisme (décor, jamais compté) : une coquille
 * sphérique tirée uniformément, d'épaisseur très faible ; la normale (direction radiale) permet au shader de
 * n'allumer que sa silhouette. Mêmes grains à chaque visite (graine fixe).
 * @param {number} count
 * @param {number} radius
 * @param {() => number} random générateur de rng.js
 * @returns {{positions: Float32Array, normals: Float32Array, seeds: Float32Array}}
 */
export function orbPoints(count, radius, random) {
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1;
    const theta = random() * Math.PI * 2;
    const ring = Math.sqrt(1 - y * y);
    const r = radius * (1 + gaussian(random) * ORB.thickness);
    normals[i * 3] = Math.cos(theta) * ring;
    normals[i * 3 + 1] = y;
    normals[i * 3 + 2] = Math.sin(theta) * ring;
    for (let k = 0; k < 3; k++) positions[i * 3 + k] = normals[i * 3 + k] * r;
    seeds[i] = random();
  }
  return { positions, normals, seeds };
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
