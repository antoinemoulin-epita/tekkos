/**
 * Capsule du prompt (M5, THE_PLAN §6) : les fils convergent en une capsule de lumière qui file vers le
 * prisme et s'y fond (absorb). Elle porte « les seuls passages pertinents » envoyés au modèle.
 *
 * Une gélule de particules fines (un seul Points, un appel de dessin), invisible quand inactive : ses grains
 * vus de profil s'éclairent, comme le prisme et la sonde.
 * L'objet n'appelle pas le prisme : la séquence enchaîne capsule.absorb() puis prism.setState('answer').
 *
 * Trajet : setPath(from, to, {arc}) pose l'arc, puis `travel` (0 à 1, animable par GSAP) place la capsule
 * sur la courbe et l'oriente dans le sens du vol ; moveTo() fait les deux d'un coup.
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
import vertexShader from '../shaders/capsule.vert.glsl';
import fragmentShader from '../shaders/particle.frag.glsl';
import { PALETTE } from '../world/palette.js';
import { mulberry32 } from '../world/rng.js';
import { easeInCubic, easeInOutCubic, easeOutCubic, Ramp } from './ramp.js';

const RADIUS = 0.075;
const LENGTH = 0.2;
/** Grains par niveau : la capsule reste petite à l'écran. */
export const CAPSULE_COUNT = Object.freeze({ ultra: 1400, haute: 900, basse: 420 });
/** Diamètre de base d'un grain (pixels CSS). */
const GRAIN_PX = 1.3;
const CAPSULE_SEED = 0xca95;

/**
 * Grains sur la surface d'une gélule d'axe y (cylindre de longueur `length` et deux demi-sphères), au prorata
 * des aires, avec leur normale.
 * @param {number} count
 * @param {() => number} rng
 * @returns {{position: Float32Array, normal: Float32Array, seed: Float32Array}}
 */
export function sampleCapsule(count, rng, radius = RADIUS, length = LENGTH) {
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const side = 2 * Math.PI * radius * length;
  const caps = 4 * Math.PI * radius * radius;
  for (let i = 0; i < count; i++) {
    let nx;
    let ny;
    let nz;
    let y;
    if (rng() * (side + caps) < side) {
      const a = rng() * Math.PI * 2;
      nx = Math.cos(a);
      ny = 0;
      nz = Math.sin(a);
      y = (rng() - 0.5) * length;
    } else {
      // Sphère uniforme, chaque moitié décalée vers son bout.
      ny = rng() * 2 - 1;
      const a = rng() * Math.PI * 2;
      const ring = Math.sqrt(Math.max(0, 1 - ny * ny));
      nx = Math.cos(a) * ring;
      nz = Math.sin(a) * ring;
      y = Math.sign(ny || 1) * (length / 2);
    }
    position[i * 3] = nx * radius;
    position[i * 3 + 1] = y + ny * radius;
    position[i * 3 + 2] = nz * radius;
    normal[i * 3] = nx;
    normal[i * 3 + 1] = ny;
    normal[i * 3 + 2] = nz;
    seed[i] = rng();
  }
  return { position, normal, seed };
}

const _p = new Vector3();
const _q = new Vector3();
const _dir = new Vector3();
const _up = new Vector3(0, 1, 0);

export class Capsule {
  /**
   * @param {{quality: string, reducedMotion?: boolean, viewport?: import('../world/screen.js').Viewport}} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this._active = false;
    this._opacity = new Ramp(0);
    this._scale = new Ramp(1);
    this._glow = new Ramp(0.6);
    this._travel = new Ramp(0);
    this._hasPath = false;
    this._from = new Vector3();
    this._ctrl = new Vector3();
    this._to = new Vector3();

    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uColor: { value: new Color(PALETTE.answer) },
        uGlow: { value: 0.6 },
        uOpacity: { value: 0 },
        uSize: { value: GRAIN_PX },
        uPixelRatio: { value: ctx.viewport?.pixelRatio ?? 1 },
      },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.object3d = new Points(this._geometry(this.quality), this.material);
    this.object3d.name = 'Capsule';
    this.object3d.visible = false;
    this.object3d.renderOrder = 4;
  }

  // --- Paramètres animables ---

  get active() {
    return this._active;
  }

  /** Position (Vector3 animable). */
  get position() {
    return this.object3d.position;
  }

  get opacity() {
    return this._opacity.value;
  }
  set opacity(value) {
    this._opacity.set(value);
    if (value > 0) this._activate();
  }

  /** Éclat, 0 à 2. */
  get glow() {
    return this._glow.value;
  }
  set glow(value) {
    this._glow.set(value);
  }

  /** Échelle (1 : taille normale). */
  get scale() {
    return this._scale.value;
  }
  set scale(value) {
    this._scale.set(value);
  }

  /**
   * Avancement sur le trajet posé par setPath(), 0 (départ) à 1 (arrivée). La capsule est placée sur la
   * courbe et orientée selon sa tangente dès l'affectation (GSAP peut l'animer, le saut aux étiquettes
   * reste exact). Sans trajet posé, sans effet.
   */
  get travel() {
    return this._travel.value;
  }
  set travel(value) {
    this._travel.set(Math.max(0, Math.min(1, value)));
    this._applyTravel();
  }

  // --- API publique ---

  /**
   * Fait naître la capsule en un point (là où les fils ont convergé).
   * @param {Vector3} at
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  show(at, duration = 0.3) {
    this._hasPath = false;
    this.object3d.position.copy(at);
    this._travel.set(0);
    this._scale.set(this.reducedMotion ? 1 : 0.2);
    this._glow.set(1);
    this._activate();
    const time = this.reducedMotion ? 0 : duration;
    this._scale.start(1, time, easeOutCubic);
    this._glow.start(0.6, time + 0.2, easeOutCubic);
    return this._opacity.start(1, time, easeOutCubic);
  }

  /**
   * Pose le trajet de la capsule : arc (Bézier quadratique) de `from` à `to`, dont le sommet s'élève de
   * `arc` fois la longueur du trajet au-dessus du milieu. `travel` revient à 0 (capsule au départ).
   * @param {Vector3} from coordonnées du monde
   * @param {Vector3} to
   * @param {{arc?: number}} [options]
   */
  setPath(from, to, { arc = 0.25 } = {}) {
    this._from.copy(from);
    this._to.copy(to);
    const distance = this._from.distanceTo(this._to);
    this._ctrl.copy(this._from).lerp(this._to, 0.5);
    this._ctrl.y += distance * arc;
    this._hasPath = true;
    this.travel = 0;
  }

  /**
   * Vol vers un point (le prisme), sur une courbe ; la capsule s'oriente dans le sens du vol.
   * Raccourci de setPath(position courante, target) puis `travel` de 0 à 1.
   * @param {Vector3} target
   * @param {{duration?: number, arc?: number}} [options]
   * @returns {Promise<void>}
   */
  moveTo(target, { duration = 0.9, arc = 0.25 } = {}) {
    this.setPath(this.object3d.position, target, { arc });
    this._activate();
    if (this.reducedMotion || duration <= 0) {
      this.travel = 1;
      return Promise.resolve();
    }
    return this._travel.start(1, duration, easeInOutCubic);
  }

  /**
   * Absorption par le prisme : la capsule s'illumine une fois, rétrécit et disparaît.
   * @param {{duration?: number}} [options]
   * @returns {Promise<void>}
   */
  absorb({ duration = 0.45 } = {}) {
    const time = this.reducedMotion ? 0.15 : duration;
    this._glow.start(1.8, time * 0.4, easeOutCubic);
    this._scale.start(0.05, time, easeInCubic);
    return this._opacity.start(0, time, easeInCubic);
  }

  /** Retire la capsule sans transition (le trajet est oublié). */
  reset() {
    this._hasPath = false;
    this._travel.set(0);
    this._opacity.set(0);
    this._scale.set(1);
    this._glow.set(0.6);
    this._deactivate();
  }

  // --- Cycle de vie ---

  /** @param {import('../world/screen.js').Viewport} viewport */
  setViewport(viewport) {
    this.material.uniforms.uPixelRatio.value = viewport.pixelRatio;
  }

  /**
   * @param {number} dt
   * @param {number} t
   */
  update(dt, t) {
    if (!this._active) return;
    this._opacity.step(dt);
    this._scale.step(dt);
    this._glow.step(dt);
    const o = this.object3d;
    if (this._travel.step(dt)) this._applyTravel();
    else if (!this._hasPath && !this.reducedMotion) o.rotation.z = Math.sin(t * 1.3) * 0.25;
    o.scale.setScalar(Math.max(0.001, this._scale.value));
    const u = this.material.uniforms;
    u.uOpacity.value = this._opacity.value;
    u.uGlow.value = this._glow.value;
    if (this._opacity.value <= 0.001 && !this._opacity.active) this._deactivate();
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    const old = this.object3d.geometry;
    this.object3d.geometry = this._geometry(level);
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

  /** Place et oriente la capsule au point `travel` du trajet (sans allocation). */
  _applyTravel() {
    if (!this._hasPath) return;
    const o = this.object3d;
    const k = this._travel.value;
    const u = 1 - k;
    o.position
      .copy(this._from)
      .multiplyScalar(u * u)
      .add(_q.copy(this._ctrl).multiplyScalar(2 * u * k))
      .add(_p.copy(this._to).multiplyScalar(k * k));
    // Tangente de la courbe : la capsule vole dans l'axe.
    _dir
      .copy(this._ctrl)
      .sub(this._from)
      .multiplyScalar(2 * u)
      .add(
        _p
          .copy(this._to)
          .sub(this._ctrl)
          .multiplyScalar(2 * k),
      );
    if (_dir.lengthSq() > 1e-8) o.quaternion.setFromUnitVectors(_up, _dir.normalize());
  }

  _geometry(level) {
    const grains = sampleCapsule(CAPSULE_COUNT[level] ?? CAPSULE_COUNT.haute, mulberry32(CAPSULE_SEED));
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(grains.position, 3));
    geometry.setAttribute('aNormal', new BufferAttribute(grains.normal, 3));
    geometry.setAttribute('aSeed', new BufferAttribute(grains.seed, 1));
    return geometry;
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
