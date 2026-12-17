/**
 * Sonde de la question (M5, THE_PLAN §6) : les lettres de la question se condensent en une petite orbe de
 * particules fines (coquille dont la silhouette est dessinée par la lumière, cœur dense), qui file vers la
 * galaxie, pulse en attendant `retrieval`, vire au bleu froid quand rien n'est trouvé (M7) et s'éteint.
 *
 * Un seul Points (un appel de dessin), invisible et sans coût quand la sonde est inactive.
 * `center` est un Vector3 public : les fils (Threads) et l'anneau du seuil (ThresholdRing) peuvent le
 * suivre, et une séquence peut l'animer directement avec GSAP.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import vertexShader from '../shaders/probe.vert.glsl';
import fragmentShader from '../shaders/particle.frag.glsl';
import { PALETTE } from '../world/palette.js';
import { defaultViewport, screenToWorld } from '../world/screen.js';
import { easeInOutCubic, easeOutCubic, linear, Ramp } from './ramp.js';

/** Particules par niveau. */
export const PROBE_COUNT = Object.freeze({ ultra: 2400, haute: 1500, basse: 520 });
/** Diamètre de base d'un grain (pixels CSS). */
const GRAIN_PX = 1.35;
/** Part des grains posés sur la coquille (le reste forme le cœur). */
const SHELL_SHARE = 0.72;
/** Rayon de la sonde condensée (unités du monde). */
export const PROBE_RADIUS = 0.2;
/** Respiration de l'attente : 1,2 Hz, sous la limite de 3 flashs par seconde (WCAG 2.3.1). */
const WAIT_RATE = Math.PI * 2 * 1.2;

const _p = new Vector3();
const _q = new Vector3();

export class Probe {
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
    /** Centre de la sonde (monde). Animable. */
    this.center = new Vector3();
    this._active = false;
    this._condense = new Ramp(0);
    this._opacity = new Ramp(0);
    this._cold = new Ramp(0);
    this._waiting = new Ramp(0);
    this._travel = new Ramp(0);
    this._from = new Vector3();
    this._ctrl = new Vector3();
    this._to = new Vector3();
    this._clock = 0;

    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uCondense: { value: 0 },
        uCenter: { value: this.center },
        uRadius: { value: PROBE_RADIUS },
        uSpin: { value: 1 },
        uPulse: { value: 0 },
        uTime: { value: 0 },
        uSize: { value: GRAIN_PX },
        uPixelRatio: { value: this.viewport.pixelRatio },
        uOpacity: { value: 0 },
        uWarm: { value: new Color(PALETTE.answer) },
        uCold: { value: new Color(PALETTE.cold) },
        uColdness: { value: 0 },
      },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.object3d = new Points(
      this._buildGeometry(PROBE_COUNT[this.quality] ?? PROBE_COUNT.haute),
      this.material,
    );
    this.object3d.name = 'Probe';
    this.object3d.frustumCulled = false;
    this.object3d.visible = false;
    this.object3d.renderOrder = 4;
  }

  // --- Paramètres animables ---

  get active() {
    return this._active;
  }

  /** Nombre de particules (selon le niveau). */
  get count() {
    return this.object3d.geometry.getAttribute('aOffset').count;
  }

  /** Visibilité, 0 à 1. */
  get opacity() {
    return this._opacity.value;
  }
  set opacity(value) {
    this._opacity.set(value);
    if (value > 0) this._activate();
  }

  /** Condensation, 0 (dispersée sur le champ) à 1 (sonde formée). */
  get condense() {
    return this._condense.value;
  }
  set condense(value) {
    this._condense.set(value);
  }

  /** Froid, 0 (blanc chaud) à 1 (bleu froid de « introuvable »). */
  get coldness() {
    return this._cold.value;
  }
  set coldness(value) {
    this._cold.set(value);
  }

  /** Vrai pendant l'attente de `retrieval`. */
  get waiting() {
    return this._waiting.to > 0;
  }

  // --- API publique ---

  /**
   * Condense la sonde à partir d'un rectangle de l'écran (le champ de la question).
   * @param {{left: number, top: number, width: number, height: number}} rect pixels CSS (getBoundingClientRect)
   * @param {{depth?: number, duration?: number, center?: Vector3 | null}} [options] depth : distance devant la
   *   caméra du plan où naissent les particules ; center : point de condensation (défaut : centre du rectangle)
   * @returns {Promise<void>} résolue quand la sonde est formée
   */
  condenseFrom(rect, { depth = 4.5, duration = 0.6, center = null } = {}) {
    const start = this.object3d.geometry.getAttribute('aStart');
    const array = /** @type {Float32Array} */ (start.array);
    if (this.camera) {
      for (let i = 0; i < start.count; i++) {
        const x = rect.left + this.rng() * rect.width;
        const y = rect.top + this.rng() * rect.height;
        screenToWorld(this.camera, this.viewport, x, y, depth, _p);
        array[i * 3] = _p.x;
        array[i * 3 + 1] = _p.y;
        array[i * 3 + 2] = _p.z;
      }
      start.needsUpdate = true;
      if (center) this.center.copy(center);
      else {
        screenToWorld(
          this.camera,
          this.viewport,
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
          depth,
          this.center,
        );
      }
    } else if (center) {
      this.center.copy(center);
    }
    this._resetState();
    this._condense.set(0);
    this._opacity.set(1);
    this._activate();
    return this._condense.start(1, this.reducedMotion ? 0 : duration, easeOutCubic);
  }

  /**
   * Montre la sonde déjà formée en un point (fx-lab, mouvement réduit).
   * @param {Vector3} point
   */
  showAt(point) {
    this.center.copy(point);
    this._resetState();
    this._condense.set(1);
    this._opacity.set(1);
    this._activate();
  }

  /**
   * Envoie la sonde vers un point (la galaxie), sur une courbe.
   * @param {Vector3} target
   * @param {{duration?: number, arc?: number}} [options] arc : hauteur relative de la courbe
   * @returns {Promise<void>}
   */
  travelTo(target, { duration = 1, arc = 0.35 } = {}) {
    this._from.copy(this.center);
    this._to.copy(target);
    const distance = this._from.distanceTo(this._to);
    this._ctrl.copy(this._from).lerp(this._to, 0.5);
    this._ctrl.y += distance * arc;
    this._travel.set(0);
    const time = this.reducedMotion ? 0 : duration;
    if (time <= 0) {
      this._travel.set(1);
      this.center.copy(this._to);
      return Promise.resolve();
    }
    return this._travel.start(1, time, easeInOutCubic);
  }

  /**
   * Respiration d'attente (retrieval pas encore arrivé).
   * @param {boolean} on
   */
  setWaiting(on) {
    this._waiting.start(on ? 1 : 0, 0.3, linear);
  }

  /**
   * Virage au bleu froid (M7, introuvable).
   * @param {boolean} on
   */
  setCold(on) {
    this._cold.start(on ? 1 : 0, this.reducedMotion ? 0.15 : 0.6, easeInOutCubic);
  }

  /**
   * Extinction de la sonde, puis désactivation.
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  fadeOut(duration = 0.8) {
    this._waiting.start(0, 0.2, linear);
    return this._opacity.start(0, duration, linear);
  }

  /**
   * Position courante de la sonde.
   * @param {Vector3} [target]
   */
  getPosition(target = new Vector3()) {
    return target.copy(this.center);
  }

  /** Remet la sonde à l'état inactif, sans transition (annulation). */
  reset() {
    this._resetState();
    this._opacity.set(0);
    this._condense.set(0);
    this._deactivate();
  }

  // --- Cycle de vie ---

  /** @param {import('../world/screen.js').Viewport} viewport */
  setViewport(viewport) {
    this.viewport = viewport;
    this.material.uniforms.uPixelRatio.value = viewport.pixelRatio;
  }

  /**
   * @param {number} dt
   * @param {number} t temps de mouvement
   */
  update(dt, t) {
    if (!this._active) return;
    this._condense.step(dt);
    this._opacity.step(dt);
    this._cold.step(dt);
    this._waiting.step(dt);
    if (this._travel.step(dt)) {
      const k = this._travel.value;
      const u = 1 - k;
      // Bézier quadratique, sans allocation.
      this.center
        .copy(this._from)
        .multiplyScalar(u * u)
        .add(_q.copy(this._ctrl).multiplyScalar(2 * u * k))
        .add(_p.copy(this._to).multiplyScalar(k * k));
    }
    this._clock += dt;
    const amplitude = this.reducedMotion ? 0.35 : 1;
    const rate = this.reducedMotion ? WAIT_RATE * 0.5 : WAIT_RATE;

    const u = this.material.uniforms;
    u.uCondense.value = this._condense.value;
    u.uOpacity.value = this._opacity.value;
    u.uColdness.value = this._cold.value;
    u.uPulse.value = this._waiting.value * amplitude * (0.5 + 0.5 * Math.sin(this._clock * rate));
    u.uTime.value = t;
    u.uSpin.value = this.reducedMotion ? 0 : 1;

    if (this._opacity.value <= 0.001 && !this._opacity.active) this._deactivate();
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    const old = this.object3d.geometry;
    this.object3d.geometry = this._buildGeometry(PROBE_COUNT[level] ?? PROBE_COUNT.haute);
    old.dispose();
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
  }

  dispose() {
    this.reset();
    this.object3d.geometry.dispose();
    this.material.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  _resetState() {
    this._travel.set(0);
    this._waiting.set(0);
    this._cold.set(0);
  }

  _activate() {
    this._active = true;
    this.object3d.visible = true;
  }

  _deactivate() {
    this._active = false;
    this.object3d.visible = false;
  }

  /**
   * @param {number} count
   * @returns {BufferGeometry}
   */
  _buildGeometry(count) {
    const position = new Float32Array(count * 3);
    const start = new Float32Array(count * 3);
    const offset = new Float32Array(count * 3);
    const shell = new Float32Array(count);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Direction uniforme ; coquille fine (rayon 1) ou cœur concentré vers le centre.
      const y = this.rng() * 2 - 1;
      const theta = this.rng() * Math.PI * 2;
      const ring = Math.sqrt(1 - y * y);
      const onShell = this.rng() < SHELL_SHARE;
      const r = onShell ? 1 + (this.rng() - 0.5) * 0.06 : 0.45 * this.rng() ** 1.8;
      offset[i * 3] = Math.cos(theta) * ring * r;
      offset[i * 3 + 1] = y * r;
      offset[i * 3 + 2] = Math.sin(theta) * ring * r;
      shell[i] = onShell ? 1 : 0;
      seed[i] = this.rng();
    }
    const geometry = new BufferGeometry();
    // `position` n'est pas lu par le shader ; il fixe le nombre de sommets dessinés.
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('aStart', new BufferAttribute(start, 3));
    geometry.setAttribute('aOffset', new BufferAttribute(offset, 3));
    geometry.setAttribute('aShell', new BufferAttribute(shell, 1));
    geometry.setAttribute('aSeed', new BufferAttribute(seed, 1));
    return geometry;
  }
}
