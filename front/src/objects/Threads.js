/**
 * Fils de lumière (M5, THE_PLAN §6) : de la sonde vers les K étoiles du top, tracés un à un, puis qui
 * refluent vers la sonde où se forme la capsule. Pendant la réponse, une citation survolée fait pulser
 * son fil (pulse(n)). Traits fins et nets (un à deux pixels), parcourus de grains de lumière qui remontent
 * de l'étoile vers la sonde (immobiles en mouvement réduit).
 *
 * Un seul maillage pour tous les fils (rubans tournés vers l'écran, courbe évaluée dans le vertex shader) :
 * un appel de dessin, géométrie allouée une fois pour 16 fils au plus. Les extrémités suivent la sonde
 * (`from` est lu à chaque image) et la rotation de la galaxie (`space`).
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Matrix4,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import vertexShader from '../shaders/threads.vert.glsl';
import fragmentShader from '../shaders/threads.frag.glsl';
import { PALETTE } from '../world/palette.js';
import { defaultViewport } from '../world/screen.js';
import { easeInOutCubic, easeOutCubic, linear, Ramp } from './ramp.js';
import { toPositionArray } from './PaperSheet.js';

/** Nombre maximal de fils (taille des tableaux d'uniforms du shader). */
export const MAX_STRANDS = 16;
/** Segments par fil : moins en basse (« fils simplifiés »). */
const SEGMENTS = Object.freeze({ ultra: 64, haute: 48, basse: 20 });
/** Demi-largeur des fils en pixels CSS (trait net : un pixel de marge s'y ajoute pour le bord). */
const HALF_WIDTH = Object.freeze({ ultra: 0.6, haute: 0.65, basse: 0.75 });
const PULSE_DURATION = 0.6;
/** Écart minimal entre deux impulsions d'un même fil : ≤ 3 par seconde. */
const PULSE_GAP = 0.34;
const TYPE_COLORS = Object.freeze({ pdf: PALETTE.pdf, docx: PALETTE.docx, txt: PALETTE.txt });

const _end = new Vector3();
const _lift = new Vector3();
const _color = new Color();
const _answer = new Color(PALETTE.answer);

/**
 * @typedef {{progress: number, glow: number}} Strand état animable d'un fil (progress 0 à 1, glow 0 à 1)
 */

export class Threads {
  /**
   * @param {{quality: string, reducedMotion?: boolean, rng?: () => number,
   *   viewport?: import('../world/screen.js').Viewport}} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this.rng = ctx.rng ?? Math.random;
    this.viewport = ctx.viewport ?? defaultViewport();
    /** @type {Strand[]} un objet par fil, animable par GSAP (gsap.to(threads.strands[0], {progress: 1})) */
    this.strands = [];
    this._active = false;
    /** @type {Vector3} */
    this._from = new Vector3();
    /** @type {import('three').Object3D | null} */
    this._space = null;
    this._opacity = new Ramp(0);
    this._retract = new Ramp(0);
    this._draw = new Ramp(0);
    this._drawDuration = 0.7;
    this._drawStagger = 0.12;
    this._pulseClock = new Float32Array(MAX_STRANDS).fill(-1);
    this._last = null;

    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uFrom: { value: new Vector3() },
        uTargetMatrix: { value: new Matrix4() },
        uProgress: { value: new Float32Array(MAX_STRANDS) },
        uGlow: { value: new Float32Array(MAX_STRANDS) },
        uPulse: { value: new Float32Array(MAX_STRANDS).fill(-1) },
        uRetract: { value: 0 },
        uWidth: { value: HALF_WIDTH[this.quality] ?? HALF_WIDTH.haute },
        uHalfSize: { value: new Vector2(this.viewport.width / 2, this.viewport.height / 2) },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    this.object3d = new Mesh(this._buildGeometry(SEGMENTS[this.quality] ?? SEGMENTS.haute), this.material);
    this.object3d.name = 'Threads';
    this.object3d.frustumCulled = false;
    this.object3d.visible = false;
    this.object3d.renderOrder = 3;
  }

  // --- Paramètres animables ---

  get active() {
    return this._active;
  }

  /** Nombre de fils posés. */
  get count() {
    return this.strands.length;
  }

  /** Visibilité de tous les fils, 0 à 1. */
  get opacity() {
    return this._opacity.value;
  }
  set opacity(value) {
    this._opacity.set(value);
    if (value > 0 && this.strands.length) this._activate();
  }

  /** Reflux vers la sonde, 0 (fils entiers) à 1 (toute la lumière est revenue à la sonde). */
  get retract() {
    return this._retract.value;
  }
  set retract(value) {
    this._retract.set(value);
  }

  // --- API publique ---

  /**
   * Pose les fils (non tracés : progress = 0).
   * @param {Vector3} from départ, lu à chaque image (passer probe.center pour suivre la sonde)
   * @param {Float32Array | number[] | Vector3[]} targets arrivées (repère `space`), une par étoile du top
   * @param {{space?: import('three').Object3D | null, types?: string[] | null}} [options]
   *   space : repère des arrivées (galaxy.object3d) ; types : 'pdf' | 'docx' | 'txt' par fil (couleur)
   * @returns {number} nombre de fils (16 au plus)
   */
  setStrands(from, targets, { space = null, types = null } = {}) {
    this._from = from;
    this._space = space;
    if (!space) this.material.uniforms.uTargetMatrix.value.identity();
    const array = toPositionArray(targets);
    const count = Math.min(MAX_STRANDS, Math.floor(array.length / 3));
    this._last = { array, types, count };
    this._fill(array, types, count);
    this.strands = Array.from({ length: count }, () => ({ progress: 0, glow: 0 }));
    this._pulseClock.fill(-1);
    this._draw.set(0);
    this._retract.set(0);
    this._opacity.set(1);
    if (count > 0) this._activate();
    else this._deactivate();
    return count;
  }

  /**
   * Progression du tracé d'un fil.
   * @param {number} index 0 à K - 1
   * @param {number} progress 0 à 1
   */
  setProgress(index, progress) {
    const strand = this.strands[index];
    if (strand) strand.progress = Math.min(1, Math.max(0, progress));
  }

  /**
   * Trace tous les fils, l'un après l'autre (décalage `stagger`).
   * @param {{duration?: number, stagger?: number}} [options] durée d'un fil, décalage entre deux fils
   * @returns {Promise<void>}
   */
  draw({ duration = 0.7, stagger = 0.12 } = {}) {
    this._drawDuration = this.reducedMotion ? 0.001 : duration;
    this._drawStagger = this.reducedMotion ? 0 : stagger;
    const total = this._drawDuration + this._drawStagger * Math.max(0, this.strands.length - 1);
    this._draw.set(0);
    if (this.reducedMotion) {
      for (const strand of this.strands) strand.progress = 1;
      return Promise.resolve();
    }
    return this._draw.start(1, total, linear);
  }

  /**
   * Reflux de la lumière vers la sonde (convergence en capsule).
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  converge(duration = 0.5) {
    return this._retract.start(1, this.reducedMotion ? 0 : duration, easeInOutCubic);
  }

  /**
   * Impulsion le long du fil n (survol de la citation [n]) ; ignorée si le fil vient de pulser.
   * @param {number} n numéro de la citation, à partir de 1 (rang dans le top)
   */
  pulse(n) {
    const i = n - 1;
    if (!(i >= 0 && i < this.strands.length)) return;
    const clock = this._pulseClock[i];
    if (clock >= 0 && clock < PULSE_GAP) return;
    this._pulseClock[i] = 0;
  }

  /**
   * Mise en avant durable d'un fil (survol d'une étoile) ; null : aucun.
   * @param {number | null} n numéro de la citation, à partir de 1
   */
  highlight(n) {
    this.strands.forEach((strand, i) => {
      strand.glow = n !== null && i === n - 1 ? 1 : 0;
    });
  }

  /**
   * Extinction des fils, puis désactivation.
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  fadeOut(duration = 0.4) {
    return this._opacity.start(0, duration, easeOutCubic);
  }

  /** Retire les fils sans transition. */
  clear() {
    this.strands = [];
    this._draw.set(0);
    this._retract.set(0);
    this._opacity.set(0);
    this._pulseClock.fill(-1);
    this._deactivate();
  }

  // --- Cycle de vie ---

  /** @param {import('../world/screen.js').Viewport} viewport */
  setViewport(viewport) {
    this.viewport = viewport;
    this.material.uniforms.uHalfSize.value.set(viewport.width / 2, viewport.height / 2);
  }

  /**
   * @param {number} dt
   * @param {number} [t] temps de mouvement (figé en mouvement réduit)
   */
  update(dt, t = 0) {
    if (!this._active) return;
    this.material.uniforms.uTime.value = t;
    this._opacity.step(dt);
    this._retract.step(dt);
    if (this._draw.step(dt)) {
      const total = this._drawDuration + this._drawStagger * Math.max(0, this.strands.length - 1);
      const elapsed = this._draw.value * total;
      for (let i = 0; i < this.strands.length; i++) {
        const k = Math.min(1, Math.max(0, (elapsed - i * this._drawStagger) / this._drawDuration));
        this.strands[i].progress = easeOutCubic(k);
      }
    }

    const u = this.material.uniforms;
    u.uFrom.value.copy(this._from);
    if (this._space) {
      this._space.updateWorldMatrix(true, false);
      u.uTargetMatrix.value.copy(this._space.matrixWorld);
    }
    u.uOpacity.value = this._opacity.value;
    u.uRetract.value = this._retract.value;
    const progress = u.uProgress.value;
    const glow = u.uGlow.value;
    const pulse = u.uPulse.value;
    for (let i = 0; i < MAX_STRANDS; i++) {
      const strand = this.strands[i];
      progress[i] = strand ? strand.progress : 0;
      let extra = 0;
      pulse[i] = -1;
      const clock = this._pulseClock[i];
      if (clock >= 0) {
        const next = clock + dt;
        const phase = next / PULSE_DURATION;
        this._pulseClock[i] = phase > 1.15 ? -1 : next;
        // Mouvement réduit : la lumière monte et redescend sur place, sans voyager.
        if (this.reducedMotion) extra = Math.sin(Math.min(1, phase) * Math.PI);
        else pulse[i] = phase;
      }
      glow[i] = (strand ? strand.glow : 0) + extra;
    }

    if (this._opacity.value <= 0.001 && !this._opacity.active) this._deactivate();
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    this.material.uniforms.uWidth.value = HALF_WIDTH[level] ?? HALF_WIDTH.haute;
    const old = this.object3d.geometry;
    this.object3d.geometry = this._buildGeometry(SEGMENTS[level] ?? SEGMENTS.haute);
    old.dispose();
    if (this._last) this._fill(this._last.array, this._last.types, this._last.count);
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
  }

  dispose() {
    this.clear();
    this.object3d.geometry.dispose();
    this.material.dispose();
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
  }

  /**
   * Écrit les extrémités, les soulèvements et les couleurs des `count` premiers fils.
   * @param {Float32Array} array
   * @param {string[] | null} types
   * @param {number} count
   */
  _fill(array, types, count) {
    const geometry = this.object3d.geometry;
    const segments = geometry.userData.segments;
    const perStrand = (segments + 1) * 2;
    const end = geometry.getAttribute('aEnd');
    const lift = geometry.getAttribute('aLift');
    const color = geometry.getAttribute('aColor');
    const space = this._space;
    if (space) space.updateWorldMatrix(true, false);
    for (let s = 0; s < count; s++) {
      _end.set(array[s * 3], array[s * 3 + 1], array[s * 3 + 2]);
      const ex = _end.x;
      const ey = _end.y;
      const ez = _end.z;
      if (space) _end.applyMatrix4(space.matrixWorld);
      const distance = _end.distanceTo(this._from);
      _lift
        .set(this.rng() - 0.5, 0.35 + this.rng() * 0.6, this.rng() - 0.5)
        .normalize()
        .multiplyScalar(distance * (0.14 + this.rng() * 0.12));
      _color.set(TYPE_COLORS[types?.[s]] ?? PALETTE.answer).lerp(_answer, 0.35);
      for (let v = 0; v < perStrand; v++) {
        const i = s * perStrand + v;
        end.setXYZ(i, ex, ey, ez);
        lift.setXYZ(i, _lift.x, _lift.y, _lift.z);
        color.setXYZ(i, _color.r, _color.g, _color.b);
      }
    }
    end.needsUpdate = true;
    lift.needsUpdate = true;
    color.needsUpdate = true;
    geometry.setDrawRange(0, count * segments * 6);
  }

  /**
   * Géométrie de MAX_STRANDS rubans de `segments` segments (indices, aT, aSide, aStrand fixes).
   * @param {number} segments
   */
  _buildGeometry(segments) {
    const perStrand = (segments + 1) * 2;
    const vertices = MAX_STRANDS * perStrand;
    const t = new Float32Array(vertices);
    const side = new Float32Array(vertices);
    const strand = new Float32Array(vertices);
    const index = new Uint16Array(MAX_STRANDS * segments * 6);
    let w = 0;
    for (let s = 0; s < MAX_STRANDS; s++) {
      for (let k = 0; k <= segments; k++) {
        for (let e = 0; e < 2; e++) {
          const i = s * perStrand + k * 2 + e;
          t[i] = k / segments;
          side[i] = e === 0 ? -1 : 1;
          strand[i] = s;
        }
        if (k < segments) {
          const a = s * perStrand + k * 2;
          index[w++] = a;
          index[w++] = a + 1;
          index[w++] = a + 2;
          index[w++] = a + 1;
          index[w++] = a + 3;
          index[w++] = a + 2;
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices * 3), 3));
    geometry.setAttribute('aT', new BufferAttribute(t, 1));
    geometry.setAttribute('aSide', new BufferAttribute(side, 1));
    geometry.setAttribute('aStrand', new BufferAttribute(strand, 1));
    geometry.setAttribute('aEnd', new BufferAttribute(new Float32Array(vertices * 3), 3));
    geometry.setAttribute('aLift', new BufferAttribute(new Float32Array(vertices * 3), 3));
    geometry.setAttribute('aColor', new BufferAttribute(new Float32Array(vertices * 3), 3));
    geometry.setDrawRange(0, 0);
    geometry.userData.segments = segments;
    return geometry;
  }
}
