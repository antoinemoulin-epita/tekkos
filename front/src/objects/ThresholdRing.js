/**
 * Anneau du seuil autour de la sonde (M7, THE_PLAN §6) : son rayon est le seuil réel (threshold de
 * `retrieval` ou de `notfound`), à l'échelle des distances ; les échos des meilleurs passages tombent du
 * bord vers leur distance réelle. Pour « introuvable », tous restent dehors.
 *
 * Un seul quad tourné vers la caméra (un appel de dessin) ; anneaux et échos sont dessinés dans le
 * fragment shader (16 échos au plus, boucle courte sur un petit quad, hors du shader des étoiles).
 */
import { AdditiveBlending, Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import vertexShader from '../shaders/threshold-ring.vert.glsl';
import fragmentShader from '../shaders/threshold-ring.frag.glsl';
import { PALETTE } from '../world/palette.js';
import { easeOutCubic, linear, Ramp } from './ramp.js';

export const MAX_ECHOES = 16;
/** Distance cosinus au bord de l'anneau. */
const RANGE = 1;
/** Unités du monde par unité de distance (seuil 0,50 : rayon 1,1). */
export const DISTANCE_SCALE = 2.2;
/** Angle d'or : échos répartis sans se chevaucher, mêmes angles à chaque question. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * Angles des échos (radians), en commençant en haut.
 * @param {number} count
 * @returns {number[]}
 */
export function echoAngles(count) {
  return Array.from({ length: count }, (_, i) => Math.PI / 2 + i * GOLDEN);
}

export class ThresholdRing {
  /**
   * @param {{quality: string, reducedMotion?: boolean}} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this._active = false;
    /** @type {Vector3} centre suivi (probe.center) */
    this._center = new Vector3();
    this._opacity = new Ramp(0);
    this._fall = new Ramp(0);
    this._glow = new Ramp(0);
    this.echoes = [];

    const echoes = new Float32Array(MAX_ECHOES).fill(-1);
    const angles = new Float32Array(MAX_ECHOES);
    angles.set(echoAngles(MAX_ECHOES));
    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uCenter: { value: new Vector3() },
        uHalfSize: { value: RANGE * DISTANCE_SCALE },
        uThreshold: { value: 0.5 },
        uRange: { value: RANGE },
        uEchoes: { value: echoes },
        uAngles: { value: angles },
        uFall: { value: 0 },
        uOpacity: { value: 0 },
        uRingGlow: { value: 0 },
        uWarm: { value: new Color(PALETTE.answer) },
        uCold: { value: new Color(PALETTE.cold) },
        uLine: { value: new Color(PALETTE.cold).lerp(new Color(PALETTE.text), 0.4) },
      },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.object3d = new Mesh(new PlaneGeometry(1, 1), this.material);
    this.object3d.name = 'ThresholdRing';
    this.object3d.frustumCulled = false;
    this.object3d.visible = false;
    this.object3d.renderOrder = 5;
  }

  // --- Paramètres animables ---

  get active() {
    return this._active;
  }

  get opacity() {
    return this._opacity.value;
  }
  set opacity(value) {
    this._opacity.set(value);
    if (value > 0) this._activate();
  }

  /** Chute des échos, 0 (au bord) à 1 (à leur distance réelle). */
  get echoProgress() {
    return this._fall.value;
  }
  set echoProgress(value) {
    this._fall.set(value);
  }

  /** Éclat de l'anneau du seuil, 0 à 1. */
  get ringGlow() {
    return this._glow.value;
  }
  set ringGlow(value) {
    this._glow.set(value);
  }

  /** Seuil affiché (distance cosinus). */
  get threshold() {
    return this.material.uniforms.uThreshold.value;
  }

  /** Rayon de l'anneau du seuil en unités du monde. */
  get radius() {
    return this.threshold * DISTANCE_SCALE;
  }

  /** Nombre d'échos hors de l'anneau. */
  get outside() {
    return this.echoes.filter((d) => d > this.threshold).length;
  }

  // --- API publique ---

  /**
   * Suit un point (passer probe.center) : lu à chaque image.
   * @param {Vector3} center
   */
  follow(center) {
    this._center = center;
  }

  /**
   * Seuil réel (threshold de l'événement).
   * @param {number} threshold
   */
  setThreshold(threshold) {
    if (Number.isFinite(threshold))
      this.material.uniforms.uThreshold.value = Math.min(RANGE, Math.max(0, threshold));
  }

  /**
   * Échos des passages du top (distances réelles, dans l'ordre des rangs) ; ils commencent au bord.
   * @param {number[]} distances
   * @returns {number} nombre d'échos
   */
  setEchoes(distances) {
    const list = (Array.isArray(distances) ? distances : []).filter(Number.isFinite).slice(0, MAX_ECHOES);
    this.echoes = list;
    const u = this.material.uniforms.uEchoes.value;
    u.fill(-1);
    list.forEach((d, i) => {
      u[i] = Math.max(0, d);
    });
    this._fall.set(0);
    return list.length;
  }

  /**
   * Apparition de l'anneau.
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  show(duration = 0.4) {
    this._activate();
    return this._opacity.start(1, this.reducedMotion ? 0 : duration, easeOutCubic);
  }

  /**
   * Chute des échos vers leur distance (en mouvement réduit : posés directement).
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  dropEchoes(duration = 1.1) {
    this._activate();
    return this._fall.start(1, this.reducedMotion ? 0 : duration, linear);
  }

  /**
   * Extinction, puis désactivation.
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  fadeOut(duration = 0.6) {
    return this._opacity.start(0, duration, linear);
  }

  reset() {
    this._opacity.set(0);
    this._fall.set(0);
    this._glow.set(0);
    this._deactivate();
  }

  // --- Cycle de vie ---

  /** @param {number} dt */
  update(dt) {
    if (!this._active) return;
    this._opacity.step(dt);
    this._fall.step(dt);
    this._glow.step(dt);
    const u = this.material.uniforms;
    u.uCenter.value.copy(this._center);
    u.uOpacity.value = this._opacity.value;
    u.uFall.value = this._fall.value;
    u.uRingGlow.value = this._glow.value;
    if (this._opacity.value <= 0.001 && !this._opacity.active) this._deactivate();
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
    this.object3d.geometry.dispose();
    this.material.dispose();
    this.object3d.removeFromParent();
  }

  _activate() {
    this._active = true;
    this.object3d.visible = true;
  }

  _deactivate() {
    this._active = false;
    this.object3d.visible = false;
  }
}
