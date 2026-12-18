/**
 * Noms des documents près de leur segment de l'anneau (carte, M10, THE_PLAN §6). Un Text de troika par
 * document, tous regroupés dans un BatchedText : un seul appel de dessin, quel que soit le nombre de documents.
 * Chaque nom suit son segment (repère de la galaxie, qui tourne), juste à l'extérieur de la bande, fait face à
 * la caméra, garde une taille d'écran constante et s'estompe avec la distance. Les noms des segments de la
 * moitié arrière de l'anneau s'effacent, et deux noms qui se chevauchent à l'écran ne restent pas l'un sur l'autre : le plus
 * proche de la caméra (ou celui du document mis en avant) garde sa place, l'autre s'efface en douceur.
 * Les types filtrés et les documents hors du document mis en avant s'effacent comme leurs étoiles.
 *
 * Police : celle des étiquettes (JetBrains Mono .woff auto-hébergée) ; titres nettoyés par
 * sanitizeTitleText (aucune police de secours téléchargée). En basse : pas de noms 3D, la liste HTML de la
 * page carte les porte (comme les étiquettes de M5).
 */
import { Color, Group, MeshBasicMaterial, Vector3 } from 'three';
import { PALETTE } from '../world/palette.js';
import { defaultViewport, visibleHeight } from '../world/screen.js';
import { BatchedText, monoFontUrl, sanitizeTitleText, Text } from './text.js';
import { approach, easeOutCubic, Ramp } from './ramp.js';

/** Hauteur du texte en pixels CSS. */
const TEXT_PX = 13;
/** Décalage du nom au-dessus du milieu du segment, en pixels CSS. */
const LIFT_PX = 16;
/**
 * Décalage vers l'extérieur de la galaxie (unités du monde), depuis le milieu du segment : juste au-delà de la
 * bande, pour ne pas couvrir les étoiles ; un document qui donne un rayon (`shape.radius`) pousse son nom
 * au-delà.
 */
const OUTSET = 0.3;
const OUTSET_MARGIN = 0.35;
/** Estompage selon la distance à la caméra : pleine opacité avant NEAR, 25 % au-delà de FAR. */
const NEAR = 10;
const FAR = 34;
/** Marge entre deux noms à l'écran (pixels CSS). */
const GAP_PX = 4;
/** Largeur d'un caractère de JetBrains Mono (part de la taille du texte) avant la mise en page. */
const CHAR_WIDTH = 0.6;
const TYPE_INDEX = Object.freeze({ pdf: 0, docx: 1, txt: 2 });

const _world = new Vector3();
const _origin = new Vector3();
const _outward = new Vector3();
const _toCamera = new Vector3();
const _ndc = new Vector3();
const _up = new Vector3();
const _color = new Color();

/**
 * @param {number} edge0
 * @param {number} edge1
 * @param {number} x
 */
function smoothstep(edge0, edge1, x) {
  const k = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return k * k * (3 - 2 * k);
}

/**
 * @typedef {{id: number, title: string, type: string, center: [number, number, number],
 *   shape?: {radius: number}}} MapDocument
 */

export class MapLabels {
  /**
   * @param {{quality: string, reducedMotion?: boolean, camera?: import('three').PerspectiveCamera,
   *   viewport?: import('../world/screen.js').Viewport}} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this.camera = ctx.camera ?? null;
    this.viewport = ctx.viewport ?? defaultViewport();
    /** @type {Array<{text: Text, id: number, type: number, local: Vector3, weight: number, chars: number}>} */
    this.items = [];
    this._space = null;
    this._active = false;
    this._opacity = new Ramp(0);
    this._types = [1, 1, 1];
    /** @type {number | null} */
    this._focusId = null;
    /** @type {Promise<void>} */
    this._ready = Promise.resolve();
    // Tampons du désencombrement (réalloués à setDocuments, jamais dans update).
    /** @type {number[]} */
    this._order = [];
    this._depths = new Float32Array(0);
    this._rects = new Float32Array(0);
    this._byDepth = (a, b) => this._depths[a] - this._depths[b];
    this.material = new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
    this.batch = new BatchedText();
    this.batch.material = this.material;
    this.batch.font = monoFontUrl;
    this.batch.renderOrder = 9;
    this.batch.frustumCulled = false;
    this.object3d = new Group();
    this.object3d.name = 'MapLabels';
    this.object3d.add(this.batch);
    this.object3d.visible = false;
  }

  /** Noms 3D disponibles à ce niveau (pas en basse). */
  get enabled() {
    return this.quality !== 'basse' && this.quality !== 'repli';
  }

  get active() {
    return this._active;
  }

  /** Visibilité de tous les noms, 0 à 1 (animable). */
  get opacity() {
    return this._opacity.value;
  }
  set opacity(value) {
    this._opacity.set(Math.max(0, Math.min(1, value)));
    if (value > 0 && this.items.length) this._activate();
  }

  // --- API publique ---

  /**
   * Pose un nom par document (remplace les précédents).
   * @param {MapDocument[]} documents galaxy.documents (centres dans le repère de la galaxie)
   * @param {{space?: import('three').Object3D | null}} [options] space : galaxy.object3d
   * @returns {number} nombre de noms posés (0 en basse)
   */
  setDocuments(documents, { space = null } = {}) {
    this._clearItems();
    this._space = space;
    if (!this.enabled || !Array.isArray(documents) || documents.length === 0) {
      this._ready = Promise.resolve();
      return 0;
    }
    for (const doc of documents) {
      const title = sanitizeTitleText(doc.title);
      if (!title || !Array.isArray(doc.center)) continue;
      const type = TYPE_INDEX[doc.type] ?? 2;
      const text = new Text();
      text.text = title;
      text.font = monoFontUrl;
      text.fontSize = 1;
      text.anchorX = 'center';
      text.anchorY = 'bottom';
      text.color = _color
        .set(PALETTE[/** @type {'pdf' | 'docx' | 'txt'} */ (doc.type)] ?? PALETTE.txt)
        .lerp(new Color(PALETTE.text), 0.55)
        .getHex();
      text.fillOpacity = 0;
      const local = new Vector3().fromArray(doc.center);
      const length = local.length();
      const outset = Math.max(OUTSET, (doc.shape?.radius ?? 0) + OUTSET_MARGIN);
      if (length > 1e-3) local.multiplyScalar(1 + outset / length);
      this.batch.add(text);
      this.items.push({ text, id: doc.id, type, local, weight: 1, chars: [...title].length });
    }
    const n = this.items.length;
    this._order = Array.from({ length: n }, (_, i) => i);
    this._depths = new Float32Array(n);
    this._rects = new Float32Array(n * 4);
    // Les nouveaux membres doivent tous être mis en page : sync() rappelle quand le lot est reconstruit.
    this._ready = this.items.length
      ? new Promise((resolve) => this.batch.sync(() => resolve(undefined)))
      : Promise.resolve();
    return this.items.length;
  }

  /**
   * Promesse résolue quand les noms sont mis en page (captures figées de fx-lab).
   * @returns {Promise<void>}
   */
  whenReady() {
    return this._ready;
  }

  /**
   * Apparition des noms.
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  show(duration = 0.5) {
    if (!this.items.length) return Promise.resolve();
    this._activate();
    return this._opacity.start(1, this.reducedMotion ? 0 : duration, easeOutCubic);
  }

  /**
   * Extinction des noms.
   * @param {number} [duration]
   * @returns {Promise<void>}
   */
  hide(duration = 0.3) {
    return this._opacity.start(0, this.reducedMotion ? 0 : duration, easeOutCubic);
  }

  /**
   * Types visibles (comme Galaxy.setTypeFilter). null : tous.
   * @param {string[] | null} types
   */
  setTypeFilter(types) {
    const wanted = Array.isArray(types) ? new Set(types) : null;
    this._types = ['pdf', 'docx', 'txt'].map((t) => (!wanted || wanted.has(t) ? 1 : 0));
  }

  /**
   * Met en avant le nom d'un document (les autres s'atténuent). null : aucun.
   * @param {number | null} documentId
   */
  focus(documentId) {
    this._focusId = documentId;
  }

  /** Retire les noms (le matériau est gardé). */
  clear() {
    this._clearItems();
    this._opacity.set(0);
    this._deactivate();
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
    _origin.set(0, 0, 0);
    if (space) _origin.setFromMatrixPosition(space.matrixWorld);
    _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    camera.updateMatrixWorld();
    const width = Math.max(1, this.viewport.width);
    const height = Math.max(1, this.viewport.height);
    const opacity = this._opacity.value;
    const k = this.reducedMotion || dt <= 0 ? 1 : approach(dt, 8);
    const items = this.items;
    const depths = this._depths;

    // 1. Pose de chaque nom (face à la caméra, taille d'écran constante) et profondeur.
    for (let i = 0; i < items.length; i++) {
      const { text, local } = items[i];
      _world.copy(local);
      if (space) _world.applyMatrix4(space.matrixWorld);
      const depth = Math.max(0.1, _world.distanceTo(camera.position));
      depths[i] = depth;
      const perPx = visibleHeight(camera, depth) / height;
      text.position.copy(_world).addScaledVector(_up, LIFT_PX * perPx);
      text.quaternion.copy(camera.quaternion);
      text.scale.setScalar(TEXT_PX * perPx);
    }

    // 2. Désencombrement : du document mis en avant, puis du plus proche au plus lointain.
    const order = this._order;
    order.sort(this._byDepth);
    // Le document mis en avant passe en tête (décalage sur place, sans allocation).
    if (this._focusId !== null) {
      let at = -1;
      for (let r = 0; r < order.length; r++) {
        if (items[order[r]].id === this._focusId) {
          at = r;
          break;
        }
      }
      if (at > 0) {
        const focused = order[at];
        for (let r = at; r > 0; r--) order[r] = order[r - 1];
        order[0] = focused;
      }
    }
    const rects = this._rects;
    let placed = 0;
    for (const i of order) {
      const item = items[i];
      const { text } = item;
      // Face cachée de la galaxie : le nom s'efface (il passerait sur ceux de devant). Le document mis en
      // avant reste lisible, même vu depuis l'intérieur de la galaxie (caméra centrée sur lui).
      const focused = this._focusId === item.id;
      _outward.copy(text.position).sub(_origin).normalize();
      _toCamera.copy(camera.position).sub(text.position).normalize();
      const facing = focused ? 1 : smoothstep(-0.15, 0.25, _outward.dot(_toCamera));
      const focus = this._focusId === null || focused ? 1 : 0.2;
      let target = this._types[item.type] * focus * facing;
      if (target > 0.05) {
        _ndc.copy(text.position).project(camera);
        if (_ndc.z > 1) target = 0;
        else {
          const x = ((_ndc.x + 1) / 2) * width;
          const y = ((1 - _ndc.y) / 2) * height;
          const bounds = /** @type {any} */ (text).textRenderInfo?.blockBounds;
          const w = (bounds ? bounds[2] - bounds[0] : item.chars * CHAR_WIDTH) * TEXT_PX + GAP_PX;
          const x0 = x - w / 2;
          const x1 = x + w / 2;
          const y0 = y - TEXT_PX - GAP_PX;
          const y1 = y + GAP_PX;
          let free = true;
          for (let r = 0; r < placed && free; r++) {
            const o = r * 4;
            free = x1 < rects[o] || x0 > rects[o + 2] || y1 < rects[o + 1] || y0 > rects[o + 3];
          }
          if (free) {
            const o = placed * 4;
            rects[o] = x0;
            rects[o + 1] = y0;
            rects[o + 2] = x1;
            rects[o + 3] = y1;
            placed++;
          } else target = 0;
        }
      }
      // Transitions lissées : un nom qui cède sa place s'efface sans clignoter.
      item.weight += (target - item.weight) * k;
      const near = Math.min(1, Math.max(0, 1 - (depths[i] - NEAR) / (FAR - NEAR)));
      const alpha = opacity * item.weight * (0.25 + 0.75 * near);
      text.fillOpacity = alpha;
      // Membre caché : troika l'écrase (rectangle de découpe nul), ses glyphes ne coûtent rien.
      text.visible = alpha > 0.01;
    }
    if (opacity <= 0.001 && !this._opacity.active) this._deactivate();
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    if (!this.enabled) this.clear();
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
  }

  dispose() {
    this.clear();
    this.batch.dispose();
    this.material.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  _clearItems() {
    for (const { text } of this.items) {
      this.batch.remove(text);
      text.dispose();
    }
    this.items = [];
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
