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
import { PALETTE } from '../world/palette.js';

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
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
    steps: 1,
  });
  geometry.center();
  geometry.rotateX(-Math.PI / 2);
  // Géométrie non indexée : toCreasedNormals recalcule les normales sur place et la renvoie.
  return toCreasedNormals(geometry, (35 * Math.PI) / 180);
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

    this.object3d = new Group();
    this.object3d.name = 'Prism';
    this.object3d.add(this.core, this.glass);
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

    const o = this.object3d;
    o.rotation.y = t * 0.12 + this._spin;
    o.rotation.x = TILT_X + Math.sin(t * 0.17) * 0.03;
    o.rotation.z = TILT_Z + Math.sin(t * 0.21) * 0.04;
    o.position.y = Math.sin(t * 0.35) * 0.06;

    const glass = /** @type {MeshPhysicalMaterial} */ (this.glass.material);
    glass.emissive.copy(this._tint);
    // Le verre reste clair au repos : il ne s'illumine lui-même qu'au-delà d'un éclat de 0,5 (réponse, alerte).
    glass.emissiveIntensity = Math.max(0, glow - 0.5) * 0.1;

    this.core.visible = glow > 0.01;
    this.coreMaterial.color.copy(_color.copy(this._tint).multiplyScalar(glow * 2.4));
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    const old = this.glass.material;
    this.quality = level;
    this.glass.material = createGlass(level);
    /** @type {MeshPhysicalMaterial} */ (old).dispose();
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
  }

  dispose() {
    this.geometry.dispose();
    /** @type {MeshPhysicalMaterial} */ (this.glass.material).dispose();
    this.coreMaterial.dispose();
    this.object3d.removeFromParent();
  }
}
