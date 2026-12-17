/**
 * Page de la source en 3D (M6, THE_PLAN §6) : une page se déplie depuis l'étoile du passage.
 * - PDF : PDF.js (chargé à la demande, morceau séparé) rend la page qui contient le passage, surligné ;
 *   page introuvable ou fichier illisible : carte typographiée « page non localisée ».
 * - DOCX et TXT : page typographiée à partir du texte du passage (polices du site).
 *
 * Un seul maillage (un appel de dessin), invisible quand la page est fermée. La texture est libérée à la
 * fermeture. Il n'existe pas de mode sans 3D ici : le panneau HTML de la source (texte, document,
 * position, lien « Ouvrir le document ») est l'affaire de l'interface et marche sans ce module.
 *
 * La page suit la caméra (posée devant elle une fois dépliée) : la séquence peut rapprocher la caméra de
 * l'étoile (cameraRig.focusOn) pendant le dépliage.
 *
 * Paramètres animables : unfold (dépliage), opacity (0 à 1), highlight (intensité du surlignage du passage,
 * 0 à 1 ; 1 par défaut) et offsetX. Le surlignage est un masque à part (rectangles du passage, au quart de
 * la résolution de la page), pas peint dans la page : son intensité s'anime sans redessiner la texture.
 */
import {
  CanvasTexture,
  Color,
  DoubleSide,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import vertexShader from '../shaders/page.vert.glsl';
import fragmentShader from '../shaders/page.frag.glsl';
import { PALETTE } from '../world/palette.js';
import { visibleHeight } from '../world/screen.js';
import { typesetPage } from './page-canvas.js';
import { stripEllipsis } from './pdf-text.js';
import { easeInOutCubic, easeOutCubic, Ramp } from './ramp.js';

/** Largeur du canvas de la page, par niveau (mémoire : ≈ 1024 × 1448 × 4 octets en haute). */
export const PAGE_WIDTH_PX = Object.freeze({ ultra: 1400, haute: 1024, basse: 768 });
/** Largeur du masque du surlignage (pixels) : quatre fois moins que la page, filtré linéairement. */
const MASK_WIDTH = 256;
/** Teinte du surlignage (multipliée à la page) : ambre clair, comme un surligneur. */
const HIGHLIGHT_TINT = '#FFDEA8';
/** Distance de la page dépliée devant la caméra, et part de la hauteur visible qu'elle occupe. */
const DEPTH = 2.4;
const FILL = 0.8;
const UNFOLD = 0.7;
const FOLD = 0.45;
export const NOT_LOCATED = 'Page non localisée dans le PDF : voici le passage.';

const _rest = new Vector3();
const _forward = new Vector3();
const _right = new Vector3();
const _quat = new Quaternion();

/**
 * @typedef {object} SourceInput
 * @property {'pdf' | 'docx' | 'txt' | string} type
 * @property {string} [fileUrl] URL du fichier sur notre domaine (file.php?doc=ID) ; PDF seulement
 * @property {Uint8Array | ArrayBuffer} [data] contenu du PDF déjà chargé (fx-lab, tests)
 * @property {string} text texte du passage (source.php), ou à défaut l'extrait de retrieval
 * @property {string} [title] titre du document
 * @property {number | null} [position] rang du passage dans le document
 */

export class PdfPage {
  /**
   * @param {{quality: string, reducedMotion?: boolean, camera?: import('three').PerspectiveCamera,
   *   renderer?: import('three').WebGLRenderer, viewport?: import('../world/screen.js').Viewport}} ctx
   */
  constructor(ctx) {
    this.quality = ctx.quality;
    this.reducedMotion = Boolean(ctx.reducedMotion);
    this.camera = ctx.camera ?? null;
    this.renderer = ctx.renderer ?? null;
    this.viewport = ctx.viewport ?? null;
    /** Décalage horizontal de la page dépliée, en part de la demi-largeur visible (-1 à 1). Animable. */
    this.offsetX = 0;
    this._active = false;
    this._token = 0;
    this._aspect = 1 / Math.SQRT2;
    this._unfold = new Ramp(0);
    this._opacity = new Ramp(0);
    this._highlight = 1;
    this._highlightCount = 0;
    this._star = new Vector3();
    /** @type {CanvasTexture | null} */
    this.texture = null;
    /** @type {CanvasTexture | null} masque du surlignage (null : rien à surligner) */
    this.mask = null;
    /** @type {{located: boolean, page: number | null} | null} */
    this.result = null;
    this._renderModule = null;

    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uMap: { value: null },
        uMask: { value: null },
        uOpacity: { value: 0 },
        uUnfold: { value: 0 },
        uBrightness: { value: 0.56 },
        uHighlight: { value: 1 },
        uHighlightColor: { value: new Color(HIGHLIGHT_TINT) },
        uEdgeColor: { value: new Color(PALETTE.answer) },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    this.object3d = new Mesh(new PlaneGeometry(1, 1, 1, 16), this.material);
    this.object3d.name = 'PdfPage';
    this.object3d.frustumCulled = false;
    this.object3d.visible = false;
    this.object3d.renderOrder = 6;
  }

  // --- Paramètres animables ---

  /** Vrai tant qu'une page est affichée (ou se replie). */
  get active() {
    return this._active;
  }

  /** Dépliage, 0 (sur l'étoile) à 1 (page à plat devant la caméra). */
  get unfold() {
    return this._unfold.value;
  }
  set unfold(value) {
    this._unfold.set(value);
  }

  /** Vrai entre open() et la fin de close(). */
  get isOpen() {
    return this._active && this.texture !== null;
  }

  /**
   * Opacité de la page, 0 à 1. open() la fait passer de 0 à 1 et close() de 1 à 0 ; une affectation
   * arrête ces fondus. Sans page ouverte, rien n'est dessiné.
   */
  get opacity() {
    return this._opacity.value;
  }
  set opacity(value) {
    this._opacity.set(Math.max(0, Math.min(1, value)));
    this.material.uniforms.uOpacity.value = this._opacity.value;
  }

  /**
   * Intensité du surlignage du passage, 0 (page nue) à 1 (surligné, valeur par défaut). Gardée d'une
   * ouverture à l'autre : une séquence qui veut l'allumer la met à 0 avant le dépliage.
   */
  get highlight() {
    return this._highlight;
  }
  set highlight(value) {
    this._highlight = Math.max(0, Math.min(1, value));
    this.material.uniforms.uHighlight.value = this._highlight;
  }

  /** Nombre de rectangles du passage surlignés sur la page ouverte. */
  get highlightCount() {
    return this._highlightCount;
  }

  // --- API publique ---

  /**
   * Ouvre la source : prépare la page (PDF rendu, ou page typographiée), puis la déplie depuis l'étoile.
   * Une ouverture en cours est abandonnée au profit de la nouvelle.
   * @param {SourceInput} source
   * @param {Vector3} [fromStar] position de l'étoile (monde) ; défaut : devant la caméra
   * @returns {Promise<{located: boolean, page: number | null}>} located : passage trouvé dans le PDF (faux
   *   pour DOCX, TXT et la carte de repli) ; page : numéro de page (1 pour la première), sinon null
   */
  async open(source, fromStar) {
    const token = ++this._token;
    this._release();
    if (fromStar) this._star.copy(fromStar);
    else if (this.camera) this._star.copy(this._restPosition(_rest));

    const text = stripEllipsis(source?.text ?? '');
    const type = typeof source?.type === 'string' ? source.type : 'txt';
    const width = PAGE_WIDTH_PX[this.quality] ?? PAGE_WIDTH_PX.haute;
    /** @type {HTMLCanvasElement | null} */
    let canvas = null;
    let result = { located: false, page: null };
    /** @type {Array<[number, number, number, number]>} */
    let highlights = [];

    if (type === 'pdf' && (source.fileUrl || source.data)) {
      try {
        this._renderModule ??= await import('./pdf-render.js');
        if (token !== this._token) return { located: false, page: null };
        const found = await this._renderModule.renderPassagePage({
          url: source.fileUrl,
          data: source.data,
          text,
          width,
        });
        if (found) {
          canvas = found.canvas;
          highlights = Array.isArray(found.highlights) ? found.highlights : [];
          result = { located: true, page: found.page };
        }
      } catch {
        // Fichier absent, PDF illisible ou protégé : carte de repli ci-dessous.
      }
    }
    if (token !== this._token) return { located: false, page: null };
    canvas ??= await typesetPage({
      title: source?.title ?? '',
      type,
      position: source?.position ?? null,
      text: text || '…',
      notice: type === 'pdf' ? NOT_LOCATED : null,
      width,
      highlights,
    });
    if (token !== this._token) return { located: false, page: null };

    this._setCanvas(canvas, highlights);
    this.result = result;
    this._activate();
    this._opacity.set(0);
    this._unfold.set(this.reducedMotion ? 1 : 0);
    const duration = this.reducedMotion ? 0.15 : UNFOLD;
    this._opacity.start(1, this.reducedMotion ? duration : duration * 0.4, easeOutCubic);
    await this._unfold.start(1, this.reducedMotion ? 0 : duration, easeOutCubic);
    return result;
  }

  /**
   * Replie la page vers son étoile, puis libère la texture.
   * @returns {Promise<void>}
   */
  async close() {
    const token = ++this._token;
    if (!this._active) return;
    const duration = this.reducedMotion ? 0.15 : FOLD;
    const fade = this._opacity.start(0, duration, easeInOutCubic);
    // Mouvement réduit : simple fondu, la page ne revole pas vers l'étoile.
    await (this.reducedMotion ? fade : Promise.all([fade, this._unfold.start(0, duration, easeInOutCubic)]));
    if (token !== this._token) return;
    this._release();
  }

  /** Ferme sans transition (annulation, changement de page). */
  reset() {
    this._token++;
    this._release();
  }

  // --- Cycle de vie ---

  /** @param {import('../world/screen.js').Viewport} viewport */
  setViewport(viewport) {
    this.viewport = viewport;
  }

  /** @param {number} dt */
  update(dt) {
    if (!this._active) return;
    this._unfold.step(dt);
    this._opacity.step(dt);
    const camera = this.camera;
    if (!camera) return;
    const k = this._unfold.value;
    const o = this.object3d;

    this._restPosition(_rest);
    o.position.copy(this._star).lerp(_rest, easeInOutCubic(k));
    o.quaternion.copy(camera.quaternion);

    const height = FILL * visibleHeight(camera, DEPTH);
    const maxWidth = 0.92 * height * (camera.aspect / FILL);
    const pageWidth = Math.min(height * this._aspect, maxWidth);
    const pageHeight = pageWidth / this._aspect;
    const grow = 0.05 + 0.95 * k;
    o.scale.set(pageWidth * grow, pageHeight, 1);

    const u = this.material.uniforms;
    u.uUnfold.value = k;
    u.uOpacity.value = this._opacity.value;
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
    this._renderModule?.releasePdf();
    this.object3d.geometry.dispose();
    this.material.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  /**
   * Pose de la page dépliée : devant la caméra, décalée de offsetX.
   * @param {Vector3} target
   */
  _restPosition(target) {
    const camera = this.camera;
    camera.updateMatrixWorld();
    camera.getWorldDirection(_forward);
    _right.set(1, 0, 0).applyQuaternion(camera.getWorldQuaternion(_quat));
    const halfWidth = (visibleHeight(camera, DEPTH) * camera.aspect) / 2;
    return target
      .copy(camera.position)
      .addScaledVector(_forward, DEPTH)
      .addScaledVector(_right, this.offsetX * halfWidth);
  }

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Array<[number, number, number, number]>} [highlights] rectangles du passage
   */
  _setCanvas(canvas, highlights = []) {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    // Page vue à peu près à l'échelle 1 : pas de mipmaps (texte plus net, un tiers de mémoire en moins).
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    const max = this.renderer?.capabilities?.getMaxAnisotropy?.() ?? 1;
    texture.anisotropy = Math.min(8, max);
    this.texture = texture;
    this._aspect = canvas.width / Math.max(1, canvas.height);
    this.material.uniforms.uMap.value = texture;
    this.mask = createMask(highlights, this._aspect);
    this._highlightCount = this.mask ? highlights.length : 0;
    this.material.uniforms.uMask.value = this.mask;
  }

  _release() {
    this._unfold.set(0);
    this._opacity.set(0);
    if (this.texture) {
      this.material.uniforms.uMap.value = null;
      this.texture.dispose();
      // Le canvas n'est plus référencé : le navigateur libère sa mémoire.
      this.texture = null;
    }
    if (this.mask) {
      this.material.uniforms.uMask.value = null;
      this.mask.dispose();
      this.mask = null;
    }
    this._highlightCount = 0;
    this.result = null;
    this._active = false;
    this.object3d.visible = false;
  }

  _activate() {
    this._active = true;
    this.object3d.visible = true;
  }
}

/**
 * Masque du surlignage : rectangles blancs sur fond noir, au quart de la résolution de la page.
 * @param {Array<[number, number, number, number]>} rects fractions de la page, origine en haut à gauche
 * @param {number} aspect largeur / hauteur de la page
 * @returns {CanvasTexture | null} null s'il n'y a rien à surligner (le shader lit alors du noir)
 */
function createMask(rects, aspect) {
  if (!Array.isArray(rects) || rects.length === 0 || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = MASK_WIDTH;
  canvas.height = Math.max(1, Math.round(MASK_WIDTH / Math.max(0.1, aspect)));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  for (const r of rects) {
    if (!Array.isArray(r) || r.length < 4 || !r.every(Number.isFinite)) continue;
    const x = r[0] * canvas.width;
    const y = r[1] * canvas.height;
    ctx.fillRect(x, y, (r[2] - r[0]) * canvas.width, (r[3] - r[1]) * canvas.height);
  }
  const texture = new CanvasTexture(canvas);
  // Donnée, pas couleur : pas de conversion sRGB. Bords adoucis par le filtrage linéaire.
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  return texture;
}
