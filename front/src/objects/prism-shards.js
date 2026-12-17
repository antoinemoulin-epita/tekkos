/**
 * Éclats procéduraux du prisme (M9, en attendant l'asset A2) : le prisme convexe est découpé en morceaux
 * convexes par des plans tirés au hasard (graine fixe : mêmes éclats à chaque visite), puis tous les
 * éclats sont fusionnés dans une seule géométrie (un appel de dessin). Chaque sommet porte le centre de
 * son éclat, un axe et un angle de rotation, un déplacement et un drapeau « face de coupe » : le shader
 * (prism-shards.vert.glsl, injecté dans le verre) écarte et fait tourner les éclats selon `uShatter`.
 *
 * Fonctions pures, sans WebGL : testées par Vitest (tests/front/objects-p4.test.js).
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

const EPS = 1e-6;
/** Angle sous lequel deux faces extérieures voisines partagent une normale lissée (arrondis du prisme). */
const CREASE_COS = Math.cos((35 * Math.PI) / 180);

/**
 * @typedef {{points: Vector3[], inner: boolean}} Face polygone convexe, sommets dans le sens direct vus de
 *   l'extérieur ; inner : face de coupe (intérieur du verre)
 * @typedef {{faces: Face[]}} Polyhedron polyèdre convexe
 */

/**
 * Prisme droit : extrusion d'un polygone convexe du plan (x, z) entre y = -height/2 et y = +height/2.
 * @param {Array<{x: number, y: number}>} section polygone (x, y du plan de la forme ; y devient -z)
 * @param {number} height
 * @returns {Polyhedron}
 */
export function extrudeSection(section, height) {
  const pts = dedupeLoop(section.map((p) => new Vector3(p.x, 0, -p.y)));
  const h = height / 2;
  const bottom = pts.map((p) => new Vector3(p.x, -h, p.z));
  const top = pts.map((p) => new Vector3(p.x, h, p.z));
  /** @type {Face[]} */
  const faces = [
    { points: bottom.map((p) => p.clone()), inner: false },
    { points: top.map((p) => p.clone()), inner: false },
  ];
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    faces.push({
      points: [bottom[i].clone(), bottom[j].clone(), top[j].clone(), top[i].clone()],
      inner: false,
    });
  }
  return orientOutward({ faces });
}

/**
 * Coupe un polyèdre convexe par le plan n·p + c = 0 et garde le côté n·p + c ≤ 0. La coupe est fermée par
 * une face « intérieure » (inner) de normale +n.
 * @param {Polyhedron} poly
 * @param {Vector3} normal unitaire
 * @param {number} constant
 * @returns {Polyhedron} polyèdre vide (aucune face) si rien n'est gardé
 */
export function clipPolyhedron(poly, normal, constant) {
  /** @type {Face[]} */
  const faces = [];
  /** @type {Vector3[]} */
  const cut = [];
  for (const face of poly.faces) {
    const out = [];
    const pts = face.points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const da = normal.dot(a) + constant;
      const db = normal.dot(b) + constant;
      if (da <= EPS) {
        out.push(a.clone());
        if (da >= -EPS) cut.push(a.clone());
      }
      if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
        const p = a.clone().lerp(b, da / (da - db));
        out.push(p);
        cut.push(p.clone());
      }
    }
    const points = dedupeLoop(out);
    if (points.length >= 3) faces.push({ points, inner: face.inner });
  }
  const cap = capPolygon(cut, normal);
  if (cap.length >= 3 && faces.length > 0) faces.push({ points: cap, inner: true });
  return { faces };
}

/**
 * Volume et centre de masse d'un polyèdre convexe (tétraèdres depuis la moyenne des sommets).
 * @param {Polyhedron} poly
 * @returns {{volume: number, centroid: Vector3}}
 */
export function massProperties(poly) {
  const ref = new Vector3();
  let n = 0;
  for (const face of poly.faces) {
    for (const p of face.points) {
      ref.add(p);
      n++;
    }
  }
  if (n === 0) return { volume: 0, centroid: ref };
  ref.divideScalar(n);
  const centroid = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const ad = new Vector3();
  let volume = 0;
  for (const face of poly.faces) {
    const p = face.points;
    for (let i = 1; i < p.length - 1; i++) {
      ab.subVectors(p[0], ref);
      ac.subVectors(p[i], ref);
      ad.subVectors(p[i + 1], ref);
      const v = ab.dot(ac.cross(ad)) / 6;
      volume += v;
      centroid.x += (v * (ref.x + p[0].x + p[i].x + p[i + 1].x)) / 4;
      centroid.y += (v * (ref.y + p[0].y + p[i].y + p[i + 1].y)) / 4;
      centroid.z += (v * (ref.z + p[0].z + p[i].z + p[i + 1].z)) / 4;
    }
  }
  if (Math.abs(volume) < 1e-12) return { volume: 0, centroid: ref };
  return { volume: Math.abs(volume), centroid: centroid.divideScalar(volume) };
}

/**
 * Découpe un polyèdre convexe en `count` morceaux convexes : on coupe toujours le plus gros morceau, par un
 * plan d'orientation aléatoire passant près de son centre. Les morceaux pavent exactement le polyèdre.
 * @param {Polyhedron} poly
 * @param {number} count
 * @param {() => number} rng générateur semé (world/rng.js)
 * @returns {Polyhedron[]}
 */
export function fracture(poly, count, rng) {
  const total = massProperties(poly).volume;
  const minVolume = (total / Math.max(1, count)) * 0.18;
  let pieces = [{ poly, ...massProperties(poly) }];
  let attempts = 0;
  while (pieces.length < count && attempts < count * 40) {
    attempts++;
    pieces.sort((a, b) => b.volume - a.volume);
    const piece = pieces[0];
    const normal = randomUnit(rng);
    let extent = 0;
    for (const face of piece.poly.faces) {
      for (const p of face.points)
        extent = Math.max(extent, Math.abs(normal.dot(p) - normal.dot(piece.centroid)));
    }
    const offset = (rng() - 0.5) * 0.6 * extent;
    const constant = -(normal.dot(piece.centroid) + offset);
    const a = clipPolyhedron(piece.poly, normal, constant);
    const b = clipPolyhedron(piece.poly, normal.clone().negate(), -constant);
    const ma = massProperties(a);
    const mb = massProperties(b);
    if (ma.volume < minVolume || mb.volume < minVolume) continue;
    pieces = [{ poly: a, ...ma }, { poly: b, ...mb }, ...pieces.slice(1)];
  }
  return pieces.map((p) => p.poly);
}

/**
 * Géométrie fusionnée des éclats. Attributs : position (relative au centre de l'éclat), normal (lissée sur
 * les arrondis extérieurs, nette sur les faces de coupe), aCenter, aSpin (axe xyz, angle maximal w),
 * aDrift (déplacement à uShatter = 1), aInner (1 sur les faces de coupe).
 * @param {Polyhedron[]} shards
 * @param {() => number} rng
 * @param {{spread?: number}} [options] spread : distance moyenne d'écartement (unités du monde)
 * @returns {BufferGeometry}
 */
export function buildShardGeometry(shards, rng, { spread = 1.1 } = {}) {
  const position = [];
  const normal = [];
  const center = [];
  const spin = [];
  const drift = [];
  const inner = [];
  for (const shard of shards) {
    const { centroid } = massProperties(shard);
    const axis = randomUnit(rng);
    const angle = (0.7 + rng() * 1.6) * (rng() < 0.5 ? -1 : 1);
    // Écartement depuis l'axe du prisme (vers l'extérieur), un peu de hasard et de hauteur.
    const dir = new Vector3(centroid.x, centroid.y * 0.6, centroid.z);
    if (dir.lengthSq() < 1e-4) dir.copy(randomUnit(rng));
    dir.normalize().add(randomUnit(rng).multiplyScalar(0.35)).normalize();
    dir.multiplyScalar(spread * (0.7 + rng() * 0.7));

    const triangles = triangulate(shard);
    const normals = smoothNormals(triangles);
    triangles.forEach((tri, t) => {
      for (let k = 0; k < 3; k++) {
        const p = tri.points[k];
        position.push(p.x - centroid.x, p.y - centroid.y, p.z - centroid.z);
        const n = normals[t * 3 + k];
        normal.push(n.x, n.y, n.z);
        center.push(centroid.x, centroid.y, centroid.z);
        spin.push(axis.x, axis.y, axis.z, angle);
        drift.push(dir.x, dir.y, dir.z);
        inner.push(tri.inner ? 1 : 0);
      }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('aCenter', new BufferAttribute(new Float32Array(center), 3));
  geometry.setAttribute('aSpin', new BufferAttribute(new Float32Array(spin), 4));
  geometry.setAttribute('aDrift', new BufferAttribute(new Float32Array(drift), 3));
  geometry.setAttribute('aInner', new BufferAttribute(new Float32Array(inner), 1));
  return geometry;
}

// --- Interne ---

/**
 * Point uniforme sur la sphère unité.
 * @param {() => number} rng
 */
function randomUnit(rng) {
  const z = rng() * 2 - 1;
  const theta = rng() * Math.PI * 2;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return new Vector3(r * Math.cos(theta), z, r * Math.sin(theta));
}

/**
 * Retire les sommets confondus (consécutifs, et le dernier égal au premier).
 * @param {Vector3[]} points
 */
function dedupeLoop(points) {
  const out = [];
  for (const p of points) {
    if (out.length === 0 || out[out.length - 1].distanceToSquared(p) > EPS * EPS * 100) out.push(p);
  }
  while (out.length > 1 && out[0].distanceToSquared(out[out.length - 1]) <= EPS * EPS * 100) out.pop();
  return out;
}

/**
 * Face de coupe : points du plan rangés dans le sens direct autour de la normale (vue de l'extérieur).
 * @param {Vector3[]} points
 * @param {Vector3} normal
 */
function capPolygon(points, normal) {
  const unique = [];
  for (const p of points) {
    if (!unique.some((q) => q.distanceToSquared(p) < 1e-10)) unique.push(p);
  }
  if (unique.length < 3) return [];
  const c = unique.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(unique.length);
  const u = Math.abs(normal.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  u.sub(normal.clone().multiplyScalar(u.dot(normal))).normalize();
  const v = new Vector3().crossVectors(normal, u);
  const d = new Vector3();
  return unique
    .map((p) => {
      d.subVectors(p, c);
      return { p, angle: Math.atan2(d.dot(v), d.dot(u)) };
    })
    .sort((a, b) => a.angle - b.angle)
    .map((e) => e.p);
}

/**
 * Normale d'un polygone (méthode de Newell), non normalisée.
 * @param {Vector3[]} points
 */
function polygonNormal(points) {
  const n = new Vector3();
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  return n;
}

/**
 * Remet chaque face dans le sens direct vu de l'extérieur (polyèdre convexe : par rapport au centre).
 * @param {Polyhedron} poly
 */
function orientOutward(poly) {
  // Moyenne des sommets : intérieure à un polyèdre convexe, quel que soit le sens des faces.
  const centroid = new Vector3();
  let n = 0;
  for (const face of poly.faces) {
    for (const p of face.points) {
      centroid.add(p);
      n++;
    }
  }
  centroid.divideScalar(Math.max(1, n));
  const mid = new Vector3();
  for (const face of poly.faces) {
    mid.set(0, 0, 0);
    for (const p of face.points) mid.add(p);
    mid.divideScalar(face.points.length).sub(centroid);
    if (polygonNormal(face.points).dot(mid) < 0) face.points.reverse();
  }
  return poly;
}

/**
 * Triangles (éventail) d'un éclat, chacun avec sa normale de face.
 * @param {Polyhedron} poly
 * @returns {Array<{points: [Vector3, Vector3, Vector3], normal: Vector3, inner: boolean}>}
 */
function triangulate(poly) {
  const out = [];
  for (const face of poly.faces) {
    const n = polygonNormal(face.points).normalize();
    const p = face.points;
    for (let i = 1; i < p.length - 1; i++) {
      out.push({
        points: /** @type {[Vector3, Vector3, Vector3]} */ ([p[0], p[i], p[i + 1]]),
        normal: n,
        inner: face.inner,
      });
    }
  }
  return out;
}

/**
 * Normales par sommet : moyenne des faces extérieures voisines peu inclinées (arrondis du prisme) ; les
 * faces de coupe gardent leur normale (arêtes nettes du verre brisé).
 * @param {ReturnType<typeof triangulate>} triangles
 * @returns {Vector3[]} une normale par sommet de triangle
 */
function smoothNormals(triangles) {
  /** @type {Map<string, Vector3[]>} */
  const byPosition = new Map();
  const key = (p) => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
  for (const tri of triangles) {
    if (tri.inner) continue;
    for (const p of tri.points) {
      const k = key(p);
      const list = byPosition.get(k);
      if (list) list.push(tri.normal);
      else byPosition.set(k, [tri.normal]);
    }
  }
  const out = [];
  for (const tri of triangles) {
    for (const p of tri.points) {
      if (tri.inner) {
        out.push(tri.normal);
        continue;
      }
      const sum = new Vector3();
      const seen = [];
      for (const n of byPosition.get(key(p)) ?? []) {
        if (n.dot(tri.normal) < CREASE_COS || seen.some((m) => m.distanceToSquared(n) < 1e-10)) continue;
        seen.push(n);
        sum.add(n);
      }
      out.push(sum.lengthSq() > 0 ? sum.normalize() : tri.normal);
    }
  }
  return out;
}
