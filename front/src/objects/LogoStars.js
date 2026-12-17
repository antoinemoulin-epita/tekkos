/**
 * Logo de la finale (M10, THE_PLAN §6) : jusqu'à 8 000 points tirés sur le mot « TEKKOS », vers lesquels
 * les étoiles migrent (Galaxy.morphTo), en attendant le logo 3D de l'asset A3.
 *
 * Le mot est écrit une fois dans un canvas 2D avec Instrument Serif, police du site auto-hébergée (fichier
 * .woff2 servi par notre domaine, chargé par FontFace : aucune requête hors domaine). Les pixels couverts
 * forment un masque ; les points y sont tirés avec une graine fixe (mêmes points à chaque finale), un tiers
 * sur les contours pour que les lettres restent nettes, avec une faible épaisseur pour le relief.
 *
 * Objet du monde sans rendu (aucun appel de dessin) : world.logoStars.prepare() charge la police et
 * prépare le masque (World.prepare(['logoStars'])), getTargets() rend les points devant la caméra.
 */
import { Group, Vector3 } from 'three';
import logoFontUrl from '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2?url';
import { mulberry32 } from '../world/rng.js';
import { visibleHeight } from '../world/screen.js';

export const LOGO_TEXT = 'TEKKOS';
/** Plafond de points du logo (THE_PLAN §6 M10). */
export const MAX_LOGO_POINTS = 8000;
const FONT_FAMILY = 'Tekkos Logo';
const CANVAS_WIDTH = 1400;
const CANVAS_HEIGHT = 420;
const FONT_PX = 300;
const LOGO_SEED = 0x7e4405;
/** Part des points posés sur les contours des lettres. */
const EDGE_SHARE = 0.34;
/** Épaisseur du logo (part de sa largeur). */
const DEPTH = 0.035;
/** Attente maximale de la police avant de dessiner avec la police de secours (ms). */
const FONT_TIMEOUT_MS = 1500;

const _forward = new Vector3();
const _right = new Vector3();
const _up = new Vector3();

/**
 * @typedef {{width: number, height: number, inside: Uint32Array, edges: Uint32Array}} LogoMask
 *   indices (y × largeur + x) des pixels couverts, et de ceux qui touchent le vide
 */

/**
 * Masque d'un alpha 8 bits (pixels couverts : alpha ≥ 128).
 * @param {{width: number, height: number, data: ArrayLike<number>}} image data : RGBA (ImageData) ou alpha seul
 * @returns {LogoMask}
 */
export function maskFromImage({ width, height, data }) {
  const stride = data.length === width * height ? 1 : 4;
  const offset = stride === 4 ? 3 : 0;
  const covered = (x, y) =>
    x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * stride + offset] >= 128;
  const inside = [];
  const edges = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!covered(x, y)) continue;
      const i = y * width + x;
      inside.push(i);
      if (!covered(x - 1, y) || !covered(x + 1, y) || !covered(x, y - 1) || !covered(x, y + 1)) edges.push(i);
    }
  }
  return { width, height, inside: Uint32Array.from(inside), edges: Uint32Array.from(edges) };
}

/**
 * Points tirés dans le masque, centrés, largeur 1 (x vers la droite, y vers le haut, z épaisseur).
 * @param {LogoMask} mask
 * @param {number} count
 * @param {() => number} rng
 * @param {{edgeShare?: number, depth?: number}} [options]
 * @returns {Float32Array} 3 valeurs par point ; vide si le masque est vide
 */
export function sampleMask(mask, count, rng, { edgeShare = EDGE_SHARE, depth = DEPTH } = {}) {
  const { inside, edges, width } = mask;
  if (inside.length === 0 || count <= 0) return new Float32Array(0);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const i of inside) {
    const x = i % width;
    const y = (i - x) / width;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(1, maxX - minX + 1);
  const cx = (minX + maxX + 1) / 2;
  const cy = (minY + maxY + 1) / 2;
  const out = new Float32Array(count * 3);
  const onEdges = edges.length ? Math.round(count * edgeShare) : 0;
  for (let k = 0; k < count; k++) {
    const pool = k < onEdges ? edges : inside;
    const i = pool[Math.floor(rng() * pool.length) % pool.length];
    const x = i % width;
    const y = (i - x) / width;
    out[k * 3] = (x + rng() - cx) / span;
    out[k * 3 + 1] = -(y + rng() - cy) / span;
    out[k * 3 + 2] = (rng() - 0.5) * depth;
  }
  return out;
}

/**
 * Repli sans canvas ni police : un triangle (le prisme), contour seulement.
 * @param {number} count
 * @param {() => number} rng
 * @returns {Float32Array}
 */
export function fallbackLogo(count, rng) {
  const out = new Float32Array(count * 3);
  const corners = [0, 1, 2].map((k) => {
    const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
    return [Math.cos(a) * 0.3, Math.sin(a) * 0.3];
  });
  for (let k = 0; k < count; k++) {
    const side = Math.floor(rng() * 3) % 3;
    const t = rng();
    const a = corners[side];
    const b = corners[(side + 1) % 3];
    out[k * 3] = a[0] + (b[0] - a[0]) * t;
    out[k * 3 + 1] = a[1] + (b[1] - a[1]) * t;
    out[k * 3 + 2] = (rng() - 0.5) * DEPTH;
  }
  return out;
}

/** @type {Promise<boolean> | null} */
let fontLoading = null;

/**
 * Charge Instrument Serif sous un nom propre au logo (1,5 s au plus).
 * @returns {Promise<boolean>} vrai si la police est prête
 */
function loadLogoFont() {
  if (typeof FontFace === 'undefined' || !globalThis.document?.fonts) return Promise.resolve(false);
  fontLoading ??= (async () => {
    try {
      const face = new FontFace(FONT_FAMILY, `url(${logoFontUrl}) format('woff2')`);
      document.fonts.add(face);
      const timeout = new Promise((resolve) => setTimeout(() => resolve(null), FONT_TIMEOUT_MS));
      return (await Promise.race([face.load(), timeout])) !== null;
    } catch {
      return false;
    }
  })();
  return fontLoading;
}

export class LogoStars {
  /**
   * @param {{quality: string, camera?: import('three').PerspectiveCamera}} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.camera = ctx.camera ?? null;
    /** @type {LogoMask | null} */
    this.mask = null;
    /** @type {Promise<void> | null} */
    this._preparing = null;
    // Aucun rendu : le logo est fait des étoiles de la galaxie.
    this.object3d = new Group();
    this.object3d.name = 'LogoStars';
    this.object3d.visible = false;
  }

  /** Masque prêt (sinon getTargets() rend le repli). */
  get ready() {
    return this.mask !== null;
  }

  /** Pas de dessin : jamais actif (World.lazyObjects). */
  get active() {
    return false;
  }

  /**
   * Charge la police et calcule le masque du mot (une fois).
   * @returns {Promise<void>}
   */
  prepare() {
    this._preparing ??= this._load();
    return this._preparing;
  }

  /**
   * Points du logo.
   * @param {number} count nombre voulu (8 000 au plus)
   * @param {{camera?: import('three').PerspectiveCamera | null, distance?: number, fill?: number,
   *   offsetY?: number}} [options] avec une caméra (celle du monde par défaut) : positions du monde, logo
   *   face à la caméra, à `distance` devant elle, sur une part `fill` de la largeur visible, décalé vers le
   *   haut de `offsetY` fois la hauteur visible (par exemple pour dégager le prisme) ; camera null : logo de
   *   largeur 1 centré en 0
   * @returns {Float32Array} 3 valeurs par point
   */
  getTargets(count, { camera = this.camera, distance = 14, fill = 0.62, offsetY = 0 } = {}) {
    const n = Math.max(0, Math.min(MAX_LOGO_POINTS, Math.floor(count)));
    const rng = mulberry32(LOGO_SEED);
    const local = this.mask ? sampleMask(this.mask, n, rng) : fallbackLogo(n, rng);
    if (!camera) return local;
    camera.updateMatrixWorld();
    camera.getWorldDirection(_forward);
    _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    const height = visibleHeight(camera, distance);
    const width = fill * height * camera.aspect;
    const lift = offsetY * height;
    const cx = camera.position.x + _forward.x * distance + _up.x * lift;
    const cy = camera.position.y + _forward.y * distance + _up.y * lift;
    const cz = camera.position.z + _forward.z * distance + _up.z * lift;
    const out = new Float32Array(local.length);
    for (let k = 0; k < local.length; k += 3) {
      const x = local[k] * width;
      const y = local[k + 1] * width;
      const z = -local[k + 2] * width;
      out[k] = cx + _right.x * x + _up.x * y + _forward.x * z;
      out[k + 1] = cy + _right.y * x + _up.y * y + _forward.y * z;
      out[k + 2] = cz + _right.z * x + _up.z * y + _forward.z * z;
    }
    return out;
  }

  update() {}

  /** @param {string} level */
  setQuality(level) {
    this.quality = level;
  }

  dispose() {
    this.mask = null;
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  async _load() {
    if (typeof document === 'undefined') return;
    const fontReady = await loadLogoFont();
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
    const ctx = canvas.getContext?.('2d', { willReadFrequently: true });
    if (!ctx) return;
    const family = fontReady ? `"${FONT_FAMILY}", ` : '';
    ctx.font = `400 ${FONT_PX}px ${family}"Instrument Serif", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(LOGO_TEXT, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
    this.mask = maskFromImage(ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT));
  }
}
