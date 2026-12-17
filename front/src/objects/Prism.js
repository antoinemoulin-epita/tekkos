/**
 * Prisme de lumière (THE_PLAN §3.1) : le prisme n'est plus en verre mais fait de particules fines, tirées
 * sur la surface d'un prisme triangulaire aux arêtes arrondies (prism-sampling.js), avec un faisceau
 * intérieur ténu. Un seul `Points`, donc un seul appel de dessin, quel que soit l'état (panne comprise).
 *
 * - La forme naît de la densité : les grains se serrent autour des arêtes et s'éclaircissent vers l'intérieur
 *   des faces (prism-sampling.js) ; chaque grain reste faible, aucun trait continu. Blanc aux arêtes et à la
 *   silhouette (grains vus de profil), bleu-vert vers l'intérieur, face arrière plus sombre ; quelques grains
 *   épars de la silhouette prennent une teinte spectrale (prism.vert.glsl).
 * - Respiration lente par un bruit (quelques pixels) ; le faisceau monte doucement.
 * - Pointeur : setPointer() (appelé par World, qui écoute la fenêtre) ; les grains proches du pointeur
 *   s'écartent puis reviennent avec un ressort. Rien en mouvement réduit, rien en basse.
 * - Entrée : reveal() fait converger les grains vers leur place (immédiat en mouvement réduit).
 *
 * L'objet ne lance aucune animation GSAP : setState() fixe une cible que update() rejoint en douceur,
 * pulse() déclenche une impulsion qui s'éteint seule. Les séquences animent `glow` librement.
 *
 * États : idle (repos) ; thinking (scintillement, léger tourbillon) ; answer (lumière chaude qui monte de
 * l'intérieur) ; alert (teinte rouge et frémissement).
 *
 * Panne (M9) : fracture() écarte les grains par éclats (partition de Voronoï : de vrais morceaux convexes)
 * qui tournent sous une lueur rouge portée par les bords des coupes ; reassemble() les remet exactement en
 * place. Paramètres animables : `shatter` (0 intact, 1 éclaté) et `alertGlow` (0 à 1). La lueur passe par un
 * garde-fou (flash-guard.js) : 3 clignements par seconde au plus, quoi que fasse la séquence. En mouvement
 * réduit : fissures sans envol, lueur fixe.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import vertexShader from '../shaders/prism.vert.glsl';
import fragmentShader from '../shaders/particle.frag.glsl';
import { PALETTE } from '../world/palette.js';
import { mulberry32 } from '../world/rng.js';
import { FlashGuard, MAX_FLASHES_PER_SECOND } from './flash-guard.js';
import { PRISM_SHAPE, samplePrism, shardPartition } from './prism-sampling.js';
import { approach, easeInOutCubic, easeOutCubic, Ramp } from './ramp.js';

/** @typedef {'idle' | 'thinking' | 'answer' | 'alert'} PrismState */

/**
 * Cibles de chaque état : éclat, faisceau, vitesse du faisceau, scintillement, tourbillon, chaleur,
 * teinte rouge, frémissement, respiration de l'éclat.
 */
const STATES = Object.freeze({
  idle: { glow: 0.12, beam: 0.35, flow: 0.06, sparkle: 0, swirl: 0, warm: 0, red: 0, shiver: 0, breathe: 0 },
  thinking: {
    glow: 0.42,
    beam: 0.6,
    flow: 0.22,
    sparkle: 1,
    swirl: 0.09,
    warm: 0,
    red: 0,
    shiver: 0,
    breathe: 0.16,
  },
  answer: { glow: 0.85, beam: 1, flow: 0.5, sparkle: 0, swirl: 0, warm: 1, red: 0, shiver: 0, breathe: 0 },
  alert: { glow: 0.6, beam: 0.5, flow: 0.1, sparkle: 0, swirl: 0, warm: 0, red: 1, shiver: 1, breathe: 0 },
});

/** Clés des cibles d'état, parcourues à chaque image sans allocation. */
const STATE_KEYS = Object.freeze(Object.keys(STATES.idle));
/** Rotation propre du prisme selon l'état (radians par seconde). */
const SPIN_RATE = Object.freeze({ idle: 0, thinking: 0.35, answer: 0.06, alert: 0 });

/** Grains par niveau (surface, arêtes, faisceau et suspension compris). */
export const PARTICLE_COUNT = Object.freeze({ ultra: 56000, haute: 38000, basse: 14000 });
/**
 * Apparence par niveau : diamètre de base (pixels CSS) et éclat par grain. Moins de grains en basse : chacun
 * porte plus de lumière ; la basse rend sans post-traitement (mélange dans l'espace sRGB, plus lumineux).
 */
const LOOK = Object.freeze({
  ultra: { size: 1.3, gain: 0.42 },
  haute: { size: 1.4, gain: 0.55 },
  basse: { size: 1.6, gain: 0.8 },
});
/** Bleu-vert de l'intérieur des faces, blanc des arêtes et de la silhouette, faisceau. */
const FACE_COLOR = '#16a09c';
const RIM_COLOR = '#f1f7ff';
const BEAM_COLOR = '#c4ecf0';
/** Nombre d'éclats par niveau (THE_PLAN §6 M9 ; 12 à 24). */
export const SHARD_COUNT = Object.freeze({ ultra: 24, haute: 18, basse: 12 });
const MAX_SHARDS = 24;
/** Graines fixes : le même prisme et les mêmes éclats pour tout le monde, à chaque visite. */
const PRISM_SEED = 0x9f1b;
const SHARD_SEED = 0x5ead;
/** Mouvement réduit : fissures visibles, sans envol. */
const REDUCED_SHATTER = 0.08;
/** Clignement par défaut de la lueur rouge (Hz) ; plafonné à MAX_FLASHES_PER_SECOND. */
const DEFAULT_BLINK = 1.5;
/** Inclinaison vers la caméra : le chapeau triangulaire reste visible (pas de vue frontale plate). */
const TILT_X = 0.38;
const TILT_Z = 0.16;
/** Respiration de l'éclat en « thinking » : 0,6 Hz, bien sous la limite de 3 flashs par seconde. */
const BREATHE_RATE = Math.PI * 2 * 0.6;
/** Respiration des grains (unités du monde) : quelques pixels à l'écran. */
const BREATH = 0.022;
/** Pointeur : rayon d'influence (unités du monde) et ressort (pulsation, amortissement). */
const POINTER_RADIUS = 0.42;
const SPRING_OMEGA = 9;
const SPRING_DAMPING = 0.42;
/** Durée de l'entrée (s). */
const REVEAL_DURATION = 1.4;

const _ray = new Vector3();
const _target = new Vector3();
const _center = new Vector3();
const _forward = new Vector3();

/**
 * @typedef {{quality: string, reducedMotion?: boolean, camera?: import('three').PerspectiveCamera,
 *   viewport?: import('../world/screen.js').Viewport}} PrismContext
 */

/**
 * Géométrie des grains d'un niveau : points, normales, rôles, graines, éclats.
 * @param {string} level
 * @returns {{geometry: BufferGeometry, shards: ReturnType<typeof shardPartition>}}
 */
export function createPrismGeometry(level) {
  const count = PARTICLE_COUNT[level] ?? PARTICLE_COUNT.haute;
  const points = samplePrism(count, mulberry32(PRISM_SEED));
  const shards = shardPartition(
    points.position,
    SHARD_COUNT[level] ?? SHARD_COUNT.haute,
    mulberry32(SHARD_SEED),
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(points.position, 3));
  geometry.setAttribute('aNormal', new BufferAttribute(points.normal, 3));
  geometry.setAttribute('aRole', new BufferAttribute(points.role, 1));
  geometry.setAttribute('aSeed', new BufferAttribute(points.seed, 1));
  geometry.setAttribute('aEdge', new BufferAttribute(points.edge, 1));
  geometry.setAttribute('aShard', new BufferAttribute(shards.shard, 1));
  geometry.setAttribute('aCut', new BufferAttribute(shards.cut, 1));
  return { geometry, shards };
}

export class Prism {
  /**
   * @param {PrismContext} ctx contexte des objets (voir World)
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this.camera = ctx.camera ?? null;
    /** @type {PrismState} */
    this._state = 'idle';
    this._glow = 0;
    this._pulse = 0;
    this._lastT = 0;
    this._spin = 0;
    this._spinRate = 0;
    /** Valeurs courantes des cibles d'état (rejointes en douceur). */
    this._mix = { ...STATES.idle };
    this._flow = 0;
    this._phase = 0;
    this._swirlPhase = 0;
    this._risePhase = 0;
    this._shatter = new Ramp(0);
    this._alert = new Ramp(0);
    this._reveal = new Ramp(1);
    this._blinkRate = DEFAULT_BLINK;
    this._guard = new FlashGuard();
    // Pointeur : position visée (NDC), présence, ressort.
    this._pointer = { x: 0, y: 0, inside: false, speed: 0, lastX: 0, lastY: 0, seen: false };
    this._spring = { value: 0, velocity: 0 };
    this._rayDir = new Vector3(0, 0, -1);

    const look = LOOK[this.quality] ?? LOOK.haute;
    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: ctx.viewport?.pixelRatio ?? 1 },
        uSize: { value: look.size },
        uGain: { value: look.gain },
        uOpacity: { value: 1 },
        uReveal: { value: 1 },
        uGlow: { value: 1 },
        uHalfHeight: { value: PRISM_SHAPE.height / 2 },
        uFlow: { value: 0 },
        uBeam: { value: STATES.idle.beam },
        uBreath: { value: this.reducedMotion ? 0 : BREATH },
        uPhase: { value: 0 },
        uSwirl: { value: 0 },
        uSwirlPhase: { value: 0 },
        uSparkle: { value: 0 },
        uWarm: { value: 0 },
        uRisePhase: { value: 0 },
        uRed: { value: 0 },
        uShiver: { value: 0 },
        uAlert: { value: 0 },
        uSpectral: { value: 1 },
        uShatter: { value: 0 },
        uShardCenter: { value: new Float32Array(MAX_SHARDS * 3) },
        uShardSpin: { value: new Float32Array(MAX_SHARDS * 4) },
        uShardDrift: { value: new Float32Array(MAX_SHARDS * 3) },
        uPointer: { value: new Vector3(0, 0, -1e4) },
        uPointerStrength: { value: 0 },
        uPointerRadius: { value: POINTER_RADIUS },
        uFaceColor: { value: new Color(FACE_COLOR) },
        uRimColor: { value: new Color(RIM_COLOR) },
        uBeamColor: { value: new Color(BEAM_COLOR) },
        uWarmColor: { value: new Color(PALETTE.answer).lerp(new Color(PALETTE.pdf), 0.5) },
        uAlertColor: { value: new Color(PALETTE.alert) },
      },
      blending: AdditiveBlending,
      transparent: false,
      depthWrite: false,
      depthTest: true,
    });

    const { geometry, shards } = createPrismGeometry(this.quality);
    this._applyShards(shards);
    this.points = new Points(geometry, this.material);
    this.points.name = 'PrismParticles';
    // Les grains sortent de la boîte englobante (éclats, pointeur, entrée) : pas d'élimination par le cadre.
    this.points.frustumCulled = false;

    this.object3d = new Group();
    this.object3d.name = 'Prism';
    this.object3d.add(this.points);
    // Ordre XZY : rotation propre autour de l'axe du prisme, puis inclinaison.
    this.object3d.rotation.order = 'XZY';
    this.object3d.rotation.set(TILT_X, 0, TILT_Z);
  }

  // --- API publique (séquences) ---

  /** Éclat ajouté par les séquences, 0 à 1,5 (s'ajoute à celui de l'état). */
  get glow() {
    return this._glow;
  }
  set glow(value) {
    this._glow = Math.max(0, Math.min(1.5, value));
  }

  /** @returns {PrismState} */
  get state() {
    return this._state;
  }

  /**
   * Change l'état ; la transition (éclat, teinte, mouvements) se fait en douceur dans update().
   * @param {PrismState} state
   */
  setState(state) {
    if (!(state in STATES)) return;
    this._state = state;
  }

  /**
   * Impulsion lumineuse qui s'éteint seule (environ 0,8 s).
   * @param {number} [strength] 0 à 1
   */
  pulse(strength = 1) {
    this._pulse = Math.min(1.2, this._pulse + strength * 0.6);
  }

  /** Nombre de grains dessinés (selon le niveau). */
  get count() {
    return this.points.geometry.getAttribute('position').count;
  }

  /** Géométrie des grains (lecture : tests, mesures). */
  get geometry() {
    return this.points.geometry;
  }

  /**
   * Position du pointeur, en coordonnées normalisées de l'image (-1 à 1). World l'appelle à chaque
   * mouvement du pointeur sur la fenêtre ; `inside` est faux quand le pointeur est sur un élément
   * d'interface ou hors de la fenêtre. Sans effet en mouvement réduit et en basse.
   * @param {number} ndcX
   * @param {number} ndcY
   * @param {boolean} inside
   */
  setPointer(ndcX, ndcY, inside) {
    const p = this._pointer;
    if (Number.isFinite(ndcX) && Number.isFinite(ndcY)) {
      if (p.seen) p.speed += Math.hypot(ndcX - p.lastX, ndcY - p.lastY);
      p.x = ndcX;
      p.y = ndcY;
      p.lastX = ndcX;
      p.lastY = ndcY;
      p.seen = true;
    }
    p.inside = Boolean(inside);
  }

  /** Vrai si le pointeur agit sur les grains à ce niveau et dans ce mode. */
  get interactive() {
    return !this.reducedMotion && this.quality !== 'basse' && this.camera !== null;
  }

  /**
   * Entrée : les grains convergent vers leur place.
   * @param {{duration?: number}} [options] immédiat en mouvement réduit
   * @returns {Promise<void>}
   */
  reveal({ duration = REVEAL_DURATION } = {}) {
    if (this.reducedMotion || duration <= 0) {
      this._reveal.set(1);
      this.material.uniforms.uReveal.value = 1;
      return Promise.resolve();
    }
    this._reveal.set(0);
    this.material.uniforms.uReveal.value = 0;
    return this._reveal.start(1, duration, easeOutCubic);
  }

  // --- Panne (M9) ---

  /**
   * Éclatement, 0 (prisme intact) à 1 (éclats écartés). Une affectation arrête fracture() ou reassemble().
   */
  get shatter() {
    return this._shatter.value;
  }
  set shatter(value) {
    this._shatter.set(Math.max(0, Math.min(1, value)));
    this.material.uniforms.uShatter.value = this._shatter.value;
  }

  /**
   * Lueur rouge d'alerte, 0 à 1 (amplitude). Elle bat à `blinkRate` et passe par le garde-fou des
   * 3 clignements par seconde ; fixe en mouvement réduit.
   */
  get alertGlow() {
    return this._alert.value;
  }
  set alertGlow(value) {
    this._alert.set(Math.max(0, Math.min(1, value)));
  }

  /** Battement de la lueur rouge (Hz), plafonné à 3 (WCAG 2.3.1). 0 : lueur fixe. */
  get blinkRate() {
    return this._blinkRate;
  }
  set blinkRate(value) {
    this._blinkRate = Math.max(0, Math.min(MAX_FLASHES_PER_SECOND, Number(value) || 0));
  }

  /** Vrai tant que les éclats sont écartés de leur place. */
  get fractured() {
    return this._shatter.value > 1e-4;
  }

  /**
   * Fracture : les éclats s'écartent en tournant, la lueur rouge monte.
   * @param {{duration?: number}} [options]
   * @returns {Promise<void>} résolue quand les éclats sont écartés (ou à l'interruption)
   */
  fracture({ duration = 1.1 } = {}) {
    const time = this.reducedMotion ? 0.2 : duration;
    this._alert.start(1, Math.min(0.3, time), easeOutCubic);
    return this._shatter.start(this.reducedMotion ? REDUCED_SHATTER : 1, time, easeOutCubic);
  }

  /**
   * Recomposition : les éclats reviennent exactement en place et la lueur s'éteint.
   * @param {{duration?: number}} [options] 1,2 s par défaut (THE_PLAN §6 M9)
   * @returns {Promise<void>}
   */
  reassemble({ duration = 1.2 } = {}) {
    const time = this.reducedMotion ? 0.2 : duration;
    this._alert.start(0, time, easeInOutCubic);
    return this._shatter.start(0, time, easeInOutCubic);
  }

  /** Prisme intact tout de suite, sans lueur (annulation, préréglages). */
  resetFracture() {
    this._shatter.set(0);
    this._alert.set(0);
    this._guard.reset();
    this.material.uniforms.uShatter.value = 0;
    this.material.uniforms.uAlert.value = 0;
  }

  // --- Cycle de vie ---

  /**
   * Taille de l'image : appelée par World au redimensionnement.
   * @param {import('../world/screen.js').Viewport} viewport
   */
  setViewport(viewport) {
    this.material.uniforms.uPixelRatio.value = viewport.pixelRatio;
  }

  /**
   * @param {number} dt durée de l'image (s), réelle : les états changent même en mouvement réduit
   * @param {number} t temps de mouvement (s), figé en mouvement réduit
   */
  update(dt, t) {
    const target = STATES[this._state];
    const k = approach(dt, 4);
    const mix = this._mix;
    for (const key of STATE_KEYS) mix[key] += (target[key] - mix[key]) * k;
    this._pulse *= Math.exp(-dt * 3.5);
    this._spinRate += (SPIN_RATE[this._state] - this._spinRate) * k;

    // Horloges des mouvements : temps de mouvement (immobiles en mouvement réduit), vitesses de l'état.
    const motionDt = Math.min(Math.max(t - this._lastT, 0), 0.1);
    this._lastT = t;
    this._spin += motionDt * this._spinRate;
    this._flow += motionDt * mix.flow;
    this._phase += motionDt;
    this._swirlPhase += motionDt * 1.6;
    this._risePhase += motionDt * 2.6;

    const breathe = mix.breathe * Math.sin(t * BREATHE_RATE);
    const glow = Math.max(0, mix.glow + breathe + this._glow + this._pulse);

    this._shatter.step(dt);
    this._alert.step(dt);
    this._reveal.step(dt);
    // Lueur rouge : battement (temps de mouvement : fixe en mouvement réduit), puis garde-fou.
    const rate = this.reducedMotion ? 0 : this._blinkRate;
    const beat = rate > 0 ? 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * rate) : 1;
    const alert = this._guard.step(this._alert.value * (0.55 + 0.45 * beat), dt);

    const u = this.material.uniforms;
    u.uTime.value = t;
    u.uShatter.value = this._shatter.value;
    u.uAlert.value = alert;
    u.uReveal.value = this._reveal.value;
    // Éclat global : le repos reste sobre, la réponse et les impulsions font monter toute la lumière.
    u.uGlow.value = 0.85 + glow * 0.8 + alert * 0.4;
    u.uBeam.value = mix.beam * (0.6 + glow);
    u.uFlow.value = this._flow;
    u.uPhase.value = this._phase;
    u.uSwirl.value = this.reducedMotion ? 0 : mix.swirl;
    u.uSwirlPhase.value = this._swirlPhase;
    u.uSparkle.value = this.reducedMotion ? 0 : mix.sparkle;
    u.uWarm.value = mix.warm;
    u.uRisePhase.value = this._risePhase;
    u.uRed.value = Math.max(mix.red, alert * 0.6);
    u.uShiver.value = this.reducedMotion ? 0 : mix.shiver;

    this._updatePointer(dt);

    const o = this.object3d;
    o.rotation.y = t * 0.12 + this._spin;
    o.rotation.x = TILT_X + Math.sin(t * 0.17) * 0.03;
    o.rotation.z = TILT_Z + Math.sin(t * 0.21) * 0.04;
    o.position.y = Math.sin(t * 0.35) * 0.06;
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    const look = LOOK[level] ?? LOOK.haute;
    this.material.uniforms.uSize.value = look.size;
    this.material.uniforms.uGain.value = look.gain;
    const old = this.points.geometry;
    const { geometry, shards } = createPrismGeometry(level);
    this._applyShards(shards);
    this.points.geometry = geometry;
    old.dispose();
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
    this.material.uniforms.uBreath.value = reduced ? 0 : BREATH;
    if (reduced) {
      this._reveal.set(1);
      this.material.uniforms.uReveal.value = 1;
    }
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  /** Éclats du niveau courant dans les tableaux d'uniforms (les éclats en trop restent à zéro). */
  _applyShards({ centers, spins, drifts }) {
    const u = this.material.uniforms;
    u.uShardCenter.value.fill(0).set(centers.subarray(0, MAX_SHARDS * 3));
    u.uShardSpin.value.fill(0).set(spins.subarray(0, MAX_SHARDS * 4));
    u.uShardDrift.value.fill(0).set(drifts.subarray(0, MAX_SHARDS * 3));
  }

  /**
   * Pointeur : rayon de la caméra vers le pointeur, suivi avec un léger retard ; force tirée par un ressort
   * amorti vers 1 quand le pointeur bouge sur le monde, vers 0 sinon (retour avec un petit rebond).
   * @param {number} dt
   */
  _updatePointer(dt) {
    const u = this.material.uniforms;
    const p = this._pointer;
    const spring = this._spring;
    const camera = this.camera;
    const on = this.interactive && p.inside && p.seen;
    // Plus le pointeur bouge, plus les grains s'écartent ; immobile, il garde une petite emprise.
    const speed = Math.min(1, p.speed * 6);
    p.speed = 0;
    const goal = on ? 0.35 + 0.65 * speed : 0;
    if (dt > 0.1 || !this.interactive) {
      // Image figée, longue pause, mode sans interaction : état d'équilibre directement.
      spring.value = this.interactive ? goal : 0;
      spring.velocity = 0;
    } else {
      const accel =
        SPRING_OMEGA * SPRING_OMEGA * (goal - spring.value) -
        2 * SPRING_DAMPING * SPRING_OMEGA * spring.velocity;
      spring.velocity += accel * dt;
      spring.value += spring.velocity * dt;
    }
    u.uPointerStrength.value = spring.value;
    if (!camera || Math.abs(spring.value) < 1e-4) return;
    camera.updateMatrixWorld();
    _ray.set(p.x, p.y, 0.5).unproject(camera).sub(camera.position).normalize();
    // Le rayon suit le pointeur avec un léger retard (le sillage s'étire, puis se referme).
    const follow = dt > 0.1 ? 1 : approach(dt, 14);
    _target.copy(this._rayDir).lerp(_ray, follow).normalize();
    this._rayDir.copy(_target);
    // Projection dans le plan du prisme : plan face à la caméra passant par le centre du prisme.
    this.object3d.getWorldPosition(_center);
    const depth = Math.max(0.1, _center.sub(camera.position).dot(camera.getWorldDirection(_forward)));
    const along = depth / Math.max(0.05, this._rayDir.dot(_forward));
    u.uPointer.value.copy(camera.position).addScaledVector(this._rayDir, along);
  }
}
