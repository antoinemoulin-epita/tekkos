/**
 * Étiquettes de distance des K étoiles du top (M5, THE_PLAN §6) : « 0,43 », valeur réelle du serveur,
 * deux décimales, virgule. Texte SDF de troika (un appel de dessin par étiquette, K ≤ 16), tourné vers
 * la caméra et à taille d'écran constante. Chaude sous le seuil, froide au-delà. Deux étoiles voisines
 * (passages qui se suivent sur l'anneau) ne superposent pas leurs étiquettes : la suivante, dans l'ordre des
 * rangs, descend d'une ligne.
 *
 * En basse : aucune étiquette 3D (setLabels renvoie 0) ; la liste HTML des sources et le cadran portent
 * déjà ces nombres.
 */
import { Color, Group, MeshBasicMaterial, Vector3 } from 'three';
import { PALETTE } from '../world/palette.js';
import { defaultViewport, visibleHeight } from '../world/screen.js';
import { formatDistance, monoFontUrl, preloadLabelFont, Text, whenSynced } from './text.js';
import { toPositionArray } from './PaperSheet.js';
import { Ramp } from './ramp.js';

/** Hauteur du texte en pixels CSS. */
const TEXT_PX = 14;
/** Décalage de l'étiquette par rapport à l'étoile, en pixels CSS (à droite, au-dessus). */
const OFFSET_PX = { x: 11, y: 9 };
/** Rangs révélés par défaut : toutes les étiquettes. */
const REVEAL_ALL = 99;
/** Désencombrement : largeur réservée par étiquette (« 0,43 »), pas d'une ligne, essais (pixels CSS). */
const CLEAR_W = 44;
const LINE_PX = TEXT_PX + 3;
const CLEAR_TRIES = 6;
/** Étiquettes au plus (K ≤ 16, marge). */
const MAX_LABELS = 32;

const _world = new Vector3();
const _ndc = new Vector3();
const _right = new Vector3();
const _up = new Vector3();
const _warm = new Color(PALETTE.answer).multiplyScalar(0.9);
const _cold = new Color(PALETTE.cold).multiplyScalar(0.85);

/**
 * @typedef {{position: Vector3 | [number, number, number], distance: number, chunkId?: number}} LabelItem
 */

export class Labels {
  /**
   * @param {{quality: string, reducedMotion?: boolean, camera?: import('three').PerspectiveCamera,
   *   viewport?: import('../world/screen.js').Viewport}} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this.camera = ctx.camera ?? null;
    this.viewport = ctx.viewport ?? defaultViewport();
    /** @type {Text[]} réserve réutilisée d'une question à l'autre */
    this.pool = [];
    /** @type {Array<{text: Text, local: Vector3, chunkId: number | null, distance: number}>} */
    this.items = [];
    this._space = null;
    this._active = false;
    /** @type {Promise<void>} */
    this._ready = Promise.resolve();
    this._opacity = new Ramp(0);
    /** Positions d'écran des étiquettes déjà placées (désencombrement, sans allocation). */
    this._placed = new Float32Array(MAX_LABELS * 2);
    this.reveal = REVEAL_ALL;
    this.baseMaterial = new MeshBasicMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.object3d = new Group();
    this.object3d.name = 'Labels';
    this.object3d.visible = false;
  }

  /** Étiquettes 3D disponibles à ce niveau (pas en basse). */
  get enabled() {
    return this.quality !== 'basse' && this.quality !== 'repli';
  }

  get active() {
    return this._active;
  }

  /** Visibilité de toutes les étiquettes, 0 à 1. */
  get opacity() {
    return this._opacity.value;
  }
  set opacity(value) {
    this._opacity.set(value);
    if (value > 0 && this.items.length) this._activate();
  }

  // --- API publique ---

  /**
   * Pose une étiquette par étoile du top, dans l'ordre des rangs. `reveal` (0 à K) règle ensuite combien
   * sont visibles (toutes par défaut), en phase avec galaxy.ignite.
   * @param {LabelItem[]} items
   * @param {{space?: import('three').Object3D | null, threshold?: number}} [options] space : repère des
   *   positions (galaxy.object3d) ; threshold : seuil (chaud dessous, froid au-dessus)
   * @returns {number} nombre d'étiquettes 3D posées (0 en basse)
   */
  setLabels(items, { space = null, threshold = 0.5 } = {}) {
    this.clear();
    if (!this.enabled || !Array.isArray(items)) return 0;
    this._space = space;
    const list = items.slice(0, 16);
    list.forEach((item, i) => {
      const text = this.pool[i] ?? this._createText();
      this.pool[i] = text;
      const value = formatDistance(item.distance);
      const p = Array.isArray(item.position) ? item.position : toPositionArray([item.position]);
      text.text = value;
      text.color = item.distance <= threshold ? _warm.getHex() : _cold.getHex();
      text.fillOpacity = 0;
      this.object3d.add(text);
      this.items.push({
        text,
        local: new Vector3(p[0], p[1], p[2]),
        chunkId: item.chunkId ?? null,
        distance: item.distance,
      });
    });
    // Mise en page des glyphes (asynchrone, sur le fil principal) : whenReady() attend la fin, y compris
    // pour une étiquette réutilisée dont le texte n'a pas changé (whenSynced).
    this._ready = Promise.all(this.items.map(({ text }) => whenSynced(text))).then(() => {});
    this.reveal = REVEAL_ALL;
    this._opacity.set(1);
    if (this.items.length) this._activate();
    return this.items.length;
  }

  /**
   * Promesse résolue quand les glyphes des étiquettes courantes sont prêts (captures figées de fx-lab).
   * @returns {Promise<void>}
   */
  whenReady() {
    return this._ready;
  }

  /**
   * Extinction des étiquettes.
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  fadeOut(duration = 0.3) {
    return this._opacity.start(0, duration);
  }

  /** Retire les étiquettes (gardées en réserve). */
  clear() {
    for (const item of this.items) item.text.removeFromParent();
    this.items = [];
    this._space = null;
    this._opacity.set(0);
    this._deactivate();
  }

  /**
   * Prépare la police et les glyphes (appelé par World.prepare()).
   * @returns {Promise<void>}
   */
  prepare() {
    return this.enabled ? preloadLabelFont() : Promise.resolve();
  }

  // --- Cycle de vie ---

  /** @param {import('../world/screen.js').Viewport} viewport */
  setViewport(viewport) {
    this.viewport = viewport;
  }

  /** @param {number} dt */
  update(dt) {
    if (!this._active) return;
    this._opacity.step(dt);
    const camera = this.camera;
    if (!camera) return;
    const space = this._space;
    if (space) space.updateWorldMatrix(true, false);
    _right.setFromMatrixColumn(camera.matrixWorld, 0);
    _up.setFromMatrixColumn(camera.matrixWorld, 1);
    const width = Math.max(1, this.viewport.width);
    const height = Math.max(1, this.viewport.height);
    const opacity = this._opacity.value;
    const placed = this._placed;
    camera.updateMatrixWorld();
    for (let i = 0; i < this.items.length; i++) {
      const { text, local } = this.items[i];
      _world.copy(local);
      if (space) _world.applyMatrix4(space.matrixWorld);
      const depth = Math.max(0.1, _world.distanceTo(camera.position));
      const perPx = visibleHeight(camera, depth) / height;
      text.position
        .copy(_world)
        .addScaledVector(_right, OFFSET_PX.x * perPx)
        .addScaledVector(_up, OFFSET_PX.y * perPx);
      // Désencombrement : dans l'ordre des rangs, une étiquette qui en chevauche une autre descend d'une ligne.
      if (i < MAX_LABELS) {
        _ndc.copy(text.position).project(camera);
        const x = ((_ndc.x + 1) / 2) * width;
        const y = ((1 - _ndc.y) / 2) * height;
        let shift = 0;
        for (let tries = 0; tries < CLEAR_TRIES; tries++) {
          let clash = false;
          for (let j = 0; j < i && !clash; j++) {
            clash =
              Math.abs(placed[j * 2] - x) < CLEAR_W && Math.abs(placed[j * 2 + 1] - (y + shift)) < LINE_PX;
          }
          if (!clash) break;
          shift += LINE_PX;
        }
        placed[i * 2] = x;
        placed[i * 2 + 1] = y + shift;
        if (shift > 0) text.position.addScaledVector(_up, -shift * perPx);
      }
      text.quaternion.copy(camera.quaternion);
      text.scale.setScalar(TEXT_PX * perPx);
      text.fillOpacity = opacity * Math.min(1, Math.max(0, this.reveal - i));
    }
    if (opacity <= 0.001 && !this._opacity.active) this._deactivate();
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    if (!this.enabled) {
      this.clear();
      this._disposePool();
    }
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
  }

  dispose() {
    this.clear();
    this._disposePool();
    this.baseMaterial.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  _createText() {
    const text = new Text();
    text.font = monoFontUrl;
    text.fontSize = 1;
    text.anchorX = 'left';
    text.anchorY = 'middle';
    text.material = this.baseMaterial;
    text.renderOrder = 10;
    text.frustumCulled = false;
    return text;
  }

  _disposePool() {
    for (const text of this.pool) {
      text.removeFromParent();
      text.dispose();
    }
    this.pool = [];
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
