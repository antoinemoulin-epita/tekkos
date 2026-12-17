/**
 * Prisme v0 (palier 1) : prisme triangulaire procédural à arêtes arrondies, en attendant le GLB (asset A1).
 *
 * - ultra et haute : verre en transmission (MeshPhysicalMaterial, IOR 1,5), dispersion en ultra seulement
 *   (elle triple l'échantillonnage de la transmission) ;
 * - basse : verre simulé, sans transmission (transparence, vernis, reflets de l'environnement).
 * Une lumière intérieure (« cœur », même géométrie réduite) porte l'éclat : rendue parmi les objets opaques
 * en mélange additif, elle est vue réfractée à travers le verre. Elle n'est dessinée que si elle brille.
 *
 * L'objet ne lance aucune animation GSAP : setState() fixe une cible que update() rejoint en douceur,
 * pulse() déclenche une impulsion qui s'éteint seule. Les séquences animent `glow` librement.
 *
 * Panne (M9, palier 4) : fracture() remplace le verre par ses éclats (même position, un seul appel de
 * dessin), qui s'écartent en tournant sous une lueur rouge ; reassemble() les remet en place, puis le verre
 * intact revient. Paramètres animables : `shatter` (0 intact, 1 éclaté) et `alertGlow` (0 à 1). La lueur
 * passe par un garde-fou (flash-guard.js) : 3 clignements par seconde au plus, quoi que fasse la séquence.
 * En basse : 12 éclats, verre simulé. En mouvement réduit : fissures sans envol, lueur fixe.
 * Les éclats sont procéduraux (prism-shards.js) tant que l'asset A2 n'existe pas.
 */
import {
  AdditiveBlending,
  Color,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Shape,
  Vector2,
} from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import shardVertexPars from '../shaders/prism-shards.vert.glsl';
import shardFragmentPars from '../shaders/prism-shards.frag.glsl';
import { PALETTE } from '../world/palette.js';
import { mulberry32 } from '../world/rng.js';
import { FlashGuard, MAX_FLASHES_PER_SECOND } from './flash-guard.js';
import { buildShardGeometry, extrudeSection, fracture } from './prism-shards.js';
import { easeInOutCubic, easeOutCubic, Ramp } from './ramp.js';

/** @typedef {'idle' | 'thinking' | 'answer' | 'alert'} PrismState */

const STATES = Object.freeze({
  idle: { glow: 0.12, color: new Color(PALETTE.answer), spin: 0, breathe: 0 },
  thinking: { glow: 0.42, color: new Color(PALETTE.answer), spin: 0.35, breathe: 0.16 },
  answer: { glow: 0.85, color: new Color(PALETTE.answer), spin: 0.06, breathe: 0 },
  alert: { glow: 0.6, color: new Color(PALETTE.alert), spin: 0, breathe: 0 },
});

const CIRCUMRADIUS = 0.95;
const CORNER_RADIUS = 0.11;
const CORNER_SEGMENTS = 6;
const LENGTH = 2.5;
const BEVEL_THICKNESS = 0.06;
const BEVEL_SIZE = 0.05;
/** Nombre d'éclats par niveau (THE_PLAN §6 M9 ; 12 à 24). */
export const SHARD_COUNT = Object.freeze({ ultra: 24, haute: 18, basse: 12 });
/** Graine des éclats : mêmes morceaux à chaque visite et dans les captures. */
const SHARD_SEED = 0x5ead;
/** Mouvement réduit : fissures visibles, sans envol. */
const REDUCED_SHATTER = 0.08;
/** Clignement par défaut de la lueur rouge (Hz) ; plafonné à MAX_FLASHES_PER_SECOND. */
const DEFAULT_BLINK = 1.5;
const ALERT_COLOR = new Color(PALETTE.alert);
/** Lumière intérieure : un filament fin le long de l'axe du prisme. */
const CORE_SCALE = 0.16;
/** Inclinaison vers la caméra : le chapeau triangulaire reste visible (pas de vue frontale plate). */
const TILT_X = 0.38;
const TILT_Z = 0.16;
/** Respiration de l'état « thinking » : 0,6 Hz, bien sous la limite de 3 flashs par seconde. */
const BREATHE_RATE = Math.PI * 2 * 0.6;

const _color = new Color();

/**
 * Section du prisme : triangle équilatéral aux coins arrondis.
 * Le centre de l'arc d'un coin est sur la bissectrice, à 2r du sommet (sin 30° = 1/2).
 * @returns {Shape}
 */
export function roundedTriangleShape(
  radius = CIRCUMRADIUS,
  corner = CORNER_RADIUS,
  segments = CORNER_SEGMENTS,
) {
  const points = [];
  for (let i = 0; i < 3; i++) {
    const theta = Math.PI / 2 + (i * Math.PI * 2) / 3;
    const cx = Math.cos(theta) * (radius - 2 * corner);
    const cy = Math.sin(theta) * (radius - 2 * corner);
    for (let s = 0; s <= segments; s++) {
      const a = theta - Math.PI / 3 + ((2 * Math.PI) / 3) * (s / segments);
      points.push(new Vector2(cx + Math.cos(a) * corner, cy + Math.sin(a) * corner));
    }
  }
  return new Shape(points);
}

/**
 * Géométrie du prisme debout (axe vertical), centrée, normales lissées sur les arrondis et nettes sur les arêtes.
 * @returns {import('three').BufferGeometry}
 */
export function createPrismGeometry() {
  const geometry = new ExtrudeGeometry(roundedTriangleShape(), {
    depth: LENGTH,
    bevelEnabled: true,
    bevelThickness: BEVEL_THICKNESS,
    bevelSize: BEVEL_SIZE,
    bevelSegments: 3,
    steps: 1,
  });
  geometry.center();
  geometry.rotateX(-Math.PI / 2);
  // Géométrie non indexée : toCreasedNormals recalcule les normales sur place et la renvoie.
  return toCreasedNormals(geometry, (35 * Math.PI) / 180);
}

/**
 * Éclats du prisme : découpe du volume du prisme (arrondis compris, biseau approché) en `count` morceaux
 * convexes, fusionnés dans une seule géométrie, dans le même repère que createPrismGeometry().
 * @param {number} count
 * @returns {import('three').BufferGeometry}
 */
export function createShardGeometry(count) {
  // Contour extérieur du prisme biseauté : même centre d'arrondi, rayon d'arrondi augmenté du biseau.
  const shape = roundedTriangleShape(
    CIRCUMRADIUS + 2 * BEVEL_SIZE,
    CORNER_RADIUS + BEVEL_SIZE,
    CORNER_SEGMENTS,
  );
  const points = shape.getPoints();
  // Même centrage que geometry.center() sur l'extrusion (boîte englobante du contour).
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const section = points.map((p) => ({ x: p.x - cx, y: p.y - cy }));
  const base = extrudeSection(section, LENGTH + 2 * BEVEL_THICKNESS);
  const rng = mulberry32(SHARD_SEED);
  return buildShardGeometry(fracture(base, count, rng), rng, { spread: 0.75 });
}

/**
 * Lueur rouge des éclats, ajoutée après l'émission du verre : un liseré sur les bords vus de biais (comme
 * une lumière rouge prise dans les arêtes du verre brisé) et une teinte légère des faces de coupe.
 * `normal` et `vViewPosition` sont ceux du fragment de MeshPhysicalMaterial.
 */
const SHARD_ALERT_GLSL = `
float shardRim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 4.0);
totalEmissiveRadiance += uAlertColor * uAlert * (shardRim * 0.5 + vInner * 0.04);`;

/**
 * Verre des éclats : même matériau que le prisme, avec le déplacement des éclats et la lueur rouge des
 * faces de coupe injectés dans ses shaders.
 * @param {string} level
 * @param {Record<string, {value: any}>} uniforms uniforms partagés (uShatter, uTime, uAlert, uAlertColor)
 * @returns {MeshPhysicalMaterial}
 */
function createShardGlass(level, uniforms) {
  const material = createGlass(level);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${shardVertexPars}`)
      .replace(
        '#include <beginnormal_vertex>',
        'float shardSpin = shardAngle();\nvec3 objectNormal = shardRotate(normal, aSpin.xyz, shardSpin);',
      )
      .replace(
        '#include <begin_vertex>',
        'vec3 transformed = shardRotate(position, aSpin.xyz, shardSpin) + shardOffset();\nvInner = aInner;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${shardFragmentPars}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SHARD_ALERT_GLSL}`);
  };
  material.customProgramCacheKey = () => `tekkos-prism-shards-${level}`;
  return material;
}

/**
 * @param {string} level
 * @returns {MeshPhysicalMaterial}
 */
function createGlass(level) {
  const shared = {
    color: new Color('#ffffff'),
    metalness: 0,
    specularIntensity: 1,
    emissive: new Color(PALETTE.answer),
    emissiveIntensity: 0,
  };
  if (level === 'ultra' || level === 'haute') {
    return new MeshPhysicalMaterial({
      ...shared,
      roughness: 0.02,
      transmission: 1,
      thickness: 1,
      ior: 1.5,
      dispersion: level === 'ultra' ? 0.45 : 0,
      attenuationColor: new Color(PALETTE.answer),
      attenuationDistance: 5,
      envMapIntensity: 0.3,
    });
  }
  // Basse : verre simulé par les reflets, sans passe de transmission.
  return new MeshPhysicalMaterial({
    ...shared,
    // Teinte sombre : peu de diffus, des reflets francs sur les faces et les arrondis.
    color: new Color('#0a0d16'),
    roughness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.4,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
}

export class Prism {
  /**
   * @param {{quality: string, reducedMotion?: boolean}} ctx contexte des objets (voir World)
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    /** @type {PrismState} */
    this._state = 'idle';
    this._glow = 0;
    this._pulse = 0;
    this._stateGlow = STATES.idle.glow;
    this._spinRate = 0;
    this._spin = 0;
    this._lastT = 0;
    this._tint = new Color(PALETTE.answer);
    this._shatter = new Ramp(0);
    this._alert = new Ramp(0);
    this._blinkRate = DEFAULT_BLINK;
    this._guard = new FlashGuard();

    this.geometry = createPrismGeometry();
    this.glass = new Mesh(this.geometry, createGlass(this.quality));
    this.glass.name = 'PrismGlass';

    this.coreMaterial = new MeshBasicMaterial({
      color: new Color(PALETTE.answer),
      blending: AdditiveBlending,
      transparent: false,
      depthWrite: false,
    });
    this.core = new Mesh(this.geometry, this.coreMaterial);
    this.core.name = 'PrismCore';
    this.core.scale.setScalar(CORE_SCALE);
    this.core.scale.y = 0.78;

    // Éclats : un seul maillage, caché tant que le prisme est intact (aucun appel de dessin).
    this.shardUniforms = {
      uShatter: { value: 0 },
      uTime: { value: 0 },
      uAlert: { value: 0 },
      uAlertColor: { value: ALERT_COLOR.clone() },
    };
    this.shards = new Mesh(
      createShardGeometry(SHARD_COUNT[this.quality] ?? SHARD_COUNT.haute),
      createShardGlass(this.quality, this.shardUniforms),
    );
    this.shards.name = 'PrismShards';
    this.shards.visible = false;
    // Les éclats sortent de la boîte englobante de leur géométrie (déplacés dans le shader).
    this.shards.frustumCulled = false;

    this.object3d = new Group();
    this.object3d.name = 'Prism';
    this.object3d.add(this.core, this.glass, this.shards);
    // Ordre XZY : rotation propre autour de l'axe du prisme, puis inclinaison.
    this.object3d.rotation.order = 'XZY';
    this.object3d.rotation.set(TILT_X, 0, TILT_Z);
  }

  // --- API publique (séquences) ---

  /** Éclat ajouté par les séquences, 0 à 1 (s'ajoute à celui de l'état). */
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
   * Change l'état ; la transition (éclat, teinte, rotation) se fait en douceur dans update().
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

  // --- Panne (M9) ---

  /**
   * Éclatement, 0 (prisme intact) à 1 (éclats écartés). Au-dessus de 0, le verre intact est remplacé par
   * ses éclats ; à 0, ils le reforment exactement. Une affectation arrête fracture() ou reassemble().
   */
  get shatter() {
    return this._shatter.value;
  }
  set shatter(value) {
    this._shatter.set(Math.max(0, Math.min(1, value)));
    this._applyShatter();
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

  /** Vrai tant que les éclats remplacent le verre intact. */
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
   * Recomposition : les éclats reviennent en place et la lueur s'éteint ; le verre intact revient à la fin.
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
    this._applyShatter();
  }

  // --- Cycle de vie ---

  /**
   * @param {number} dt durée de l'image (s), réelle : les états changent même en mouvement réduit
   * @param {number} t temps de mouvement (s), figé en mouvement réduit
   */
  update(dt, t) {
    const target = STATES[this._state];
    const k = 1 - Math.exp(-dt * 4);
    this._stateGlow += (target.glow - this._stateGlow) * k;
    this._tint.lerp(target.color, k);
    this._pulse *= Math.exp(-dt * 3.5);
    this._spinRate += (target.spin - this._spinRate) * k;

    const motionDt = Math.min(Math.max(t - this._lastT, 0), 0.1);
    this._lastT = t;
    this._spin += motionDt * this._spinRate;

    const breathe = target.breathe * Math.sin(t * BREATHE_RATE);
    const glow = Math.max(0, this._stateGlow + breathe + this._glow + this._pulse);

    this._shatter.step(dt);
    this._alert.step(dt);
    this._applyShatter();
    // Lueur rouge : battement (temps de mouvement : fixe en mouvement réduit), puis garde-fou.
    const rate = this.reducedMotion ? 0 : this._blinkRate;
    const beat = rate > 0 ? 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * rate) : 1;
    const alert = this._guard.step(this._alert.value * (0.55 + 0.45 * beat), dt);
    const su = this.shardUniforms;
    su.uAlert.value = alert;
    su.uTime.value = t;

    const o = this.object3d;
    o.rotation.y = t * 0.12 + this._spin;
    o.rotation.x = TILT_X + Math.sin(t * 0.17) * 0.03;
    o.rotation.z = TILT_Z + Math.sin(t * 0.21) * 0.04;
    o.position.y = Math.sin(t * 0.35) * 0.06;

    const glass = /** @type {MeshPhysicalMaterial} */ (this.glass.material);
    glass.emissive.copy(this._tint);
    // Le verre reste clair au repos : il ne s'illumine lui-même qu'au-delà d'un éclat de 0,5 (réponse, alerte).
    glass.emissiveIntensity = Math.max(0, glow - 0.5) * 0.1;
    const shardGlass = /** @type {MeshPhysicalMaterial} */ (this.shards.material);
    shardGlass.emissive.copy(glass.emissive);
    shardGlass.emissiveIntensity = glass.emissiveIntensity;

    // Cœur : teinte de l'état, virant au rouge avec la lueur d'alerte.
    this.core.visible = glow > 0.01 || alert > 0.01;
    _color.copy(this._tint).lerp(ALERT_COLOR, alert);
    this.coreMaterial.color.copy(_color.multiplyScalar(glow * 2.4 + alert * 0.8));
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    const old = this.glass.material;
    const oldShards = this.shards.material;
    const oldCount = SHARD_COUNT[this.quality] ?? SHARD_COUNT.haute;
    this.quality = level;
    this.glass.material = createGlass(level);
    this.shards.material = createShardGlass(level, this.shardUniforms);
    /** @type {MeshPhysicalMaterial} */ (old).dispose();
    /** @type {MeshPhysicalMaterial} */ (oldShards).dispose();
    const count = SHARD_COUNT[level] ?? SHARD_COUNT.haute;
    if (count !== oldCount) {
      const geometry = this.shards.geometry;
      this.shards.geometry = createShardGeometry(count);
      geometry.dispose();
    }
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
  }

  dispose() {
    this.geometry.dispose();
    /** @type {MeshPhysicalMaterial} */ (this.glass.material).dispose();
    this.shards.geometry.dispose();
    /** @type {MeshPhysicalMaterial} */ (this.shards.material).dispose();
    this.coreMaterial.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  /** Verre intact ou éclats, selon `shatter`. */
  _applyShatter() {
    const shatter = this._shatter.value;
    const broken = shatter > 1e-4;
    this.glass.visible = !broken;
    this.shards.visible = broken;
    this.shardUniforms.uShatter.value = shatter;
  }
}
