/**
 * Image faite de particules (documents de M4, M6 et de la page Documents, lettres de la question de M5).
 *
 * Principe : la source (un canvas : page rendue, texte) est échantillonnée en grille ; chaque case devient
 * une particule qui prend la couleur de son pixel. Chaque particule a deux places : sa case dans l'image
 * (un plan face à la caméra, posé à l'écran ou dans le monde) et une cible (points d'un globe, de l'orbe,
 * étoiles d'un document). Une seule valeur, `morph` (0 : image, 1 : cible), fait passer de l'une à l'autre.
 * Elle est tenue par un ressort (world/spring.js : élan, léger dépassement, repos), et chaque particule la
 * lit avec son propre retard : la matière coule en vague à travers l'image. Sur la cible, chaque particule
 * oscille doucement (phase et vitesse propres). Quand l'image est posée, la page nette (le canvas lui-même)
 * apparaît en fondu par-dessus, lue de la même façon : seule la netteté change.
 *
 * Page posée (rest « paper », défaut d'une page) : un vrai document de studio. En vol, chaque particule est
 * de la lumière (mélange additif : crème pâle pour le papier, or pour l'encre) ; la page se forme d'abord en
 * lumière, puis se révèle en papier par une vague nette (DEVELOP après l'arrivée) : chaque particule devient
 * un carré opaque à la taille de sa case, papier crème, encre sombre (bichromie chaude d'après la quantité
 * d'encre). Au départ, elle redevient lumière avant de bouger, avec un surcroît d'éclat (FLASH). La page
 * posée est opaque (l'orbe ne se voit plus à travers), la page nette y ajoute un bord net, une ombre portée
 * douce et un halo chaud très léger qui la détachent de l'orbe. Une seule
 * technique pour les deux états : mélange prémultiplié (ONE, ONE_MINUS_SRC_ALPHA), où la couleur s'ajoute et
 * l'alpha masque ; une particule en vol a un alpha nul (additif), une particule posée un alpha plein.
 * Rest « light » (défaut des lettres, skipBlank) : la page posée reste de la lumière, comme en vol.
 * Rendu en vol (look) : « light » (défaut) : l'encre devient lumière chaude (rampe du monde) ; aucune teinte
 * froide. « paper » : couleurs réelles de la page, assombries (rest « light » seulement).
 *
 * Deux appels de dessin au plus : un `Points` (toutes les particules) et un plan (la page nette, seulement
 * quand elle est visible). Dessinés après tous les autres objets du monde (ordre 11 et 12, étiquettes
 * comprises) : posée, la page est au premier plan. Aucune écoute du DOM : World transmet le pointeur.
 *
 * Qualité : colonnes par niveau (COLUMNS : 260 ultra, 200 haute, 120 basse), pas de pointeur en basse.
 * Mouvement réduit : pas de vol ; formImage() et formTargets() font un fondu (≤ 200 ms) et posent les
 * particules à leur place d'arrivée ; pas de turbulence ni de pointeur.
 *
 * API animable par les séquences : morph, opacity, turbulence, highlight (accesseurs), et les méthodes
 * formImage(), formTargets(), showCrisp(), highlightRect(). Les séquences ne touchent jamais aux uniforms.
 *
 * Temps : update(dt) avance le ressort avec le dt réel ; une image figée (World.freezeAt, grand dt) pose
 * tout à l'arrivée. Pour une capture à un instant précis : advance(t) (pas fixes de 1/60 s, même état à
 * chaque fois), puis `paused = true` (le temps de l'objet ne bouge plus, l'image figée le garde).
 */
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CustomBlending,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import vertexShader from '../shaders/particle-image.vert.glsl';
import fragmentShader from '../shaders/particle-image.frag.glsl';
import crispVertexShader from '../shaders/page-crisp.vert.glsl';
import crispFragmentShader from '../shaders/page-crisp.frag.glsl';
import { lightToWorld, warmRampColors } from '../world/light.js';
import { PALETTE } from '../world/palette.js';
import { screenToWorld, visibleHeight } from '../world/screen.js';
import { createSpring, JUMP_DT, SPRING_PRESETS } from '../world/spring.js';
import { assignTargets, buildGrid, gridSize, waveReach } from './particle-grid.js';
import { PointerSpring } from './pointer-spring.js';
import { approach, easeOutCubic, linear, Ramp } from './ramp.js';

/** Colonnes de la grille par niveau (lignes selon le rapport de l'image). */
export const COLUMNS = Object.freeze({ ultra: 260, haute: 200, basse: 120, repli: 0 });
/**
 * Historique du ressort lu par le shader : 64 valeurs, une toutes les 1/60 s (1,05 s de retard au plus :
 * vague, puis révélation du papier).
 */
export const HISTORY_LENGTH = 64;
export const HISTORY_STEP = 1 / 60;
const RING_LENGTH = 80;
/** Vague par défaut : depuis le haut de l'image, 0,6 s du premier au dernier départ, 30 % de hasard. */
const DEFAULT_WAVE = Object.freeze({ origin: [0.5, 0], spread: 0.6, jitter: 0.3 });
/** Réglages de rendu. */
const LOOK = Object.freeze({
  light: 0,
  paper: 1,
});
/** État posé : lumière (lettres) ou papier opaque (pages). */
const REST = Object.freeze({
  light: 0,
  paper: 1,
});
/**
 * Papier posé (valeurs sRGB, converties en linéaire par Color ; `level` : facteur linéaire). Le papier crème
 * reste sous le seuil du bloom (luminance 0,84) : la page ne bave pas, l'encre garde son contraste.
 */
const PAPER = Object.freeze({
  paper: { color: '#FFF3DD', level: 0.88 },
  ink: { color: '#2A2018', level: 1 },
  mark: { color: '#FFD27F', level: 0.95 },
  /** Lumière en vol : papier crème pâle, encre or (visibles sur le fond noir, et distinctes). */
  flightPaper: { color: '#FFEBD0', level: 0.45 },
  flightInk: { color: '#FFC56E', level: 0.9 },
});
/** Part du trajet (morph) sur laquelle une particule devient papier en se posant. */
const LAND_SPAN = 0.06;
/** Retard du papier sur l'arrivée d'une particule (s) : la page se forme en lumière, puis se révèle. */
const DEVELOP = 0.12;
/** Part du trajet sur laquelle une particule qui part redevient lumière (avant de bouger à l'écran). */
const LIFT_SPAN = 0.015;
/** Surcroît d'éclat du papier qui part (il s'apaise sur le premier tiers du trajet). */
const FLASH = 0.6;
/** Côté maximal d'une case de papier posée (px CSS). */
const MAX_LAND = 14;
/**
 * Opacité au-delà de laquelle le papier posé masque entièrement l'orbe : une respiration (M4, 0,86 à 1) ne
 * le rend pas transparent ; un fondu l'assombrit un peu avant de l'effacer.
 */
const OCCLUSION_FULL = 0.85;
/** Ombre portée de la page nette (largeurs de page) : décalage x, y (vers le bas), étendue, opacité. */
const SHADOW = Object.freeze([0.012, -0.02, 0.1, 0.72]);
/** Halo chaud autour de la page nette : couleur sRGB, éclat (linéaire), étendue (largeurs de page). */
const HALO = Object.freeze({ color: '#FFC56E', level: 0.025, size: 0.05 });
/** Marge du plan de la page nette autour de la page (ombre et halo), en largeurs de page. */
const CRISP_MARGIN = 0.14;
/**
 * Mélange prémultiplié commun aux particules et à la page nette : la couleur s'ajoute, l'alpha masque.
 * Alpha nul : additif (lumière) ; alpha plein : opaque (papier).
 */
const PREMULTIPLIED = Object.freeze({
  transparent: true,
  depthWrite: false,
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
});

const INK_FLOOR = 0.06;
const INK_FULL = 0.72;
const PAPER_GLOW = 0.014;
const PAPER_DIM = 0.42;
/** Éclat global (rendu lumière) : l'encre franche reste sous le seuil du bloom (0,84). */
const GAIN = Object.freeze({ ultra: 0.78, haute: 0.9, basse: 1.05 });
/** Part de la page nette qui remplace les particules quand elle est visible (rendu lumière). */
const CRISP_COVER = 1;
/** Papier : page nette à partir de laquelle les particules (cachées dessous) ne sont plus dessinées. */
const CRISP_HIDE = 0.985;
/** Page nette : énergie un peu plus basse que les particules (elle couvre toute la case, pas un disque). */
const CRISP_GAIN = 0.82;
/** Montée et descente de la page nette (taux d'approche exponentielle). */
const CRISP_IN = 4;
const CRISP_OUT = 22;
/** Fondu du mouvement réduit (s, chaque moitié). */
const REDUCED_FADE = 0.09;
/** Teinte du surlignage d'un passage (ambre clair). */
const HIGHLIGHT_TINT = '#FFB45E';
/** Pointeur : rayon angulaire (radians, environ 60 px à 900 px de haut). */
const POINTER_ANGLE = 0.05;

const _center = new Vector3();
const _scale = new Vector3();
const _quat = new Quaternion();

/**
 * @typedef {object} SpringConfig
 * @property {number} [stiffness]
 * @property {number} [damping]
 * @property {number} [mass]
 * @property {number} [velocity] élan de départ (unités de morph par seconde)
 */

/**
 * @typedef {object} TargetOptions
 * @property {import('three').Object3D | null} [space] repère des cibles (galaxy.object3d : elles suivent sa
 *   rotation) ; null : monde
 * @property {'index' | 'reading'} [assign] répartition (particle-grid.js, assignTargets)
 * @property {number} [jitter] petit nuage autour de chaque cible (unités des cibles)
 * @property {boolean} [light] éclairer les grains posés comme l'orbe (normale depuis `center`)
 * @property {ArrayLike<number>} [center] centre de la cible dans son repère (défaut : origine)
 * @property {'keep' | 'fade'} [arrival] fade : les particules s'éteignent en arrivant (les étoiles du
 *   document prennent le relais) ; keep : elles restent (globe)
 * @property {number} [size] diamètre des grains posés (px CSS, défaut 1,1)
 * @property {number} [glow] éclat du papier sur la cible (0 à 1, défaut 0,22)
 * @property {number} [gain] éclat de tous les grains posés (défaut 1 ; moins pour beaucoup de grains sur une
 *   petite cible, comme une sonde)
 * @property {number} [wobble] amplitude de la turbulence (unités du monde, défaut 0,03)
 */

export class ParticleImage {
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
    /** Vrai : le temps de l'objet n'avance plus (fx-lab : image figée à un instant simulé). */
    this.paused = false;

    this._active = false;
    this._count = 0;
    this._columns = 0;
    this._rows = 0;
    this._aspect = 1;
    /** @type {HTMLCanvasElement | null} */
    this._source = null;
    /**
     * @type {{columns: number | null, look: 'light' | 'paper', rest: 'light' | 'paper' | null,
     *   skipBlank: boolean} | null}
     */
    this._sourceOptions = null;
    /** @type {{points: ArrayLike<number> | null, options: TargetOptions} | null} */
    this._targets = null;
    /** @type {import('three').Object3D | null} */
    this._space = null;
    this._targetCenter = new Vector3();
    this._imageMatrix = new Matrix4();
    /** @type {{rect: {left: number, top: number, width: number, height: number}, depth: number} | null} */
    this._follow = null;
    this._opacity = 1;
    this._turbulence = 1;
    this._time = 0;
    this._showCrisp = false;
    this._crisp = 0;
    this._restTime = 0;
    this._fade = new Ramp(1);
    this._highlight = new Ramp(0);
    this._wave = {
      origin: [...DEFAULT_WAVE.origin],
      spread: DEFAULT_WAVE.spread,
      jitter: DEFAULT_WAVE.jitter,
    };
    /** @type {Array<{goal: number, resolve: (reached: boolean) => void}>} */
    this._waiters = [];
    this._spring = createSpring({ value: 0 });
    this._ring = new Float32Array(RING_LENGTH);
    this._ringHead = 0;
    this._ringAcc = 0;
    this._pointer = new PointerSpring();
    /** Point d'ancrage du pointeur (centre de l'image). */
    this._anchor = new Object3D();
    /** Largeur de l'image dans le monde. */
    this._width = 1;
    /** Mouvement réduit : arrivée visée pendant le fondu (posée quand l'image est éteinte), sinon null. */
    this._swapGoal = /** @type {number | null} */ (null);

    const history = new Float32Array(HISTORY_LENGTH);
    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uImageMatrix: { value: this._imageMatrix },
        uTargetMatrix: { value: new Matrix4() },
        uHistory: { value: history },
        uHistoryStep: { value: HISTORY_STEP },
        uAspect: { value: 1 },
        uWave: { value: [0.5, 0, DEFAULT_WAVE.spread, DEFAULT_WAVE.jitter] },
        uWaveReach: { value: 1 },
        uTime: { value: 0 },
        uTurbulence: { value: 1 },
        uTurbulenceAmp: { value: 0.03 },
        uSwirl: { value: 0.12 },
        uOpacity: { value: 1 },
        uParticleAlpha: { value: 1 },
        uCellWorld: { value: 0.01 },
        uCellFill: { value: 1.05 },
        uMaxCell: { value: 3.2 },
        uTargetSize: { value: 1.1 },
        uPointScale: { value: 989 },
        uPixelRatio: { value: 1 },
        uGain: { value: GAIN.haute },
        uTargetGlow: { value: 0.22 },
        uTargetGain: { value: 1 },
        uTargetLight: { value: 0 },
        uTargetCenter: { value: new Vector3() },
        uArrivalFade: { value: 0 },
        uPointer: { value: new Vector3() },
        uPointerStrength: { value: 0 },
        uPointerAngle: { value: POINTER_ANGLE },
        uRects: { value: new Float32Array(32) },
        uRectCount: { value: 0 },
        uHighlight: { value: 0 },
        uHighlightColor: { value: new Color(HIGHLIGHT_TINT) },
        uAlert: { value: 0 },
        uAlertColor: { value: new Color(PALETTE.alert) },
        uLightDir: { value: new Vector3(0, 1, 0) },
        uRamp: { value: warmRampColors() },
        uLook: { value: LOOK.light },
        uInkFloor: { value: INK_FLOOR },
        uInkFull: { value: INK_FULL },
        uPaperGlow: { value: PAPER_GLOW },
        uPaperDim: { value: PAPER_DIM },
        uRest: { value: REST.light },
        uPaperColor: { value: paperColor(PAPER.paper) },
        uInkColor: { value: paperColor(PAPER.ink) },
        uMarkColor: { value: paperColor(PAPER.mark) },
        uFlightPaper: { value: paperColor(PAPER.flightPaper) },
        uFlightInk: { value: paperColor(PAPER.flightInk) },
        uLandSpan: { value: LAND_SPAN },
        uDevelop: { value: DEVELOP },
        uLiftSpan: { value: LIFT_SPAN },
        uDepart: { value: 0 },
        uFlash: { value: FLASH },
        uOcclusion: { value: 1 },
        uMaxLand: { value: MAX_LAND },
      },
      ...PREMULTIPLIED,
    });
    this.points = new Points(new BufferGeometry(), this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 11;
    this.points.name = 'ParticleImage.points';

    const u = this.material.uniforms;
    this.crispMaterial = new ShaderMaterial({
      vertexShader: crispVertexShader,
      fragmentShader: crispFragmentShader,
      uniforms: {
        uMap: { value: null },
        uOpacity: { value: 0 },
        uGain: { value: GAIN.haute * CRISP_GAIN },
        uShadow: { value: [...SHADOW] },
        uHaloColor: { value: paperColor(HALO) },
        uHaloSize: { value: HALO.size },
        // Partagés avec les particules : mêmes objets, une seule mise à jour.
        uAspect: u.uAspect,
        uOcclusion: u.uOcclusion,
        uRects: u.uRects,
        uRectCount: u.uRectCount,
        uHighlight: u.uHighlight,
        uHighlightColor: u.uHighlightColor,
        uRamp: u.uRamp,
        uLightDir: u.uLightDir,
        uLook: u.uLook,
        uInkFloor: u.uInkFloor,
        uInkFull: u.uInkFull,
        uPaperGlow: u.uPaperGlow,
        uPaperDim: u.uPaperDim,
        uRest: u.uRest,
        uPaperColor: u.uPaperColor,
        uInkColor: u.uInkColor,
        uMarkColor: u.uMarkColor,
        uFlightPaper: u.uFlightPaper,
        uFlightInk: u.uFlightInk,
      },
      ...PREMULTIPLIED,
    });
    this.crisp = new Mesh(crispGeometry(1), this.crispMaterial);
    this.crisp.matrixAutoUpdate = false;
    this.crisp.frustumCulled = false;
    this.crisp.renderOrder = 12;
    this.crisp.visible = false;
    this.crisp.name = 'ParticleImage.crisp';
    /** @type {CanvasTexture | null} */
    this.texture = null;

    this.object3d = new Group();
    this.object3d.name = 'ParticleImage';
    this.object3d.add(this.points, this.crisp);
    this.object3d.visible = false;
    this._applyQuality();
  }

  // --- État ---

  /** Vrai quand une source est posée (l'objet est dessiné). */
  get active() {
    return this._active;
  }

  /** Nombre de particules. */
  get count() {
    return this._count;
  }

  /** Colonnes et lignes de la grille courante. */
  get columns() {
    return this._columns;
  }

  get rows() {
    return this._rows;
  }

  /** Hauteur / largeur de l'image. */
  get aspect() {
    return this._aspect;
  }

  /** Vrai quand le ressort est au repos et que toutes les particules sont arrivées. */
  get settled() {
    return this._spring.settled && this._restTime >= this._wave.spread + HISTORY_STEP;
  }

  /** Ressort du morph (lecture : value, velocity, target, settled). */
  get spring() {
    return this._spring;
  }

  // --- Paramètres animables ---

  /**
   * Morph, 0 (image) à 1 (cible) ; pendant un formImage()/formTargets(), la valeur du ressort (elle dépasse
   * un peu les bornes pendant l'élan). Une affectation pose toutes les particules à cette valeur, sans
   * mouvement (le ressort s'arrête, la vague est effacée) : pour un pilotage image par image (scrub GSAP),
   * préférer cette propriété ; pour la matière, formImage() et formTargets().
   */
  get morph() {
    return this._spring.value;
  }
  set morph(value) {
    const v = Number.isFinite(value) ? value : 0;
    this._fail();
    this._jumpTo(v);
  }

  /** Opacité globale, 0 à 1. */
  get opacity() {
    return this._opacity;
  }
  set opacity(value) {
    this._opacity = clamp01(value);
  }

  /** Turbulence sur la cible, 0 (immobile) à 1 (défaut). Nulle en mouvement réduit. */
  get turbulence() {
    return this._turbulence;
  }
  set turbulence(value) {
    this._turbulence = Math.max(0, Number.isFinite(value) ? value : 0);
  }

  /** Intensité du surlignage des zones de highlightRect(), 0 à 1. Une affectation arrête son fondu. */
  get highlight() {
    return this._highlight.value;
  }
  set highlight(value) {
    this._highlight.set(clamp01(value));
  }

  /**
   * Erreur (M4 : dépôt refusé), 0 à 1 : les particules rougissent (rouge de panne de la palette) et la page
   * se froisse ; la page nette s'efface. Animable (GSAP) ; 0 par défaut.
   */
  get alert() {
    return this.material.uniforms.uAlert.value;
  }
  set alert(value) {
    this.material.uniforms.uAlert.value = clamp01(value);
  }

  /** Part de la page nette affichée (0 à 1), en lecture. */
  get crispness() {
    return this._crisp;
  }

  // --- API publique ---

  /**
   * Pose la source : la grille est échantillonnée (une particule par case, couleur de son pixel). Les cibles
   * déjà posées sont réparties sur les nouvelles particules ; le morph est remis à 0 (image).
   * @param {HTMLCanvasElement} canvas page rendue (papier clair, encre sombre) ou texte (même convention)
   * @param {{columns?: number, look?: 'light' | 'paper', rest?: 'light' | 'paper', skipBlank?: boolean}}
   *   [options] columns : défaut selon le niveau ; look : rendu en vol ; rest : état posé, papier opaque
   *   (défaut d'une page) ou lumière (défaut avec skipBlank) ; skipBlank : ne garder que l'encre (texte
   *   court), défaut faux (page)
   * @returns {{count: number, columns: number, rows: number}}
   */
  setSource(canvas, { columns, look = 'light', rest, skipBlank = false } = {}) {
    this._sourceOptions = {
      columns: Number.isFinite(columns) ? /** @type {number} */ (columns) : null,
      look,
      rest: rest === 'light' || rest === 'paper' ? rest : null,
      skipBlank,
    };
    this._source = canvas;
    const wanted = this._sourceOptions.columns ?? COLUMNS[this.quality] ?? COLUMNS.haute;
    const { columns: c, rows: r } = gridSize(canvas.width, canvas.height, wanted);
    const pixels = readPixels(canvas, c, r);
    const grid = buildGrid(pixels, c, r, { skipBlank });
    this._setGrid(grid);
    this.material.uniforms.uLook.value = LOOK[look] ?? LOOK.light;
    this.material.uniforms.uRest.value = REST[this._sourceOptions.rest ?? (skipBlank ? 'light' : 'paper')];
    this._setTexture(canvas);
    return { count: this._count, columns: this._columns, rows: this._rows };
  }

  /**
   * Pose une grille déjà calculée (tests, sources sans canvas).
   * @param {import('./particle-grid.js').Grid} grid
   * @param {{rest?: 'light' | 'paper'}} [options] état posé (défaut : lumière)
   */
  setGrid(grid, { rest = 'light' } = {}) {
    this._source = null;
    this._sourceOptions = null;
    this._setGrid(grid);
    this.material.uniforms.uRest.value = REST[rest] ?? REST.light;
  }

  /**
   * Place l'image dans un rectangle de l'écran (pixels CSS), à `depth` unités devant la caméra, face à
   * elle ; l'image garde ses proportions et tient dans le rectangle (centrée).
   * @param {{left: number, top: number, width: number, height: number}} rect
   * @param {number} [depth]
   * @param {{follow?: boolean}} [options] follow : suivre la caméra à chaque image (sinon, l'image reste à
   *   sa place dans le monde si la caméra bouge)
   */
  placeOnScreen(rect, depth = 5, { follow = false } = {}) {
    const r = {
      left: rect.left,
      top: rect.top,
      width: Math.max(1, rect.width),
      height: Math.max(1, rect.height),
    };
    this._follow = follow ? { rect: r, depth } : null;
    this._placeRect(r, depth);
  }

  /**
   * Place l'image dans le monde : centre, largeur (unités du monde), orientation (défaut : face caméra).
   * @param {Vector3} center
   * @param {number} width
   * @param {{quaternion?: Quaternion}} [options]
   */
  placeInWorld(center, width, { quaternion } = {}) {
    this._follow = null;
    const q = quaternion ?? this.camera?.quaternion ?? _quat.identity();
    this._compose(center, q, width);
  }

  /**
   * Cibles des particules. Sans cible (null), le morph ne déplace rien.
   * @param {Float32Array | ArrayLike<number> | null} points xyz dans le repère `space`
   * @param {TargetOptions} [options]
   */
  setTargets(points, options = {}) {
    this._targets = points ? { points, options: { ...options } } : null;
    this._space = points ? (options.space ?? null) : null;
    const u = this.material.uniforms;
    u.uTargetLight.value = options.light ? 1 : 0;
    u.uArrivalFade.value = options.arrival === 'fade' ? 1 : 0;
    u.uTargetSize.value = Number.isFinite(options.size) ? /** @type {number} */ (options.size) : 1.1;
    u.uTargetGlow.value = Number.isFinite(options.glow) ? /** @type {number} */ (options.glow) : 0.22;
    u.uTargetGain.value = Number.isFinite(options.gain) ? /** @type {number} */ (options.gain) : 1;
    u.uTurbulenceAmp.value = Number.isFinite(options.wobble) ? /** @type {number} */ (options.wobble) : 0.03;
    const c = options.center;
    this._targetCenter.set(c?.[0] ?? 0, c?.[1] ?? 0, c?.[2] ?? 0);
    this._writeTargets();
  }

  /**
   * Vague du morph : origine (u, v de 0 à 1, origine en haut à gauche de l'image), durée du premier au
   * dernier départ (s, 0,75 au plus), part du délai tirée au hasard (0 à 1).
   * @param {{origin?: [number, number], spread?: number, jitter?: number}} wave
   */
  setWave({ origin, spread, jitter } = {}) {
    if (origin && Number.isFinite(origin[0]) && Number.isFinite(origin[1])) {
      this._wave.origin = [clamp01(origin[0]), clamp01(origin[1])];
    }
    if (Number.isFinite(spread))
      this._wave.spread = Math.min(0.75, Math.max(0, /** @type {number} */ (spread)));
    if (Number.isFinite(jitter)) this._wave.jitter = clamp01(/** @type {number} */ (jitter));
    this._applyWave();
  }

  /**
   * Reforme l'image (morph vers 0) avec le ressort.
   * @param {SpringConfig} [spring] réglages du ressort ; défaut : SPRING_PRESETS.flow (long trajet)
   * @returns {Promise<boolean>} résolue quand toutes les particules sont posées (true), ou à
   *   l'interruption par un autre form*() ou une affectation de morph (false)
   */
  formImage(spring) {
    return this._form(0, spring);
  }

  /**
   * Envoie les particules sur leurs cibles (morph vers 1) avec le ressort.
   * @param {SpringConfig} [spring]
   * @returns {Promise<boolean>} comme formImage()
   */
  formTargets(spring) {
    return this._form(1, spring);
  }

  /**
   * Page nette par-dessus les particules quand l'image est posée (fondu d'environ 0,5 s ; elle s'efface
   * aussitôt que l'image se défait).
   * @param {boolean} show
   */
  showCrisp(show) {
    this._showCrisp = Boolean(show);
  }

  /**
   * Surligne des zones de la page (passage cité) : particules et page nette. Jusqu'à 8 rectangles.
   * @param {[number, number, number, number] | Array<[number, number, number, number]> | null} rects
   *   [x0, y0, x1, y1] en fraction de la page, origine en haut à gauche (format de pdf-render et
   *   page-canvas) ; null : efface
   * @param {{strength?: number, duration?: number}} [options] intensité visée (1) et durée du fondu (0,4 s)
   * @returns {Promise<void>}
   */
  highlightRect(rects, { strength = 1, duration = 0.4 } = {}) {
    const list = normalizeRects(rects);
    const u = this.material.uniforms;
    const out = u.uRects.value;
    out.fill(0);
    list.slice(0, 8).forEach((r, i) => out.set(r, i * 4));
    if (list.length === 0) return this._highlight.start(0, this.reducedMotion ? 0 : duration * 0.5, linear);
    u.uRectCount.value = Math.min(8, list.length);
    return this._highlight.start(clamp01(strength), this.reducedMotion ? 0 : duration, easeOutCubic);
  }

  /**
   * Avance le temps de l'objet de `seconds`, par pas fixes de 1/60 s (fx-lab et séquences déterministes :
   * l'état à un instant donné, sans dépendre de la cadence).
   * @param {number} seconds
   */
  advance(seconds) {
    let left = Math.max(0, seconds);
    while (left > 1e-9) {
      const h = Math.min(HISTORY_STEP, left);
      this._simulate(h);
      left -= h;
    }
    this._sync(0);
  }

  /**
   * Pointeur (coordonnées normalisées de l'image), transmis par World.
   * @param {number} ndcX
   * @param {number} ndcY
   * @param {boolean} inside faux au-dessus de l'interface ou hors de la fenêtre
   */
  setPointer(ndcX, ndcY, inside) {
    this._pointer.set(ndcX, ndcY, inside);
  }

  /**
   * Compile les deux shaders avant le premier effet (World.prepare) : une particule et le plan, rendus
   * visibles le temps de la compilation (three ne compile que les objets visibles).
   * @returns {Promise<void>}
   */
  async prepare() {
    const renderer = this.renderer;
    if (!renderer || !this.camera) return;
    const empty = this._count === 0;
    const geometry = this.points.geometry;
    if (empty) {
      const one = new BufferGeometry();
      one.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
      one.setAttribute('aColor', new BufferAttribute(new Uint8Array(4), 4, true));
      one.setAttribute('aSeed', new BufferAttribute(new Float32Array(1), 1));
      one.setAttribute('aTarget', new BufferAttribute(new Float32Array(3), 3));
      this.points.geometry = one;
    }
    const visible = [this.object3d.visible, this.points.visible, this.crisp.visible];
    this.object3d.visible = true;
    this.points.visible = true;
    this.crisp.visible = true;
    try {
      await renderer.compileAsync(this.object3d, this.camera, this.object3d.parent ?? undefined);
    } finally {
      [this.object3d.visible, this.points.visible, this.crisp.visible] = visible;
      if (empty) {
        this.points.geometry.dispose();
        this.points.geometry = geometry;
      }
    }
  }

  /** Retire la source (rien n'est dessiné) ; l'objet reste prêt pour une autre. */
  reset() {
    this._fail();
    this._release();
    this._targets = null;
    this._space = null;
    this._follow = null;
    this._showCrisp = false;
    this._crisp = 0;
    this._opacity = 1;
    this._turbulence = 1;
    this._highlight.set(0);
    this._fade.set(1);
    this.paused = false;
    this.material.uniforms.uRectCount.value = 0;
    this.material.uniforms.uAlert.value = 0;
    this._spring.jump(0);
    this._fillHistory(0);
    this._wave = {
      origin: [...DEFAULT_WAVE.origin],
      spread: DEFAULT_WAVE.spread,
      jitter: DEFAULT_WAVE.jitter,
    };
    this._applyWave();
  }

  // --- Cycle de vie ---

  /** @param {import('../world/screen.js').Viewport} viewport */
  setViewport(viewport) {
    this.viewport = viewport;
    const u = this.material.uniforms;
    u.uPixelRatio.value = viewport.pixelRatio;
    u.uPointScale.value = viewport.pointScale;
    if (this._follow) this._placeRect(this._follow.rect, this._follow.depth);
  }

  /**
   * @param {number} dt secondes (World.freezeAt passe un grand dt : le ressort se pose sur sa cible)
   * @param {number} [_t]
   */
  update(dt, _t) {
    if (!this._active) return;
    if (!this.paused) {
      if (dt >= JUMP_DT) this._settleNow();
      else if (dt > 0) this._simulate(dt);
    }
    this._sync(this.paused ? 0 : dt);
  }

  /** @param {string} level */
  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    this._applyQuality();
    // Nouvelle grille au nouveau niveau (colonnes par défaut seulement).
    if (this._source && this._sourceOptions && this._sourceOptions.columns === null) {
      const morph = this._spring.target;
      const options = this._sourceOptions;
      this.setSource(this._source, {
        look: options.look,
        rest: options.rest ?? undefined,
        skipBlank: options.skipBlank,
      });
      this.morph = morph;
    }
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
    if (reduced && !this._spring.settled) this.morph = this._spring.target;
  }

  dispose() {
    this._fail();
    this._spring.cancel();
    this._release();
    this.points.geometry.dispose();
    this.crisp.geometry.dispose();
    this.material.dispose();
    this.crispMaterial.dispose();
    this.object3d.removeFromParent();
  }

  // --- Interne ---

  /**
   * @param {number} goal 0 ou 1
   * @param {SpringConfig} [config]
   * @returns {Promise<boolean>}
   */
  _form(goal, config = {}) {
    if (!this._active) return Promise.resolve(false);
    this._fail();
    if (this.reducedMotion) {
      // Fondu ≤ 200 ms : extinction, pose à l'arrivée (dans _simulate), rallumage.
      this._swapGoal = goal;
      this._fade.start(0, REDUCED_FADE * this._fade.value, linear);
      return new Promise((resolve) => this._waiters.push({ goal, resolve }));
    }
    const spring = this._spring;
    spring.configure({ ...SPRING_PRESETS.flow, ...pickSpring(config) });
    spring.set(goal, Number.isFinite(config.velocity) ? { velocity: config.velocity } : {});
    this._restTime = 0;
    return new Promise((resolve) => this._waiters.push({ goal, resolve }));
  }

  /**
   * Temps de repos (s) après lequel la page est révélée : en papier, la vague de révélation suit l'arrivée
   * (part semée de la vague, puis DEVELOP) ; en lumière, l'arrivée suffit.
   */
  _developTime() {
    const { spread, jitter } = this._wave;
    const paper = this.material.uniforms.uRest.value === REST.paper;
    return spread + HISTORY_STEP + (paper ? spread * jitter + DEVELOP : 0);
  }

  /** Interrompt les attentes en cours (promesses résolues par false). */
  _fail() {
    if (this._swapGoal !== null) {
      // Fondu interrompu : l'image se rallume là où elle est.
      this._swapGoal = null;
      this._fade.start(1, REDUCED_FADE * (1 - this._fade.value), linear);
    }
    const waiting = this._waiters;
    this._waiters = [];
    for (const w of waiting) w.resolve(false);
  }

  /** @param {number} dt */
  _simulate(dt) {
    let left = dt;
    const spring = this._spring;
    while (left > 1e-9) {
      const h = Math.min(left, HISTORY_STEP - this._ringAcc);
      spring.step(h);
      this._ringAcc += h;
      left -= h;
      if (this._ringAcc >= HISTORY_STEP - 1e-9) {
        this._ringHead = (this._ringHead + 1) % RING_LENGTH;
        this._ring[this._ringHead] = spring.value;
        this._ringAcc = 0;
      }
    }
    this._time += dt;
    this._restTime = spring.settled ? this._restTime + dt : 0;
    this._fade.step(dt);
    if (this._swapGoal !== null && !this._fade.active) {
      // Mouvement réduit : image éteinte, les particules sont posées à l'arrivée, puis rallumées.
      this._jumpTo(this._swapGoal);
      this._swapGoal = null;
      this._fade.start(1, REDUCED_FADE, linear);
    }
    this._highlight.step(dt);
    // Page nette : quand l'image est posée, que plus aucune particule ne bouge et (papier) que la page
    // s'est révélée.
    const goal =
      this._showCrisp &&
      spring.target === 0 &&
      this.settled &&
      this._restTime >= this._developTime() &&
      this._swapGoal === null &&
      this.alert === 0
        ? 1
        : 0;
    this._crisp += (goal - this._crisp) * approach(dt, goal > this._crisp ? CRISP_IN : CRISP_OUT);
    if (this._crisp < 1e-3 && goal === 0) this._crisp = 0;
    this._resolveWaiters();
  }

  /** Image figée (grand dt) : ressort posé, toutes les particules arrivées, transitions terminées. */
  _settleNow() {
    const spring = this._spring;
    spring.step(JUMP_DT);
    this._fillHistory(spring.value);
    this._restTime = this._wave.spread + 1;
    if (this._swapGoal !== null) {
      this._jumpTo(this._swapGoal);
      this._swapGoal = null;
      this._fade.set(1);
    }
    this._fade.step(JUMP_DT);
    this._highlight.step(JUMP_DT);
    this._crisp = this._showCrisp && spring.target === 0 && this.alert === 0 ? 1 : 0;
    this._resolveWaiters();
  }

  /** Pose toutes les particules à `value`, sans mouvement. @param {number} value */
  _jumpTo(value) {
    this._spring.jump(value);
    this._fillHistory(value);
    this._restTime = this._wave.spread + 1;
  }

  _resolveWaiters() {
    if (this._waiters.length === 0 || !this.settled || this._swapGoal !== null || this._fade.active) return;
    const waiting = this._waiters;
    this._waiters = [];
    for (const w of waiting) w.resolve(w.goal === this._spring.target);
  }

  /** Uniforms et matrices de l'image courante. @param {number} dt */
  _sync(dt) {
    const u = this.material.uniforms;
    this._writeHistory(u.uHistory.value);
    if (this._follow && this.camera) this._placeRect(this._follow.rect, this._follow.depth);
    if (this._space) {
      this._space.updateWorldMatrix(true, false);
      u.uTargetMatrix.value.copy(this._space.matrixWorld);
    } else if (!this._targets) {
      u.uTargetMatrix.value.copy(this._imageMatrix);
    } else {
      u.uTargetMatrix.value.identity();
    }
    u.uTargetCenter.value.copy(this._targetCenter).applyMatrix4(u.uTargetMatrix.value);
    lightToWorld(this.camera, u.uLightDir.value);
    u.uTime.value = this._time;
    const calm = this.reducedMotion ? 0 : 1;
    u.uTurbulence.value = this._turbulence * calm;
    u.uSwirl.value = 0.12 * calm;
    const opacity = this._opacity * this._fade.value;
    u.uOpacity.value = opacity;
    u.uOcclusion.value = occlusionRatio(opacity);
    u.uHighlight.value = this._highlight.value;
    u.uDepart.value = this._spring.target > 0.5 ? 1 : 0;
    // Erreur : la page nette s'efface à mesure que la page rougit (les particules portent l'erreur).
    const crisp = this._crisp * (1 - Math.min(1, u.uAlert.value * 2));
    // Papier : les particules posées sont opaques ; la page nette, opaque aussi, se pose par-dessus et les
    // remplace quand elle est pleine (un fondu croisé laisserait voir l'orbe à mi-chemin). Lumière : fondu.
    u.uParticleAlpha.value =
      u.uRest.value === REST.paper ? (crisp >= CRISP_HIDE ? 0 : 1) : 1 - crisp * CRISP_COVER;
    const interactive = !this.reducedMotion && this.quality !== 'basse' && this.camera !== null;
    u.uPointerStrength.value = this._pointer.update(
      dt,
      this.camera,
      this._anchor,
      interactive,
      u.uPointer.value,
    );
    const cu = this.crispMaterial.uniforms;
    cu.uOpacity.value = crisp * this._opacity * this._fade.value;
    this.crisp.visible = cu.uOpacity.value > 1e-3 && this.texture !== null;
    this.points.visible = u.uOpacity.value * u.uParticleAlpha.value > 1e-3;
  }

  /**
   * Historique du ressort lu par le shader : h[j] = valeur il y a j × HISTORY_STEP secondes, interpolée
   * dans l'anneau des échantillons pris à pas fixe.
   * @param {Float32Array} out
   */
  _writeHistory(out) {
    const value = this._spring.value;
    const acc = this._ringAcc;
    out[0] = value;
    for (let j = 1; j < HISTORY_LENGTH; j++) {
      const age = j * HISTORY_STEP;
      if (age <= acc) {
        out[j] = value + (this._ringAt(0) - value) * (acc > 0 ? age / acc : 1);
        continue;
      }
      const q = (age - acc) / HISTORY_STEP;
      const i = Math.floor(q);
      const f = q - i;
      const a = this._ringAt(i);
      out[j] = a + (this._ringAt(i + 1) - a) * f;
    }
  }

  /** Échantillon d'âge i (0 : le plus récent). @param {number} i */
  _ringAt(i) {
    const k = Math.min(i, RING_LENGTH - 1);
    return this._ring[(this._ringHead - k + RING_LENGTH) % RING_LENGTH];
  }

  /** @param {number} value */
  _fillHistory(value) {
    this._ring.fill(value);
    this._ringAcc = 0;
    this.material.uniforms.uHistory.value.fill(value);
  }

  /** @param {import('./particle-grid.js').Grid} grid */
  _setGrid(grid) {
    this._fail();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(grid.positions, 3));
    geometry.setAttribute('aColor', new BufferAttribute(grid.colors, 4, true));
    geometry.setAttribute('aSeed', new BufferAttribute(grid.seeds, 1));
    geometry.setAttribute('aTarget', new BufferAttribute(new Float32Array(grid.count * 3), 3));
    this.points.geometry.dispose();
    this.points.geometry = geometry;
    this._count = grid.count;
    this._columns = grid.columns;
    this._rows = grid.rows;
    this._aspect = grid.aspect;
    this.crisp.geometry.dispose();
    this.crisp.geometry = crispGeometry(grid.aspect);
    const u = this.material.uniforms;
    u.uAspect.value = grid.aspect;
    this._applyWave();
    this._writeTargets();
    this._spring.jump(0);
    this._fillHistory(0);
    this._restTime = this._wave.spread + 1;
    this._crisp = 0;
    this._active = grid.count > 0;
    this.object3d.visible = this._active;
    this._updateCell();
  }

  /** @param {HTMLCanvasElement} canvas */
  _setTexture(canvas) {
    this.texture?.dispose();
    const texture = new CanvasTexture(canvas);
    // Octets sRGB bruts (aucune conversion) : le shader les lit comme les couleurs des particules.
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    const max = this.renderer?.capabilities?.getMaxAnisotropy?.() ?? 1;
    texture.anisotropy = Math.min(8, max);
    this.texture = texture;
    this.crispMaterial.uniforms.uMap.value = texture;
  }

  _writeTargets() {
    const attr = this.points.geometry.getAttribute('aTarget');
    if (!attr) return;
    const array = /** @type {Float32Array} */ (attr.array);
    if (this._targets) {
      const { points, options } = this._targets;
      assignTargets(this._count, points, {
        assign: options.assign ?? 'index',
        jitter: options.jitter ?? 0,
        out: array,
      });
    } else {
      // Sans cible : la cible est la case elle-même (repère de l'image).
      array.set(/** @type {Float32Array} */ (this.points.geometry.getAttribute('position').array));
    }
    attr.needsUpdate = true;
  }

  _applyWave() {
    const u = this.material.uniforms;
    const [ou, ov] = this._wave.origin;
    u.uWave.value[0] = ou;
    u.uWave.value[1] = ov;
    u.uWave.value[2] = this._wave.spread;
    u.uWave.value[3] = this._wave.jitter;
    u.uWaveReach.value = waveReach(ou, ov, this._aspect);
  }

  _applyQuality() {
    const gain = GAIN[this.quality] ?? GAIN.haute;
    this.material.uniforms.uGain.value = gain;
    this.crispMaterial.uniforms.uGain.value = gain * CRISP_GAIN;
  }

  /**
   * @param {{left: number, top: number, width: number, height: number}} rect
   * @param {number} depth
   */
  _placeRect(rect, depth) {
    const camera = this.camera;
    const viewport = this.viewport;
    if (!camera || !viewport) return;
    const fitWidth = Math.min(rect.width, rect.height / Math.max(1e-3, this._aspect));
    screenToWorld(camera, viewport, rect.left + rect.width / 2, rect.top + rect.height / 2, depth, _center);
    const worldPerPixel = visibleHeight(camera, depth) / Math.max(1, viewport.height);
    this._compose(_center, camera.quaternion, fitWidth * worldPerPixel);
  }

  /**
   * @param {Vector3} center
   * @param {Quaternion} quaternion
   * @param {number} width
   */
  _compose(center, quaternion, width) {
    const w = Math.max(1e-4, width);
    this._imageMatrix.compose(center, quaternion, _scale.set(w, w, w));
    this.crisp.matrix.copy(this._imageMatrix);
    this.crisp.matrixWorldNeedsUpdate = true;
    this._anchor.position.copy(center);
    this._anchor.updateMatrixWorld();
    this._width = w;
    this._updateCell();
  }

  _updateCell() {
    const w = this._width;
    this.material.uniforms.uCellWorld.value = w / Math.max(1, this._columns);
  }

  _release() {
    if (this.texture) {
      this.crispMaterial.uniforms.uMap.value = null;
      this.texture.dispose();
      this.texture = null;
    }
    this._source = null;
    this._sourceOptions = null;
    if (this._count > 0) {
      this.points.geometry.dispose();
      this.points.geometry = new BufferGeometry();
    }
    this._count = 0;
    this._active = false;
    this.object3d.visible = false;
    this.crisp.visible = false;
  }
}

/**
 * Pixels de la source réduite à la grille (le navigateur moyenne les pixels : un trait fin donne un gris,
 * pas un trou). Sans canvas 2D (tests) : pixels blancs.
 * @param {HTMLCanvasElement} canvas
 * @param {number} columns
 * @param {number} rows
 * @returns {Uint8ClampedArray}
 */
export function readPixels(canvas, columns, rows) {
  const small = document.createElement('canvas');
  small.width = columns;
  small.height = rows;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Uint8ClampedArray(columns * rows * 4).fill(255);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, columns, rows);
  return ctx.getImageData(0, 0, columns, rows).data;
}

/**
 * @param {unknown} rects
 * @returns {Array<[number, number, number, number]>}
 */
function normalizeRects(rects) {
  if (!Array.isArray(rects) || rects.length === 0) return [];
  const list = Array.isArray(rects[0]) ? rects : [rects];
  /** @type {Array<[number, number, number, number]>} */
  const out = [];
  for (const r of list) {
    if (!Array.isArray(r) || r.length < 4 || !r.slice(0, 4).every(Number.isFinite)) continue;
    out.push([
      clamp01(Math.min(r[0], r[2])),
      clamp01(Math.min(r[1], r[3])),
      clamp01(Math.max(r[0], r[2])),
      clamp01(Math.max(r[1], r[3])),
    ]);
  }
  return out;
}

/** @param {SpringConfig} config */
function pickSpring(config) {
  /** @type {{stiffness?: number, damping?: number, mass?: number}} */
  const out = {};
  if (Number.isFinite(config?.stiffness)) out.stiffness = config.stiffness;
  if (Number.isFinite(config?.damping)) out.damping = config.damping;
  if (Number.isFinite(config?.mass)) out.mass = config.mass;
  return out;
}

/**
 * Couleur linéaire d'un réglage du papier (sRGB, facteur linéaire).
 * @param {{color: string, level: number}} entry
 */
function paperColor({ color, level }) {
  return new Color(color).multiplyScalar(level);
}

/**
 * Plan de la page nette : la page (largeur 1, hauteur `aspect`) et sa marge (ombre, halo).
 * @param {number} aspect
 */
function crispGeometry(aspect) {
  return new PlaneGeometry(1 + 2 * CRISP_MARGIN, aspect + 2 * CRISP_MARGIN);
}

/**
 * Rapport occlusion sur opacité du papier posé : l'occlusion vaut min(1, opacité / OCCLUSION_FULL).
 * @param {number} opacity
 */
export function occlusionRatio(opacity) {
  if (!(opacity > 1e-4)) return 1;
  return Math.min(1, opacity / OCCLUSION_FULL) / opacity;
}

/** @param {number} v */
function clamp01(v) {
  return Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
}
