/**
 * Prisme de lumière en particules (THE_PLAN §3.1) : grains tirés sur la surface d'un prisme triangulaire aux
 * arêtes arrondies, plus un faisceau intérieur et quelques grains en suspension. Fonctions pures, sans
 * WebGL : testées par Vitest (tests/front/objects.test.js).
 *
 * La forme naît de la densité, pas d'un trait :
 * - arêtes : un tube de grains autour de chaque arête arrondie, d'épaisseur gaussienne (pas un cylindre
 *   parfait, qui se projette en ligne continue) ;
 * - faces : une partie des grains est tirée près d'une arête, à une distance qui suit une loi exponentielle :
 *   la densité décroît de l'arête vers le milieu de la face (gradient, pas de bord net) ; le reste est un voile
 *   uniforme et épars ;
 * - halo : quelques grains flottent juste hors de la surface, autour des arêtes : bord irrégulier qui respire ;
 * - le long de chaque arête, la densité varie selon un bruit semé (amas et creux) : rien n'est régulier.
 * Chaque grain porte `edge` (1 sur une arête, décroît vers l'intérieur des faces), que le shader utilise pour
 * éclairer davantage les arêtes que l'intérieur des faces.
 *
 * Forme : somme de Minkowski d'un prisme droit à section triangulaire équilatérale (cœur, rayon circonscrit
 * `radius`, hauteur `height`) et d'une sphère de rayon `round`. Chaque grain de la surface a une normale exacte
 * (point du cœur le plus proche vers le point), ce qui permet au shader d'éclairer selon l'angle de vue.
 *
 * Repère : axe du prisme vertical (y) ; le premier sommet de la section pointe vers -z, une face regarde +z.
 *
 * Panne (M9) : les points sont répartis en éclats par une partition de Voronoï (cellules convexes, comme de
 * vrais morceaux) ; chaque éclat a un centre, un axe et un angle de rotation, un déplacement.
 */

/** Forme du prisme (unités du monde). Hors tout : environ 1,9 de large et 2,6 de haut. */
export const PRISM_SHAPE = Object.freeze({ radius: 0.86, height: 2.48, round: 0.04 });

/** Rôle d'un point (attribut aRole du shader). Les grains du halo ont le rôle « arête ». */
export const ROLE = Object.freeze({ surface: 0, edge: 1, beam: 2, mote: 3 });

/** Parts des populations (le reste : faces et chapeaux). */
const SHARE = Object.freeze({ edge: 0.3, halo: 0.04, beam: 0.035, mote: 0.012 });
/** Part des grains de face tirés près d'une arête (gradient de densité) ; le reste : voile uniforme. */
const FACE_NEAR_EDGE = 0.62;
/** Décroissance de la densité depuis l'arête vers l'intérieur d'une face (unités du monde). */
export const EDGE_FALLOFF = 0.06;
/** Écart type du rayon du tube des arêtes, en part de `round`. */
const EDGE_SPREAD = 0.28;
/** Halo : distance moyenne hors de la surface, et distance maximale (unités du monde). */
const HALO_REACH = 0.017;
export const HALO_MAX = 0.1;
/** Bruit de densité le long des arêtes : nœuds par arête, poids minimal et amplitude. */
const NOISE_KNOTS = 9;
const NOISE_FLOOR = 0.2;
const NOISE_SPAN = 1.6;
/** Rayon du faisceau intérieur (écart type, unités du monde). */
const BEAM_SIGMA = 0.035;
/** Largeur de la bande « bord d'éclat » (unités du monde) : les points proches d'une coupe s'y éclairent. */
const CUT_BAND = 0.09;

/**
 * @typedef {{radius: number, height: number, round: number}} PrismShape
 * @typedef {{position: Float32Array, normal: Float32Array, role: Float32Array, seed: Float32Array,
 *   edge: Float32Array}} PrismPoints
 */

/**
 * Sommets de la section du cœur, dans le plan (x, z).
 * @param {number} radius
 * @returns {Array<[number, number]>}
 */
export function coreVertices(radius) {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const theta = Math.PI / 2 + (i * Math.PI * 2) / 3;
    out.push([Math.cos(theta) * radius, -Math.sin(theta) * radius]);
  }
  return out;
}

/**
 * Normale extérieure (unitaire, plan x, z) de chaque côté i (du sommet i au sommet i + 1).
 * @param {Array<[number, number]>} vertices
 */
function sideNormals(vertices) {
  return vertices.map((a, i) => {
    const b = vertices[(i + 1) % 3];
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const l = Math.hypot(mx, mz) || 1;
    return /** @type {[number, number]} */ ([mx / l, mz / l]);
  });
}

/**
 * Aires des régions de la surface arrondie.
 * @param {PrismShape} shape
 */
export function regionAreas({ radius, height, round }) {
  const side = radius * Math.sqrt(3);
  return {
    faces: 3 * side * height,
    edges: 2 * Math.PI * round * height,
    caps: 2 * (Math.sqrt(3) / 4) * side * side,
    capEdges: 6 * side * (Math.PI / 2) * round,
    corners: 4 * Math.PI * round * round,
  };
}

/**
 * Tire `count` grains du prisme de lumière.
 * @param {number} count
 * @param {() => number} rng générateur semé (world/rng.js)
 * @param {PrismShape} [shape]
 * @returns {PrismPoints}
 */
export function samplePrism(count, rng, shape = PRISM_SHAPE) {
  const n = Math.max(0, Math.floor(count));
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const role = new Float32Array(n);
  const seed = new Float32Array(n);
  const edge = new Float32Array(n);
  const g = geometryOf(shape, rng);

  const beams = Math.round(n * SHARE.beam);
  const motes = Math.round(n * SHARE.mote);
  const edges = Math.round(n * SHARE.edge);
  const halos = Math.round(n * SHARE.halo);
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    let r = ROLE.surface;
    let k = 0;
    q[0] = q[1] = q[2] = 0;
    if (i < beams) {
      r = ROLE.beam;
      sampleBeam(shape, rng, p);
    } else if (i < beams + motes) {
      r = ROLE.mote;
      sampleInside(g.vertices, shape, rng, p, 0.8);
    } else if (i < beams + motes + edges) {
      r = ROLE.edge;
      k = sampleEdgeTube(g, rng, p, q);
    } else if (i < beams + motes + edges + halos) {
      r = ROLE.edge;
      k = sampleHalo(g, rng, p, q);
    } else if (rng() < FACE_NEAR_EDGE) {
      k = sampleNearEdge(g, rng, p, q);
    } else {
      k = sampleVeil(g, rng, p, q);
    }
    position.set(p, i * 3);
    normal.set(q, i * 3);
    role[i] = r;
    edge[i] = k;
    seed[i] = rng();
  }
  return { position, normal, role, seed, edge };
}

/**
 * Éclats de la panne : partition de Voronoï des points en `count` cellules convexes.
 * @param {Float32Array} position points (x, y, z à la suite)
 * @param {number} count nombre d'éclats
 * @param {() => number} rng générateur semé : mêmes éclats à chaque visite
 * @param {{shape?: PrismShape, spread?: number}} [options] spread : écartement moyen (unités du monde)
 * @returns {{shard: Float32Array, cut: Float32Array, centers: Float32Array, spins: Float32Array,
 *   drifts: Float32Array}} shard : numéro d'éclat par point ; cut : 1 sur le bord d'une coupe, 0 loin ;
 *   centers (3 par éclat), spins (axe xyz et angle maximal w), drifts (3 par éclat)
 */
export function shardPartition(position, count, rng, { shape = PRISM_SHAPE, spread = 0.55 } = {}) {
  const k = Math.max(1, Math.floor(count));
  const vertices = coreVertices(shape.radius);
  const centers = new Float32Array(k * 3);
  const p = [0, 0, 0];
  // Centres répartis : meilleur de 12 candidats (le plus éloigné des centres déjà posés).
  for (let s = 0; s < k; s++) {
    let best = null;
    let bestD = -1;
    for (let c = 0; c < 12; c++) {
      sampleInside(vertices, shape, rng, p, 1);
      let d = Infinity;
      for (let j = 0; j < s; j++) {
        d = Math.min(
          d,
          (centers[j * 3] - p[0]) ** 2 +
            ((centers[j * 3 + 1] - p[1]) * 0.8) ** 2 +
            (centers[j * 3 + 2] - p[2]) ** 2,
        );
      }
      if (d > bestD) {
        bestD = d;
        best = [p[0], p[1], p[2]];
      }
    }
    centers.set(/** @type {number[]} */ (best), s * 3);
  }

  const spins = new Float32Array(k * 4);
  const drifts = new Float32Array(k * 3);
  for (let s = 0; s < k; s++) {
    const axis = randomUnit(rng);
    const angle = (0.7 + rng() * 1.6) * (rng() < 0.5 ? -1 : 1);
    spins.set([axis[0], axis[1], axis[2], angle], s * 4);
    // Écartement depuis l'axe du prisme, un peu de hasard et de hauteur.
    let dx = centers[s * 3];
    let dy = centers[s * 3 + 1] * 0.6;
    let dz = centers[s * 3 + 2];
    let l = Math.hypot(dx, dy, dz);
    if (l < 1e-3) [dx, dy, dz] = randomUnit(rng);
    l = Math.hypot(dx, dy, dz) || 1;
    const jitter = randomUnit(rng);
    dx = dx / l + jitter[0] * 0.35;
    dy = dy / l + jitter[1] * 0.35;
    dz = dz / l + jitter[2] * 0.35;
    const m = (spread * (0.7 + rng() * 0.7)) / (Math.hypot(dx, dy, dz) || 1);
    drifts.set([dx * m, dy * m, dz * m], s * 3);
  }

  const n = position.length / 3;
  const shard = new Float32Array(n);
  const cut = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = position[i * 3];
    const y = position[i * 3 + 1];
    const z = position[i * 3 + 2];
    let d1 = Infinity;
    let d2 = Infinity;
    let best = 0;
    for (let s = 0; s < k; s++) {
      const d = Math.hypot(x - centers[s * 3], y - centers[s * 3 + 1], z - centers[s * 3 + 2]);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        best = s;
      } else if (d < d2) {
        d2 = d;
      }
    }
    shard[i] = best;
    // Distance au plan bissecteur le plus proche ≈ (d2 - d1) / 2.
    cut[i] = k > 1 ? Math.max(0, 1 - (d2 - d1) / 2 / CUT_BAND) : 0;
  }
  return { shard, cut, centers, spins, drifts };
}

// --- Interne ---

/**
 * Géométrie de travail : sommets, normales des côtés, arêtes (9 : 3 verticales, 3 du chapeau haut, 3 du
 * chapeau bas) avec leur longueur et leur bruit de densité.
 * @param {PrismShape} shape
 * @param {() => number} rng
 */
function geometryOf(shape, rng) {
  const vertices = coreVertices(shape.radius);
  const normals = sideNormals(vertices);
  const side = shape.radius * Math.sqrt(3);
  const lengths = [];
  const noise = [];
  for (let e = 0; e < 9; e++) {
    lengths.push(e < 3 ? shape.height : side);
    const knots = new Float32Array(NOISE_KNOTS);
    for (let j = 0; j < NOISE_KNOTS; j++) knots[j] = rng();
    noise.push(knots);
  }
  const total = lengths.reduce((a, b) => a + b, 0);
  return { shape, vertices, normals, side, lengths, total, noise };
}

/** Poids de densité le long de l'arête e, à l'abscisse s (0 à 1) : bruit lissé, entre FLOOR et FLOOR + SPAN. */
function densityAt(g, e, s) {
  const knots = g.noise[e];
  const x = Math.min(0.999999, Math.max(0, s)) * (NOISE_KNOTS - 1);
  const j = Math.floor(x);
  const f = x - j;
  const u = f * f * (3 - 2 * f);
  return NOISE_FLOOR + NOISE_SPAN * (knots[j] + (knots[j + 1] - knots[j]) * u);
}

/**
 * Arête et abscisse tirées selon la longueur des arêtes et leur bruit de densité (rejet).
 * @returns {[number, number]} [arête, abscisse 0 à 1]
 */
function pickEdge(g, rng) {
  for (let tries = 0; tries < 32; tries++) {
    let pick = rng() * g.total;
    let e = 0;
    while (e < 8 && pick >= g.lengths[e]) pick -= g.lengths[e++];
    const s = rng();
    if (rng() * (NOISE_FLOOR + NOISE_SPAN) < densityAt(g, e, s)) return [e, s];
  }
  return [Math.floor(rng() * 9) % 9, rng()];
}

/**
 * Point de l'axe d'une arête (le cœur) et repère de son coin : normales extrêmes du coin.
 * @returns {{x: number, y: number, z: number, from: number[], to: number[], cap: number}}
 *   from, to : normales des deux surfaces voisines ; cap : 1 (chapeau haut), -1 (bas), 0 (arête verticale)
 */
function edgeFrame(g, e, s, out) {
  const { vertices, normals, shape } = g;
  if (e < 3) {
    const v = vertices[e];
    const prev = normals[(e + 2) % 3];
    const next = normals[e];
    out.x = v[0];
    out.y = (s - 0.5) * shape.height;
    out.z = v[1];
    out.from = [prev[0], 0, prev[1]];
    out.to = [next[0], 0, next[1]];
    out.cap = 0;
    return out;
  }
  const i = (e - 3) % 3;
  const up = e < 6 ? 1 : -1;
  const a = vertices[i];
  const b = vertices[(i + 1) % 3];
  out.x = a[0] + (b[0] - a[0]) * s;
  out.y = (up * shape.height) / 2;
  out.z = a[1] + (b[1] - a[1]) * s;
  out.from = [normals[i][0], 0, normals[i][1]];
  out.to = [0, up, 0];
  out.cap = up;
  return out;
}

const _frame = { x: 0, y: 0, z: 0, from: [0, 0, 0], to: [0, 0, 0], cap: 0 };

/** Normale unitaire du coin : interpolation sphérique de `from` à `to` (k de 0 à 1). */
function wedgeNormal(from, to, k, q) {
  const dot = Math.max(-1, Math.min(1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]));
  const omega = Math.acos(dot);
  const so = Math.sin(omega) || 1;
  const a = Math.sin((1 - k) * omega) / so;
  const b = Math.sin(k * omega) / so;
  q[0] = from[0] * a + to[0] * b;
  q[1] = from[1] * a + to[1] * b;
  q[2] = from[2] * a + to[2] * b;
  const l = Math.hypot(q[0], q[1], q[2]) || 1;
  q[0] /= l;
  q[1] /= l;
  q[2] /= l;
}

/** Grain du tube d'une arête : rayon gaussien autour de l'arrondi, normale du coin. Renvoie edge = 1. */
function sampleEdgeTube(g, rng, p, q) {
  const [e, s] = pickEdge(g, rng);
  const f = edgeFrame(g, e, s, _frame);
  wedgeNormal(f.from, f.to, rng(), q);
  const rho = g.shape.round * Math.abs(1 + gaussian(rng) * EDGE_SPREAD);
  p[0] = f.x + q[0] * rho;
  p[1] = f.y + q[1] * rho;
  p[2] = f.z + q[2] * rho;
  return 1;
}

/** Grain du halo : juste hors de la surface autour d'une arête (loi exponentielle, plafonnée). */
function sampleHalo(g, rng, p, q) {
  const [e, s] = pickEdge(g, rng);
  const f = edgeFrame(g, e, s, _frame);
  wedgeNormal(f.from, f.to, rng(), q);
  const out = Math.min(HALO_MAX - 0.015, -Math.log(Math.max(1e-6, rng())) * HALO_REACH);
  const rho = g.shape.round + out;
  // Léger écart le long de l'arête et de travers : des grains épars, pas une seconde coque.
  const jitter = randomUnit(rng);
  const wobble = 0.008;
  p[0] = f.x + q[0] * rho + jitter[0] * wobble;
  p[1] = f.y + q[1] * rho + jitter[1] * wobble;
  p[2] = f.z + q[2] * rho + jitter[2] * wobble;
  return Math.exp(-out / HALO_REACH) * 0.85;
}

/**
 * Grain d'une face tiré près d'une arête : distance à l'arête en loi exponentielle (gradient de densité),
 * longueur de décroissance modulée par le bruit de l'arête. Renvoie edge = exp(-d / EDGE_FALLOFF).
 */
function sampleNearEdge(g, rng, p, q) {
  const { shape, vertices, normals, side } = g;
  const h = shape.height;
  for (let tries = 0; tries < 16; tries++) {
    const [e, s] = pickEdge(g, rng);
    const lambda = EDGE_FALLOFF * (0.55 + 0.45 * densityAt(g, e, s));
    const d = -Math.log(Math.max(1e-6, rng())) * lambda;
    if (e < 3) {
      // Arête verticale au sommet e : face e (départ du côté) ou face e - 1 (arrivée du côté).
      const j = rng() < 0.5 ? e : (e + 2) % 3;
      const t = j === e ? d / side : 1 - d / side;
      if (t < 0 || t > 1) continue;
      sideFacePoint(vertices, normals, shape, j, t, (s - 0.5) * h, p, q);
      return Math.exp(-d / EDGE_FALLOFF);
    }
    const i = (e - 3) % 3;
    const up = e < 6 ? 1 : -1;
    if (rng() < 0.62) {
      // Face latérale i, sous (ou sur) le chapeau.
      const y = up * (h / 2 - d);
      if (Math.abs(y) > h / 2) continue;
      sideFacePoint(vertices, normals, shape, i, s, y, p, q);
      return Math.exp(-d / EDGE_FALLOFF);
    }
    // Chapeau : vers l'intérieur du triangle, perpendiculairement au côté i.
    const a = vertices[i];
    const b = vertices[(i + 1) % 3];
    const x = a[0] + (b[0] - a[0]) * s - normals[i][0] * d;
    const z = a[1] + (b[1] - a[1]) * s - normals[i][1] * d;
    if (insetDistance(vertices, normals, x, z) < 0) continue;
    p[0] = x;
    p[1] = up * (h / 2 + shape.round);
    p[2] = z;
    q[0] = 0;
    q[1] = up;
    q[2] = 0;
    return Math.exp(-d / EDGE_FALLOFF);
  }
  return sampleVeil(g, rng, p, q);
}

/** Grain du voile uniforme des faces et des chapeaux. Renvoie edge selon la distance à l'arête la plus proche. */
function sampleVeil(g, rng, p, q) {
  const { shape, vertices, normals, side } = g;
  const h = shape.height;
  const faces = 3 * side * h;
  const caps = 2 * (Math.sqrt(3) / 4) * side * side;
  if (rng() * (faces + caps) < faces) {
    const j = Math.floor(rng() * 3) % 3;
    const t = rng();
    const y = (rng() - 0.5) * h;
    sideFacePoint(vertices, normals, shape, j, t, y, p, q);
    const d = Math.min(t * side, (1 - t) * side, h / 2 - y, y + h / 2);
    return Math.exp(-d / EDGE_FALLOFF);
  }
  const up = rng() < 0.5 ? 1 : -1;
  const [x, z] = sampleTriangle(vertices, rng, 1);
  p[0] = x;
  p[1] = up * (h / 2 + shape.round);
  p[2] = z;
  q[0] = 0;
  q[1] = up;
  q[2] = 0;
  return Math.exp(-Math.max(0, insetDistance(vertices, normals, x, z)) / EDGE_FALLOFF);
}

/** Point de la face latérale j (du sommet j au sommet j + 1), à l'abscisse t et à la hauteur y. */
function sideFacePoint(vertices, normals, { round }, j, t, y, p, q) {
  const a = vertices[j];
  const b = vertices[(j + 1) % 3];
  const n = normals[j];
  p[0] = a[0] + (b[0] - a[0]) * t + n[0] * round;
  p[1] = y;
  p[2] = a[1] + (b[1] - a[1]) * t + n[1] * round;
  q[0] = n[0];
  q[1] = 0;
  q[2] = n[1];
}

/** Distance (plan x, z) du point au bord du triangle du cœur, positive à l'intérieur. */
function insetDistance(vertices, normals, x, z) {
  let d = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = vertices[i];
    d = Math.min(d, -((x - a[0]) * normals[i][0] + (z - a[1]) * normals[i][1]));
  }
  return d;
}

/** Tirage gaussien centré réduit (Box-Muller). */
function gaussian(rng) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-6, rng()))) * Math.cos(rng() * Math.PI * 2);
}

/** Point uniforme sur la sphère unité. */
function randomUnit(rng) {
  const z = rng() * 2 - 1;
  const theta = rng() * Math.PI * 2;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return [r * Math.cos(theta), z, r * Math.sin(theta)];
}

/** Point uniforme dans le triangle du cœur (plan x, z), réduit de `scale`. */
function sampleTriangle(vertices, rng, scale) {
  let u = rng();
  let v = rng();
  if (u + v > 1) {
    u = 1 - u;
    v = 1 - v;
  }
  const [a, b, c] = vertices;
  return [
    (a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0])) * scale,
    (a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])) * scale,
  ];
}

function sampleBeam({ height }, rng, p) {
  // Rayon gaussien (Box-Muller), hauteur uniforme sur 94 % du prisme.
  const r = Math.abs(gaussian(rng)) * BEAM_SIGMA;
  const a = rng() * Math.PI * 2;
  p[0] = Math.cos(a) * r;
  p[1] = (rng() - 0.5) * height * 0.94;
  p[2] = Math.sin(a) * r;
}

function sampleInside(vertices, { height }, rng, p, scale) {
  const [x, z] = sampleTriangle(vertices, rng, scale);
  p[0] = x;
  p[1] = (rng() - 0.5) * height * scale;
  p[2] = z;
}
