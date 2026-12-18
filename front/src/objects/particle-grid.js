/**
 * Calculs purs de ParticleImage (sans WebGL ni DOM, testés par Vitest) : grille d'échantillonnage d'une
 * image, globe en spirale de Fibonacci, répartition des particules sur des cibles.
 *
 * Conventions :
 * - image : plan local de largeur 1, centré ; x de -0,5 à 0,5 (gauche à droite), y de +aspect/2 (haut) à
 *   -aspect/2 (bas), z = 0 ; aspect = hauteur / largeur ;
 * - ordre des particules : ordre de lecture (lignes de haut en bas, puis colonnes de gauche à droite).
 *   L'indice i d'une particule suit donc le texte de la page : c'est ce qui permet à une vague de couler du
 *   haut vers le bas, et au haut de la page de rejoindre le premier passage du document.
 */
import { mulberry32 } from '../world/rng.js';

/** Plafond de particules d'une image (mémoire : 32 octets par particule). */
export const MAX_PARTICLES = 160000;
/** Angle d'or (radians) : pas de longitude de la spirale de Fibonacci. */
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Poids des canaux pour la luminance (sRGB, Rec. 709), comme le shader (page-ink.glsl). */
const LUMA = Object.freeze([0.2126, 0.7152, 0.0722]);

/**
 * Taille de la grille pour une image : `columns` colonnes, lignes selon le rapport de l'image (cases
 * carrées), total plafonné à `max` (colonnes réduites d'autant).
 * @param {number} width largeur de la source (px)
 * @param {number} height hauteur de la source (px)
 * @param {number} columns colonnes voulues
 * @param {number} [max]
 * @returns {{columns: number, rows: number}}
 */
export function gridSize(width, height, columns, max = MAX_PARTICLES) {
  const aspect = Math.max(1e-3, height) / Math.max(1e-3, width);
  let c = Math.max(1, Math.round(columns));
  let r = Math.max(1, Math.round(c * aspect));
  if (c * r > max) {
    c = Math.max(1, Math.floor(Math.sqrt(max / aspect)));
    r = Math.max(1, Math.round(c * aspect));
  }
  return { columns: c, rows: r };
}

/**
 * Encre d'un pixel sRGB (0 : papier, 1 : noir), avec le même seuil que le shader.
 * @param {number} r 0 à 255
 * @param {number} g
 * @param {number} b
 * @param {number} floor encre sous laquelle le pixel compte comme papier
 * @param {number} [full] encre au-delà de laquelle le pixel est plein (traits fins moyennés par la grille)
 */
export function pixelInk(r, g, b, floor, full = 1) {
  const ink = 1 - (LUMA[0] * r + LUMA[1] * g + LUMA[2] * b) / 255;
  const k = Math.min(1, Math.max(0, (ink - floor) / Math.max(1e-6, full - floor)));
  return k * k * (3 - 2 * k);
}

/**
 * @typedef {object} Grid
 * @property {number} count particules gardées
 * @property {number} columns
 * @property {number} rows
 * @property {number} aspect hauteur / largeur de l'image
 * @property {Float32Array} positions xyz dans le plan de l'image (3 × count)
 * @property {Uint8Array} colors rgba de chaque particule (4 × count), sRGB
 * @property {Float32Array} seeds valeur semée 0 à 1 par particule (phase, vitesse, part du délai)
 * @property {Float32Array} ink encre de chaque particule (0 à 1), pour les répartitions et les tests
 */

/**
 * Grille de particules à partir des pixels réduits de l'image (une case = un pixel).
 * @param {Uint8ClampedArray | Uint8Array} rgba pixels de taille columns × rows (getImageData)
 * @param {number} columns
 * @param {number} rows
 * @param {{skipBlank?: boolean, inkFloor?: number, inkFull?: number, blankInk?: number, seed?: number}} [options]
 *   skipBlank : sauter les cases de papier (encre < blankInk) et les cases transparentes : pour un texte
 *   court (lettres de la question), pas pour une page (le papier reste en grains très faibles)
 * @returns {Grid}
 */
export function buildGrid(
  rgba,
  columns,
  rows,
  { skipBlank = false, inkFloor = 0.06, inkFull = 0.72, blankInk = 0.04, seed = 7 } = {},
) {
  const total = columns * rows;
  const keep = new Uint8Array(total);
  const inks = new Float32Array(total);
  let count = 0;
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const a = rgba[o + 3];
    const ink = pixelInk(rgba[o], rgba[o + 1], rgba[o + 2], inkFloor, inkFull) * (a / 255);
    inks[i] = ink;
    const kept = a > 8 && (!skipBlank || ink >= blankInk);
    keep[i] = kept ? 1 : 0;
    if (kept) count++;
  }
  const aspect = rows / columns;
  const positions = new Float32Array(count * 3);
  const colors = new Uint8Array(count * 4);
  const seeds = new Float32Array(count);
  const ink = new Float32Array(count);
  const random = mulberry32(seed ^ Math.imul(total, 0x9e3779b1));
  let k = 0;
  for (let i = 0; i < total; i++) {
    // Un tirage par case, gardée ou non : mêmes graines pour les mêmes cases quel que soit skipBlank.
    const s = random();
    if (!keep[i]) continue;
    const row = Math.floor(i / columns);
    const col = i - row * columns;
    positions[k * 3] = (col + 0.5) / columns - 0.5;
    positions[k * 3 + 1] = aspect * (0.5 - (row + 0.5) / rows);
    positions[k * 3 + 2] = 0;
    const o = i * 4;
    colors[k * 4] = rgba[o];
    colors[k * 4 + 1] = rgba[o + 1];
    colors[k * 4 + 2] = rgba[o + 2];
    colors[k * 4 + 3] = rgba[o + 3];
    seeds[k] = s;
    ink[k] = inks[i];
    k++;
  }
  return { count, columns, rows, aspect, positions, colors, seeds, ink };
}

/**
 * Points d'un globe en spirale de Fibonacci : densité uniforme, du pôle « haut » (indice 0) au pôle
 * « bas ». Les particules étant dans l'ordre de lecture, chaque ligne de l'image devient un anneau de
 * latitude : la page s'enroule sur le globe du haut vers le bas.
 * @param {number} count
 * @param {{radius?: number, center?: ArrayLike<number>, tilt?: [number, number], out?: Float32Array}} [options]
 *   tilt : inclinaison de l'axe des pôles (rotation autour de x, puis de z, en radians)
 * @returns {Float32Array} xyz (3 × count)
 */
export function fibonacciSphere(count, { radius = 1, center = [0, 0, 0], tilt = [0, 0], out } = {}) {
  const n = Math.max(0, Math.floor(count));
  const points = out && out.length >= n * 3 ? out : new Float32Array(n * 3);
  const [ax, az] = tilt;
  const cx = Math.cos(ax);
  const sx = Math.sin(ax);
  const cz = Math.cos(az);
  const sz = Math.sin(az);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = i * GOLDEN_ANGLE;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    // Rotation autour de x (bascule avant), puis autour de z (roulis).
    const y1 = y * cx - z * sx;
    const z1 = y * sx + z * cx;
    const x2 = x * cz - y1 * sz;
    const y2 = x * sz + y1 * cz;
    points[i * 3] = center[0] + x2 * radius;
    points[i * 3 + 1] = center[1] + y2 * radius;
    points[i * 3 + 2] = center[2] + z1 * radius;
  }
  return points;
}

/**
 * Cible de chaque particule.
 * - `index` : particule i vers la cible i (modulo le nombre de cibles) ; avec autant de cibles que de
 *   particules (globe), chaque particule a sa place ;
 * - `reading` : les cibles se partagent les particules par blocs dans l'ordre de lecture : avec les
 *   étoiles d'un document (une par passage, dans l'ordre du texte), le haut de la page rejoint le premier
 *   passage et le bas de la page le dernier.
 * `jitter` : écart semé autour de la cible (unités des cibles), pour un petit nuage plutôt qu'un point.
 * @param {number} count particules
 * @param {ArrayLike<number>} targets xyz
 * @param {{assign?: 'index' | 'reading', jitter?: number, seed?: number, out?: Float32Array}} [options]
 * @returns {Float32Array} xyz (3 × count)
 */
export function assignTargets(count, targets, { assign = 'index', jitter = 0, seed = 11, out } = {}) {
  const n = Math.floor((targets?.length ?? 0) / 3);
  const result = out && out.length >= count * 3 ? out : new Float32Array(count * 3);
  if (n === 0) return result.fill(0, 0, count * 3);
  const random = mulberry32(seed ^ Math.imul(count, 0x85ebca6b) ^ n);
  for (let i = 0; i < count; i++) {
    const t = assign === 'reading' ? Math.min(n - 1, Math.floor((i * n) / count)) : i % n;
    let dx = 0;
    let dy = 0;
    let dz = 0;
    if (jitter > 0) {
      // Point dans une boule (rayon jitter), plus dense au centre.
      const u = random() * 2 - 1;
      const phi = random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const radius = jitter * random() ** 1.5;
      dx = Math.cos(phi) * s * radius;
      dy = u * radius;
      dz = Math.sin(phi) * s * radius;
    }
    result[i * 3] = targets[t * 3] + dx;
    result[i * 3 + 1] = targets[t * 3 + 1] + dy;
    result[i * 3 + 2] = targets[t * 3 + 2] + dz;
  }
  return result;
}

/**
 * Distance maximale (en largeurs d'image) d'une origine de vague aux coins de l'image : sert à normaliser
 * le délai (le coin le plus loin part en dernier). Même formule que le shader.
 * @param {number} u origine, 0 à 1 (gauche à droite)
 * @param {number} v origine, 0 à 1 (haut en bas)
 * @param {number} aspect hauteur / largeur
 */
export function waveReach(u, v, aspect) {
  return Math.hypot(0.5 + Math.abs(u - 0.5), (0.5 + Math.abs(v - 0.5)) * aspect);
}
