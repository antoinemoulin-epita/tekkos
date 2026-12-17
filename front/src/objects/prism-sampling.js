/**
 * Prisme de lumière en particules (THE_PLAN §3.1) : points tirés sur la surface d'un prisme triangulaire
 * aux arêtes arrondies, plus un faisceau intérieur et quelques grains en suspension. Fonctions pures, sans
 * WebGL : testées par Vitest (tests/front/objects.test.js).
 *
 * Forme : somme de Minkowski d'un prisme droit à section triangulaire équilatérale (cœur, rayon circonscrit
 * `radius`, hauteur `height`) et d'une sphère de rayon `round`. Toutes les arêtes sont donc arrondies du même
 * rayon, et chaque point a une normale exacte (point du cœur le plus proche vers le point), ce qui permet au
 * shader d'éclairer les points selon l'angle de vue (silhouette brillante, faces presque transparentes).
 *
 * Régions, tirées au prorata de leur aire : 3 faces, 3 arêtes verticales (cylindres de 120°), 2 chapeaux,
 * 6 arêtes des chapeaux (quarts de cylindre), 6 coins (portions de sphère). Tous les points des régions
 * arrondies ont le rôle « arête », et une part supplémentaire y est tirée : les faces planes restent un voile
 * très léger, les arêtes ressortent comme des traits de lumière ; là où l'arrondi est vu de profil, il dessine
 * la silhouette.
 *
 * Repère : axe du prisme vertical (y) ; le premier sommet de la section pointe vers -z, une face regarde +z.
 *
 * Panne (M9) : les points sont répartis en éclats par une partition de Voronoï (cellules convexes, comme de
 * vrais morceaux de verre) ; chaque éclat a un centre, un axe et un angle de rotation, un déplacement.
 */

/** Forme du prisme (unités du monde). Hors tout : environ 1,9 de large et 2,6 de haut. */
export const PRISM_SHAPE = Object.freeze({ radius: 0.86, height: 2.48, round: 0.07 });

/** Rôle d'un point (attribut aRole du shader). */
export const ROLE = Object.freeze({ surface: 0, edge: 1, beam: 2, mote: 3 });

/** Parts des rôles (le reste : surface). */
const SHARE = Object.freeze({ edge: 0.34, beam: 0.06, mote: 0.02 });
/** Rayon du faisceau intérieur (écart type, unités du monde). */
const BEAM_SIGMA = 0.035;
/** Largeur de la bande « bord d'éclat » (unités du monde) : les points proches d'une coupe s'y éclairent. */
const CUT_BAND = 0.09;

/**
 * @typedef {{radius: number, height: number, round: number}} PrismShape
 * @typedef {{position: Float32Array, normal: Float32Array, role: Float32Array, seed: Float32Array}} PrismPoints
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
 * Tire `count` points du prisme de lumière.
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
  const vertices = coreVertices(shape.radius);
  const normals = sideNormals(vertices);
  const areas = regionAreas(shape);
  const rounded = areas.edges + areas.capEdges + areas.corners;
  const total = areas.faces + areas.caps + rounded;

  const beams = Math.round(n * SHARE.beam);
  const motes = Math.round(n * SHARE.mote);
  const edges = Math.round(n * SHARE.edge);
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    let r;
    if (i < beams) {
      r = ROLE.beam;
      sampleBeam(shape, rng, p);
      q[0] = q[1] = q[2] = 0;
    } else if (i < beams + motes) {
      r = ROLE.mote;
      sampleInside(vertices, shape, rng, p, 0.82);
      q[0] = q[1] = q[2] = 0;
    } else if (i < beams + motes + edges) {
      r = ROLE.edge;
      sampleRounded(vertices, normals, shape, areas, rng() * rounded, rng, p, q);
    } else {
      r = ROLE.surface;
      const pick = rng() * total;
      if (pick < areas.faces) sampleFace(vertices, normals, shape, rng, p, q);
      else if (pick < areas.faces + areas.caps) sampleCap(vertices, shape, rng, p, q);
      else {
        r = ROLE.edge;
        sampleRounded(vertices, normals, shape, areas, rng() * rounded, rng, p, q);
      }
    }
    position.set(p, i * 3);
    normal.set(q, i * 3);
    role[i] = r;
    seed[i] = rng();
  }
  return { position, normal, role, seed };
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

function sampleFace(vertices, normals, { height, round }, rng, p, q) {
  const i = Math.floor(rng() * 3) % 3;
  const a = vertices[i];
  const b = vertices[(i + 1) % 3];
  const t = rng();
  const n = normals[i];
  p[0] = a[0] + (b[0] - a[0]) * t + n[0] * round;
  p[1] = (rng() - 0.5) * height;
  p[2] = a[1] + (b[1] - a[1]) * t + n[1] * round;
  q[0] = n[0];
  q[1] = 0;
  q[2] = n[1];
}

function sampleCap(vertices, { height, round }, rng, p, q) {
  const up = rng() < 0.5 ? 1 : -1;
  const [x, z] = sampleTriangle(vertices, rng, 1);
  p[0] = x;
  p[1] = up * (height / 2 + round);
  p[2] = z;
  q[0] = 0;
  q[1] = up;
  q[2] = 0;
}

/**
 * Point des régions arrondies (arêtes verticales, arêtes des chapeaux, coins), au prorata de leur aire.
 * @param {number} pick tirage dans [0, aire arrondie totale)
 */
function sampleRounded(vertices, normals, shape, areas, pick, rng, p, q) {
  const { height, round } = shape;
  if (pick < areas.edges) {
    // Arête verticale : arc de 120° entre les normales des deux faces voisines.
    const i = Math.floor(rng() * 3) % 3;
    const phi = wedgeAngle(normals, i, rng());
    const v = vertices[i];
    const nx = Math.cos(phi);
    const nz = Math.sin(phi);
    p[0] = v[0] + nx * round;
    p[1] = (rng() - 0.5) * height;
    p[2] = v[1] + nz * round;
    q[0] = nx;
    q[1] = 0;
    q[2] = nz;
    return;
  }
  const up = rng() < 0.5 ? 1 : -1;
  if (pick < areas.edges + areas.capEdges) {
    // Arête d'un chapeau : quart de cylindre le long d'un côté.
    const i = Math.floor(rng() * 3) % 3;
    const a = vertices[i];
    const b = vertices[(i + 1) % 3];
    const n = normals[i];
    const t = rng();
    const alpha = rng() * (Math.PI / 2);
    const c = Math.cos(alpha);
    const s = Math.sin(alpha);
    q[0] = n[0] * c;
    q[1] = up * s;
    q[2] = n[1] * c;
    p[0] = a[0] + (b[0] - a[0]) * t + q[0] * round;
    p[1] = up * (height / 2) + q[1] * round;
    p[2] = a[1] + (b[1] - a[1]) * t + q[2] * round;
    return;
  }
  // Coin : portion de sphère (azimut dans le coin de 120°, élévation de 0 à 90°, aire en cos β).
  const i = Math.floor(rng() * 3) % 3;
  const phi = wedgeAngle(normals, i, rng());
  const beta = Math.asin(rng());
  const cb = Math.cos(beta);
  const v = vertices[i];
  q[0] = Math.cos(phi) * cb;
  q[1] = up * Math.sin(beta);
  q[2] = Math.sin(phi) * cb;
  p[0] = v[0] + q[0] * round;
  p[1] = up * (height / 2) + q[1] * round;
  p[2] = v[1] + q[2] * round;
}

/**
 * Azimut dans le coin du sommet i : de la normale du côté i - 1 à celle du côté i (120°).
 * @param {Array<[number, number]>} normals
 * @param {number} i
 * @param {number} k 0 à 1
 */
function wedgeAngle(normals, i, k) {
  const from = Math.atan2(normals[(i + 2) % 3][1], normals[(i + 2) % 3][0]);
  let to = Math.atan2(normals[i][1], normals[i][0]);
  while (to - from > Math.PI) to -= Math.PI * 2;
  while (to - from < -Math.PI) to += Math.PI * 2;
  return from + (to - from) * k;
}

function sampleBeam({ height }, rng, p) {
  // Rayon gaussien (Box-Muller), hauteur uniforme sur 94 % du prisme.
  const r = Math.sqrt(-2 * Math.log(Math.max(1e-6, rng()))) * BEAM_SIGMA * 0.7;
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
