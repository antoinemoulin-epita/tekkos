/**
 * Feuille de lumière du dépôt (M4, THE_PLAN §6) : elle apparaît sous le curseur à la teinte du type,
 * se remplit de lignes de lumière au rythme réel de l'envoi, est balayée pendant le traitement serveur,
 * puis se dissout en N particules (N = chunk_count réel) qui rejoignent leurs étoiles. En cas d'erreur,
 * elle se froisse et rougit (un seul éclat : bien sous 3 flashs par seconde).
 *
 * Deux appels de dessin au plus : la feuille (Mesh, plan A4 subdivisé 20 × 28 pour le froissement) et,
 * pendant la dissolution seulement, un Points unique (attributs de départ, de contrôle et d'arrivée,
 * une seule uniform de progression). Rien n'est dessiné quand la feuille est inactive.
 * Facture du monde (THE_PLAN §3.1) : voile presque transparent, cadre d'un pixel, lignes de texte en grains
 * fins, particules nettes de 1,5 à 2,5 pixels.
 *
 * Contrôle : les méthodes « tout-en-un » (show, dissolveTo, crumple…) animent en interne, avancées par
 * update(dt) ; une séquence qui veut scrubber anime directement `opacity`, `progress`, `scan`,
 * `dissolve` et `crumpled` avec GSAP (après prepareDissolve pour la dissolution).
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import sheetVertex from '../shaders/paper.vert.glsl';
import sheetFragment from '../shaders/paper.frag.glsl';
import particleVertex from '../shaders/paper-particles.vert.glsl';
import particleFragment from '../shaders/paper-particles.frag.glsl';
import { PALETTE } from '../world/palette.js';
import { defaultViewport, screenToWorld } from '../world/screen.js';
import { approach, easeOutCubic, linear, Ramp } from './ramp.js';

/** Proportions A4 (1 : √2), en unités du monde. */
export const SHEET_WIDTH = 1.4;
export const SHEET_HEIGHT = SHEET_WIDTH * Math.SQRT2;
const SEGMENTS_X = 20;
const SEGMENTS_Y = 28;
/** Plafond de particules par niveau (THE_PLAN §6 M4 : 800 au plus en basse). */
export const PARTICLE_CAP = Object.freeze({ ultra: 8000, haute: 5000, basse: 800 });
/** Dissolution : la particule k part à MAX_DELAY × k / (P - 1) et voyage pendant TRAVEL (fractions). */
const MAX_DELAY = 0.45;
const TRAVEL = 1 - MAX_DELAY;
const SCAN_PERIOD = 1.6;
const TYPE_COLORS = Object.freeze({ pdf: PALETTE.pdf, docx: PALETTE.docx, txt: PALETTE.txt });

const _point = new Vector3();
const _end = new Vector3();
const _ctrl = new Vector3();
const _identity = new Matrix4();

/**
 * Répartition des passages sur les particules. Au-delà du plafond, une particule représente `ratio`
 * passages ; la particule k vise la position indices[k] (réparties régulièrement dans l'ordre du texte).
 * @param {number} n nombre de passages (positions reçues)
 * @param {number} cap plafond du niveau
 * @returns {{particles: number, ratio: number, indices: Int32Array}}
 */
export function planParticles(n, cap) {
  const count = Math.max(0, Math.floor(n));
  if (count === 0) return { particles: 0, ratio: 0, indices: new Int32Array(0) };
  const particles = Math.min(count, Math.max(1, Math.floor(cap)));
  const ratio = count / particles;
  const indices = new Int32Array(particles);
  for (let k = 0; k < particles; k++) indices[k] = Math.min(count - 1, Math.floor(k * ratio));
  return { particles, ratio, indices };
}

/**
 * Positions acceptées par dissolveTo : Float32Array (x, y, z à la suite), tableau de nombres ou Vector3[].
 * @param {Float32Array | number[] | Array<{x: number, y: number, z: number}>} positions
 * @returns {Float32Array}
 */
export function toPositionArray(positions) {
  if (positions instanceof Float32Array) return positions;
  if (!Array.isArray(positions) || positions.length === 0) return new Float32Array(0);
  if (typeof positions[0] === 'number') return Float32Array.from(/** @type {number[]} */ (positions));
  const out = new Float32Array(positions.length * 3);
  positions.forEach((p, i) => {
    out[i * 3] = p.x;
    out[i * 3 + 1] = p.y;
    out[i * 3 + 2] = p.z;
  });
  return out;
}

/**
 * Fraction des particules arrivées pour une progression de dissolution donnée (0 à 1).
 * @param {number} dissolve
 */
export function arrivedFraction(dissolve) {
  if (dissolve >= 1) return 1;
  return Math.min(1, Math.max(0, (dissolve - TRAVEL) / MAX_DELAY));
}

export class PaperSheet {
  /**
   * @param {{quality: string, reducedMotion?: boolean, camera?: import('three').PerspectiveCamera,
   *   rng?: () => number, viewport?: import('../world/screen.js').Viewport}} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this.camera = ctx.camera ?? null;
    this.rng = ctx.rng ?? Math.random;
    this.viewport = ctx.viewport ?? defaultViewport();
    this.type = 'pdf';
    this._active = false;
    this._targetProgress = 0;
    this._shownProgress = 0;
    this._scanClock = 0;
    this._opacity = new Ramp(0);
    this._scan = new Ramp(0);
    this._dissolve = new Ramp(0);
    this._crumple = new Ramp(0);
    /** @type {import('three').Object3D | null} repère des positions d'arrivée (la galaxie) */
    this._space = null;
    this.particleCount = 0;
    this.ratio = 0;
    this._red = 0;

    this.sheetMaterial = new ShaderMaterial({
      vertexShader: sheetVertex,
      fragmentShader: sheetFragment,
      uniforms: {
        uColor: { value: new Color(PALETTE.pdf) },
        uAlert: { value: new Color(PALETTE.alert) },
        uOpacity: { value: 0 },
        uProgress: { value: 0 },
        uScan: { value: 0 },
        uScanPos: { value: 0.5 },
        uRed: { value: 0 },
        uDissolve: { value: 0 },
        uCrumple: { value: 0 },
        uAspect: { value: SHEET_WIDTH / SHEET_HEIGHT },
      },
      // Lumière additive : la feuille éclaire le fond sans jamais l'assombrir.
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    this.sheet = new Mesh(
      new PlaneGeometry(SHEET_WIDTH, SHEET_HEIGHT, SEGMENTS_X, SEGMENTS_Y),
      this.sheetMaterial,
    );
    this.sheet.name = 'PaperSheet';
    this.sheet.renderOrder = 2;

    this.particleMaterial = new ShaderMaterial({
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      uniforms: {
        uProgress: { value: 0 },
        uTravel: { value: TRAVEL },
        uSize: { value: 2 },
        uPixelRatio: { value: this.viewport.pixelRatio },
        uOpacity: { value: 1 },
        uTime: { value: 0 },
        uTargetMatrix: { value: new Matrix4() },
        uColor: { value: new Color(PALETTE.pdf) },
        uHot: { value: new Color(PALETTE.answer) },
      },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.particles = new Points(new BufferGeometry(), this.particleMaterial);
    this.particles.name = 'PaperParticles';
    this.particles.frustumCulled = false;
    this.particles.visible = false;
    this.particles.renderOrder = 3;

    // Le support porte la pose publique (position animable, orientation vers la caméra) ; la feuille y
    // flotte légèrement. Les particules sont en coordonnées du monde, hors du support.
    this.holder = new Group();
    this.holder.add(this.sheet);
    this.object3d = new Group();
    this.object3d.name = 'Paper';
    this.object3d.add(this.holder, this.particles);
    this.object3d.visible = false;
  }

  // --- Paramètres animables (séquences) ---

  /** Vrai tant que la feuille ou ses particules sont à l'écran. */
  get active() {
    return this._active;
  }

  /** Position de la feuille (Vector3 animable). */
  get position() {
    return this.holder.position;
  }

  /** Apparition, 0 à 1. */
  get opacity() {
    return this._opacity.value;
  }
  set opacity(value) {
    this._opacity.set(value);
    if (value > 0) this._activate();
  }

  /** Progression affichée de l'envoi, 0 à 1 (immédiate ; setProgress() lisse). */
  get progress() {
    return this._shownProgress;
  }
  set progress(value) {
    this._targetProgress = clamp01(value);
    this._shownProgress = this._targetProgress;
  }

  /** Force du balayage de traitement, 0 à 1. */
  get scan() {
    return this._scan.value;
  }
  set scan(value) {
    this._scan.set(clamp01(value));
  }

  /** Dissolution, 0 (feuille entière) à 1 (toutes les particules arrivées). */
  get dissolve() {
    return this._dissolve.value;
  }
  set dissolve(value) {
    this._dissolve.set(clamp01(value));
    if (value > 0) this._activate();
  }

  /** Froissement d'erreur, 0 à 1. */
  get crumpled() {
    return this._crumple.value;
  }
  set crumpled(value) {
    this._crumple.set(clamp01(value));
    if (value > 0) this._activate();
  }

  /** Fraction des particules arrivées (à recopier dans galaxy.birth pour faire apparaître les étoiles). */
  get arrived() {
    if (this.particleCount === 0) return this._dissolve.value >= 1 ? 1 : 0;
    return arrivedFraction(this._dissolve.value);
  }

  // --- API publique ---

  /**
   * Teinte du type de document.
   * @param {'pdf' | 'docx' | 'txt' | string} type
   */
  setType(type) {
    this.type = Object.hasOwn(TYPE_COLORS, type) ? type : 'txt';
    const color = TYPE_COLORS[this.type];
    this.sheetMaterial.uniforms.uColor.value.set(color);
    this.particleMaterial.uniforms.uColor.value.set(color);
  }

  /**
   * Pose la feuille en un point du monde, tournée vers la caméra (légère inclinaison).
   * @param {Vector3} point
   */
  placeAt(point) {
    this.holder.position.copy(point);
    if (this.camera) {
      this.holder.quaternion.copy(this.camera.quaternion);
      this.holder.rotateX(-0.14);
      this.holder.rotateY(0.2);
    }
  }

  /**
   * Pose la feuille sous un point de l'écran (le curseur du glisser-déposer).
   * @param {number} x pixels CSS (clientX)
   * @param {number} y pixels CSS (clientY)
   * @param {{depth?: number}} [options] distance devant la caméra
   */
  placeAtScreen(x, y, { depth = 5 } = {}) {
    if (!this.camera) return;
    this.placeAt(screenToWorld(this.camera, this.viewport, x, y, depth, _point));
  }

  /**
   * Fait apparaître la feuille (remet progression, balayage, dissolution et froissement à zéro).
   * @param {number} [duration] secondes
   * @returns {Promise<void>}
   */
  show(duration = 0.35) {
    this._targetProgress = 0;
    this._shownProgress = 0;
    this._scan.set(0);
    this._dissolve.set(0);
    this._crumple.set(0);
    this._clearParticles();
    this._activate();
    return this._opacity.start(1, this.reducedMotion ? Math.min(duration, 0.15) : duration, easeOutCubic);
  }

  /**
   * Fait disparaître la feuille puis la désactive.
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  hide(duration = 0.3) {
    return this._opacity.start(0, duration, linear);
  }

  /**
   * Progression réelle de l'envoi (événements XHR) : la valeur affichée la rejoint en douceur.
   * @param {number} p 0 à 1
   */
  setProgress(p) {
    this._targetProgress = Math.max(this._targetProgress, clamp01(p));
    this._activate();
  }

  /**
   * Balayage pendant le traitement serveur (extraction, découpage, vecteurs).
   * @param {boolean} on
   */
  setProcessing(on) {
    this._scan.start(on ? 1 : 0, 0.3, linear);
    if (on) this._activate();
  }

  /**
   * Prépare la dissolution sans la lancer (la séquence anime ensuite `dissolve` de 0 à 1).
   * @param {Float32Array | number[] | Vector3[]} positions arrivées, une par passage, dans le repère `space`
   * @param {{space?: import('three').Object3D | null}} [options] repère des positions (galaxy.object3d),
   *   suivi à chaque image ; null : coordonnées du monde
   * @returns {{particles: number, ratio: number}} particules utilisées et passages par particule
   */
  prepareDissolve(positions, { space = null } = {}) {
    const targets = toPositionArray(positions);
    const n = targets.length / 3;
    const plan = planParticles(n, PARTICLE_CAP[this.quality] ?? PARTICLE_CAP.haute);
    this._space = space;
    this._dissolve.set(0);
    this._buildParticles(targets, plan);
    this.particleCount = plan.particles;
    this.ratio = plan.ratio;
    this._activate();
    return { particles: plan.particles, ratio: plan.ratio };
  }

  /**
   * Dissout la feuille en particules qui rejoignent `positions` (M4 : N = chunk_count).
   * En mouvement réduit : la feuille s'efface, pas de trajectoire (les étoiles apparaissent en place).
   * @param {Float32Array | number[] | Vector3[]} positions voir prepareDissolve()
   * @param {number} [duration] secondes
   * @param {{space?: import('three').Object3D | null}} [options]
   * @returns {{particles: number, ratio: number, done: Promise<void>}}
   */
  dissolveTo(positions, duration = 2.4, options = {}) {
    const plan = this.prepareDissolve(positions, options);
    this._scan.start(0, 0.2, linear);
    const done = this._dissolve.start(1, this.reducedMotion ? 0 : duration, linear);
    return { ...plan, done };
  }

  /**
   * Erreur : la feuille se froisse et rougit (un seul éclat rouge).
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  crumple(duration = 0.9) {
    this._scan.start(0, 0.2, linear);
    this._activate();
    if (this.reducedMotion) {
      // Pas de déformation : la rougeur suffit à porter l'information.
      this._crumple.set(0);
      this._red = 1;
      return Promise.resolve();
    }
    this._red = 0;
    return this._crumple.start(1, duration, easeOutCubic);
  }

  /** Remet la feuille à l'état inactif, sans transition (annulation d'une séquence). */
  reset() {
    this._opacity.set(0);
    this._scan.set(0);
    this._dissolve.set(0);
    this._crumple.set(0);
    this._red = 0;
    this._targetProgress = 0;
    this._shownProgress = 0;
    this._clearParticles();
    this._deactivate();
  }

  // --- Cycle de vie ---

  /** @param {import('../world/screen.js').Viewport} viewport */
  setViewport(viewport) {
    this.viewport = viewport;
    this.particleMaterial.uniforms.uPixelRatio.value = viewport.pixelRatio;
  }

  /**
   * @param {number} dt secondes réelles
   * @param {number} t temps de mouvement (figé en mouvement réduit)
   */
  update(dt, t) {
    if (!this._active) return;
    this._opacity.step(dt);
    this._scan.step(dt);
    this._dissolve.step(dt);
    this._crumple.step(dt);
    this._shownProgress += (this._targetProgress - this._shownProgress) * approach(dt, 9);

    const scan = this._scan.value;
    if (scan > 0 && !this.reducedMotion) this._scanClock += dt;
    const c = this._crumple.value;
    const red = Math.max(
      this._red ?? 0,
      Math.min(1, c * 2.5) * 0.85 + Math.exp(-(((c - 0.3) / 0.1) ** 2)) * 0.3,
    );
    const dissolve = this._dissolve.value;

    const su = this.sheetMaterial.uniforms;
    su.uOpacity.value = this._opacity.value;
    su.uProgress.value = this._shownProgress;
    su.uScan.value = scan;
    su.uScanPos.value = this.reducedMotion ? 0.5 : 1 - ((this._scanClock / SCAN_PERIOD) % 1) * 1.2 + 0.1;
    su.uRed.value = Math.min(1.2, red);
    su.uCrumple.value = c;
    su.uDissolve.value = Math.min(1, dissolve / 0.3);

    if (dissolve === 0 && c === 0) this.sheet.position.y = Math.sin(t * 0.9) * 0.025;

    const pu = this.particleMaterial.uniforms;
    pu.uProgress.value = dissolve;
    pu.uTime.value = t;
    pu.uOpacity.value = this._opacity.value > 0 ? 1 : 0;
    if (this._space) {
      this._space.updateWorldMatrix(true, false);
      pu.uTargetMatrix.value.copy(this._space.matrixWorld);
    }

    this.sheet.visible = this._opacity.value > 0.001 && dissolve < 0.3;
    this.particles.visible = this.particleCount > 0 && dissolve > 0 && dissolve < 1;

    const busy = this._opacity.active || this._dissolve.active || this._crumple.active || this._scan.active;
    const gone = this._opacity.value <= 0.001 || dissolve >= 1;
    if (!busy && gone) this._deactivate();
  }

  /** @param {string} level */
  setQuality(level) {
    this.quality = level;
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
  }

  dispose() {
    this.reset();
    this.sheet.geometry.dispose();
    this.sheetMaterial.dispose();
    this.particles.geometry.dispose();
    this.particleMaterial.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  _activate() {
    this._active = true;
    this.object3d.visible = true;
  }

  _deactivate() {
    this._active = false;
    this.object3d.visible = false;
    this.particles.visible = false;
  }

  _clearParticles() {
    if (this.particleCount === 0 && this.particles.geometry.getAttribute('position') === undefined) return;
    this.particles.geometry.dispose();
    this.particles.geometry = new BufferGeometry();
    this.particles.visible = false;
    this.particleCount = 0;
    this.ratio = 0;
    this._space = null;
  }

  /**
   * Construit le Points de la dissolution : départs répartis sur la feuille (lignes du haut d'abord,
   * comme une lecture), arrivées sur les étoiles, points de contrôle soulevés.
   * @param {Float32Array} targets
   * @param {ReturnType<typeof planParticles>} plan
   */
  _buildParticles(targets, plan) {
    const count = plan.particles;
    this.particles.geometry.dispose();
    const geometry = new BufferGeometry();
    this.particles.geometry = geometry;
    if (count === 0) return;

    this.sheet.updateWorldMatrix(true, false);
    const space = this._space;
    if (space) space.updateWorldMatrix(true, false);
    const toWorld = space ? space.matrixWorld : _identity;
    this.particleMaterial.uniforms.uTargetMatrix.value.copy(toWorld);

    const start = new Float32Array(count * 3);
    const end = new Float32Array(count * 3);
    const ctrl = new Float32Array(count * 3);
    const delay = new Float32Array(count);
    const seed = new Float32Array(count);

    const cols = Math.max(1, Math.round(Math.sqrt((count * SHEET_WIDTH) / SHEET_HEIGHT)));
    const rows = Math.ceil(count / cols);
    const rng = this.rng;
    for (let k = 0; k < count; k++) {
      const row = Math.floor(k / cols);
      const col = k % cols;
      const u = (col + 0.2 + rng() * 0.6) / cols;
      const v = (row + 0.2 + rng() * 0.6) / rows;
      _point.set((u - 0.5) * SHEET_WIDTH * 0.86, (0.5 - v) * SHEET_HEIGHT * 0.84, 0);
      _point.applyMatrix4(this.sheet.matrixWorld);
      start[k * 3] = _point.x;
      start[k * 3 + 1] = _point.y;
      start[k * 3 + 2] = _point.z;

      const j = plan.indices[k] * 3;
      end[k * 3] = targets[j];
      end[k * 3 + 1] = targets[j + 1];
      end[k * 3 + 2] = targets[j + 2];

      _end.set(targets[j], targets[j + 1], targets[j + 2]).applyMatrix4(toWorld);
      const distance = _point.distanceTo(_end);
      _ctrl
        .copy(_point)
        .lerp(_end, 0.45)
        .add(_end.set(rng() - 0.5, rng() * 0.8 + 0.2, rng() - 0.5).multiplyScalar(distance * 0.32));
      ctrl[k * 3] = _ctrl.x;
      ctrl[k * 3 + 1] = _ctrl.y;
      ctrl[k * 3 + 2] = _ctrl.z;

      delay[k] = count > 1 ? (MAX_DELAY * k) / (count - 1) : 0;
      seed[k] = rng();
    }
    geometry.setAttribute('position', new BufferAttribute(start, 3));
    geometry.setAttribute('aEnd', new BufferAttribute(end, 3));
    geometry.setAttribute('aCtrl', new BufferAttribute(ctrl, 3));
    geometry.setAttribute('aDelay', new BufferAttribute(delay, 1));
    geometry.setAttribute('aSeed', new BufferAttribute(seed, 1));
    // Diamètre des particules (pixels CSS) : plus fines quand elles sont nombreuses.
    this.particleMaterial.uniforms.uSize.value = count > 1500 ? 1.5 : count > 300 ? 1.8 : 2.1;
  }
}

/** @param {number} v */
function clamp01(v) {
  return Math.min(1, Math.max(0, Number(v) || 0));
}
