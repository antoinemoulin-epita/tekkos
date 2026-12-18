/**
 * Monde 3D persistant (couche 1, THE_PLAN §4.1) : un seul WebGLRenderer, une seule boucle (gsap.ticker),
 * une scène qui survit aux navigations htmx (le canvas #world est hors de #app).
 *
 * Le monde ne parle jamais au serveur : il réagit aux événements tekkos:* (navigate, galaxy) que ce
 * module relaie vers les objets. Les séquences pilotent les objets par leurs API publiques
 * (world.prism, world.galaxy, world.cameraRig).
 *
 * Objets du palier 2, créés à la demande au premier accès (world.paper, world.probe, world.threads,
 * world.capsule, world.labels, world.pdfPage, world.thresholdRing) : tant qu'ils sont inactifs, ils sont
 * invisibles (aucun appel de dessin) et leur update() s'arrête à la première ligne. world.prepare([...])
 * les crée et compile leurs shaders avant la première séquence (pas de saccade au premier effet).
 *
 * Documents en particules (refonte de décembre 2026) : world.particlePage (page d'un document : M4, M6, page
 * Documents) et world.particleText (lettres de la question : M5), deux ParticleImage créées à la demande,
 * qui suivent le pointeur comme l'orbe. world.createSpring() branche un ressort (world/spring.js) sur la
 * boucle : avancé à chaque image, avant les objets.
 *
 * Palier 4 : world.logoStars (points du logo de la finale, sans rendu), world.mapLabels (noms des
 * documents de la carte) ; enterMapMode() et exitMapMode() donnent la caméra à OrbitControls (page carte),
 * mapFlyTo() y centre un document (milieu de son segment de l'anneau). La panne (M9) n'a plus d'objet à part : les éclats sont les grains
 * du prisme ; prepare(['fracture']) est accepté et ne fait rien de plus.
 *
 * Direction artistique (THE_PLAN §3.1) : tout est fait de particules fines et nettes, sans verre ni carte
 * d'environnement : un grand orbe chaud traversé par l'anneau des documents, le prisme au centre, une seule
 * lumière directionnelle (world/light.js). Le pointeur agit sur le prisme et sur le décor de l'orbe : le
 * canvas ne reçoit pas les pointeurs (hors carte), World écoute donc la fenêtre et ignore le pointeur quand
 * il survole l'interface (world/pointer.js).
 * À la création, les particules convergent vers leur place (entrée de 1,4 s ; immédiate en mouvement réduit).
 *
 * Cadrage (world/stage.js) : à la navigation et au redimensionnement, World lit la mise en page (data-stage de
 * #page, [data-stage-area]) et la donne à cameraRig.setStage : la scène se centre dans sa zone, le voile de
 * lecture de la galaxie n'existe que sous la colonne d'une page « side ». refreshStage() le relit à la demande.
 *
 * Importé dynamiquement par boot/world-loader.js après le premier affichage, jamais au niveau repli.
 */
import {
  Color,
  PerspectiveCamera,
  REVISION,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { gsap } from 'gsap';
import { on } from '../bridge/events.js';
import { DPR_CAP } from '../boot/quality.js';
import { EASES } from '../sequences/eases.js';
import { Capsule } from '../objects/Capsule.js';
import { Galaxy } from '../objects/Galaxy.js';
import { Labels } from '../objects/Labels.js';
import { LogoStars } from '../objects/LogoStars.js';
import { MapLabels } from '../objects/MapLabels.js';
import { PaperSheet } from '../objects/PaperSheet.js';
import { ParticleImage } from '../objects/ParticleImage.js';
import { PdfPage } from '../objects/PdfPage.js';
import { Prism } from '../objects/Prism.js';
import { Probe } from '../objects/Probe.js';
import { Threads } from '../objects/Threads.js';
import { ThresholdRing } from '../objects/ThresholdRing.js';
import { Assets } from './assets.js';
import { CameraRig, stationFor } from './camera-rig.js';
import { ORB } from './layout.js';
import { Loop } from './loop.js';
import { PALETTE } from './palette.js';
import { isInterfaceTarget } from './pointer.js';
import { PostFX } from './postfx.js';
import { mulberry32 } from './rng.js';
import { defaultViewport, pointScale, visibleHeight } from './screen.js';
import { createSpring, JUMP_DT } from './spring.js';
import { readStage } from './stage.js';

const FRAME_HISTORY = 120;
/** Classe posée sur <html> en mode carte : le canvas reçoit alors les pointeurs (app.css). */
export const MAP_CLASS = 'world-map';
/** Un clic sur la carte : pointeur relevé à moins de 6 px et 500 ms de son appui (sinon, c'est un glisser). */
const CLICK_SLOP_PX = 6;
const CLICK_MAX_MS = 500;

/** Objets créés à la demande (nom de la propriété de World vers classe). */
const LAZY_OBJECTS = Object.freeze({
  paper: PaperSheet,
  probe: Probe,
  threads: Threads,
  capsule: Capsule,
  labels: Labels,
  pdfPage: PdfPage,
  thresholdRing: ThresholdRing,
  logoStars: LogoStars,
  mapLabels: MapLabels,
  particlePage: ParticleImage,
  particleText: ParticleImage,
});
/** Objets créés à la demande qui suivent le pointeur (en plus du prisme et de l'orbe). */
const POINTER_OBJECTS = Object.freeze(['particlePage', 'particleText']);
/** Vecteurs de travail de orbOnScreen(). */
const _orbCenter = new Vector3();
const _orbNdc = new Vector3();

/**
 * @typedef {object} WorldOptions
 * @property {string} [quality] niveau initial (ultra, haute, basse)
 * @property {boolean} [reducedMotion]
 * @property {number} [seed] graine des tirages (fx-lab : ?seed=)
 * @property {string | null} [page] valeur de data-page au démarrage (station initiale)
 */

/**
 * Contrat d'un objet du monde (voir .claude/rules/three-webgl.md).
 * @typedef {{object3d: import('three').Object3D, update: (dt: number, t: number) => void,
 *   setQuality?: (level: string) => void, setReducedMotion?: (reduced: boolean) => void,
 *   dispose: () => void}} WorldObject
 */

export class World {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {WorldOptions} [options]
   */
  constructor(canvas, { quality = 'haute', reducedMotion = false, seed = 1, page = null } = {}) {
    this.canvas = canvas;
    this.quality = quality;
    this.reducedMotion = reducedMotion;
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.page = page;
    this.ready = false;
    this.frozen = false;
    this.disposed = false;
    this.contextLost = false;

    /** @type {WorldObject[]} */
    this.objects = [];
    /** @type {Map<string, WorldObject>} objets du palier 2 déjà créés */
    this._lazy = new Map();
    /** Taille de l'image partagée avec les objets (mise à jour au redimensionnement). */
    this.viewport = defaultViewport();
    /** @type {Set<(frameMs: number) => void>} */
    this._frameListeners = new Set();
    /** @type {Set<import('./spring.js').Spring & {onUpdate?: ((value: number) => void) | null}>} */
    this._springs = new Set();
    /** @type {Array<() => void>} */
    this._offs = [];
    this._frameTimes = new Float32Array(FRAME_HISTORY);
    this._frameCount = 0;
    /**
     * Mode carte en cours (OrbitControls), ou null.
     * @type {{controls: OrbitControls, onStarClick: ((chunkId: number) => void) | null, names: boolean,
     *   offs: Array<() => void>, flight: gsap.core.Tween | null} | null}
     */
    this._map = null;
  }

  /**
   * Crée le renderer, la scène, les objets, compile les shaders et démarre la boucle.
   * @returns {Promise<this>}
   */
  async init() {
    const renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setClearColor(new Color(PALETTE.void), 1);
    // Compteurs remis à zéro une fois par image (le composer appelle render() plusieurs fois).
    renderer.info.autoReset = false;
    this.renderer = renderer;
    this.baseline = { ...renderer.info.memory };

    this.scene = new Scene();
    // Fond explicite plutôt que la seule couleur d'effacement : la ClearPass de postprocessing efface
    // avec la valeur convertie lors du dernier rendu à l'écran (sRGB), ce qui encodait le fond deux fois
    // (#05060A affiché #262A38). Avec scene.background, three efface dans l'espace de la cible courante.
    this.scene.background = new Color(PALETTE.void);
    this.camera = new PerspectiveCamera(40, 1, 0.1, 200);
    this.assets = new Assets(renderer);
    this.cameraRig = new CameraRig(this.camera, {
      reducedMotion: this.reducedMotion,
      fade: (swap) => this._fade(swap),
    });
    this.cameraRig.goTo(stationFor(this.page), { immediate: true });

    const ctx = this.objectContext();
    this.galaxy = this.add(new Galaxy(ctx));
    this.prism = this.add(new Prism(ctx));

    this.postfx = new PostFX(renderer, this.scene, this.camera, this.quality);
    this.resize();
    // Cadrage de la page affichée, sans transition (première image).
    this.refreshStage({ immediate: true });

    this.loop = new Loop((dt, t, frameMs) => this._frame(dt, t, frameMs));
    this.loop.reducedMotion = this.reducedMotion;

    this._listen();
    // Shaders compilés avant la première image et la première séquence (KHR_parallel_shader_compile).
    await renderer.compileAsync(this.scene, this.camera);
    if (this.disposed) return this;

    this.ready = true;
    // Entrée : les particules convergent vers leur place (immédiat en mouvement réduit).
    void this.prism.reveal();
    void this.galaxy.reveal();
    this.renderFrame(0);
    if (document.visibilityState !== 'hidden') this.loop.start();
    return this;
  }

  /**
   * Contexte passé aux objets (règle three-webgl : `new X(ctx)`).
   * @returns {{renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, quality: string,
   *   reducedMotion: boolean, assets: Assets, rng: () => number, bus: {on: typeof on},
   *   viewport: import('./screen.js').Viewport}}
   */
  objectContext() {
    return {
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      quality: this.quality,
      reducedMotion: this.reducedMotion,
      assets: this.assets,
      rng: this.rng,
      bus: { on },
      viewport: this.viewport,
    };
  }

  // --- Objets du palier 2 (créés au premier accès) ---

  /** Feuille de lumière du dépôt (M4). @returns {PaperSheet} */
  get paper() {
    return /** @type {PaperSheet} */ (this._object('paper'));
  }

  /** Sonde de la question (M5, M7). @returns {Probe} */
  get probe() {
    return /** @type {Probe} */ (this._object('probe'));
  }

  /** Fils de lumière vers le top-K (M5). @returns {Threads} */
  get threads() {
    return /** @type {Threads} */ (this._object('threads'));
  }

  /** Capsule du prompt (M5). @returns {Capsule} */
  get capsule() {
    return /** @type {Capsule} */ (this._object('capsule'));
  }

  /** Étiquettes de distance (M5 ; aucune en basse). @returns {Labels} */
  get labels() {
    return /** @type {Labels} */ (this._object('labels'));
  }

  /** Page de la source (M6). @returns {PdfPage} */
  get pdfPage() {
    return /** @type {PdfPage} */ (this._object('pdfPage'));
  }

  /** Anneau du seuil (M7). @returns {ThresholdRing} */
  get thresholdRing() {
    return /** @type {ThresholdRing} */ (this._object('thresholdRing'));
  }

  /** Points du logo de la finale (M10), sans rendu. @returns {LogoStars} */
  get logoStars() {
    return /** @type {LogoStars} */ (this._object('logoStars'));
  }

  /** Noms des documents sur la carte (M10 ; aucun en basse). @returns {MapLabels} */
  get mapLabels() {
    return /** @type {MapLabels} */ (this._object('mapLabels'));
  }

  /**
   * Page d'un document en particules (M4 dépôt, M6 source, page Documents). @returns {ParticleImage}
   */
  get particlePage() {
    return /** @type {ParticleImage} */ (this._object('particlePage'));
  }

  /** Texte court en particules (lettres de la question, M5). @returns {ParticleImage} */
  get particleText() {
    return /** @type {ParticleImage} */ (this._object('particleText'));
  }

  /** Vrai entre enterMapMode() et exitMapMode(). */
  get mapMode() {
    return this._map !== null;
  }

  /** OrbitControls du mode carte (réglages fins, clavier), ou null hors de ce mode. */
  get mapControls() {
    return this._map?.controls ?? null;
  }

  /**
   * Crée les objets demandés et compile leurs shaders (à appeler au montage d'une page, avant la
   * première séquence). Les étiquettes préparent aussi leur police, le logo son masque.
   * @param {string[]} [names] noms parmi paper, probe, threads, capsule, labels, pdfPage, thresholdRing,
   *   logoStars, mapLabels ; « fracture » (M9) est accepté : les éclats sont les grains du prisme, déjà prêts
   * @returns {Promise<void>}
   */
  async prepare(names = Object.keys(LAZY_OBJECTS)) {
    if (!this.ready) return;
    const objects = names.filter((n) => Object.hasOwn(LAZY_OBJECTS, n)).map((n) => this._object(n));
    const tasks = objects.map((object) =>
      Promise.all([
        this.renderer.compileAsync(object.object3d, this.camera, this.scene),
        /** @type {any} */ (object).prepare?.(),
      ]),
    );
    await Promise.all(tasks);
  }

  // --- Mode carte (M10) ---

  /**
   * Mode carte : la caméra passe à OrbitControls (orbite libre autour de la galaxie, amortissement, limites
   * de zoom et de déplacement), le canvas reçoit les pointeurs (classe `world-map` sur <html>), les noms des
   * documents apparaissent, un clic sur une étoile visible appelle `onStarClick(chunkId)`.
   * Un second appel met seulement à jour le rappel.
   * @param {{controlsElement?: HTMLElement, onStarClick?: ((chunkId: number) => void) | null,
   *   names?: boolean, minDistance?: number, maxDistance?: number}} [options] controlsElement : élément qui
   *   reçoit les gestes (le canvas par défaut) ; names : noms des documents en 3D (vrai par défaut)
   * @returns {OrbitControls | null} null si le monde n'est pas prêt
   */
  enterMapMode({
    controlsElement = this.canvas,
    onStarClick = null,
    names = true,
    minDistance = 4,
    maxDistance = 46,
  } = {}) {
    if (!this.ready) return null;
    if (this._map) {
      this._map.onStarClick = onStarClick;
      return this._map.controls;
    }
    this.cameraRig.stop();
    const camera = this.camera;
    // La projection (cadrage de la page, immersion de la finale) reste au rig : updateProjection() à
    // chaque image. Sur la carte (data-stage center), la cible de l'orbite est au centre de l'image.
    const controls = new OrbitControls(camera, controlsElement);
    controls.target.copy(this.cameraRig.target);
    controls.enableDamping = !this.reducedMotion;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 0.8;
    controls.minDistance = minDistance;
    controls.maxDistance = maxDistance;
    controls.maxTargetRadius = 14;
    controls.minPolarAngle = Math.PI * 0.08;
    controls.maxPolarAngle = Math.PI * 0.92;
    // Curseur main ouverte, fermée pendant le glisser (posé par OrbitControls, retiré à dispose()).
    controls.cursorStyle = 'grab';
    controls.update();

    /** @type {Array<() => void>} */
    const offs = [];
    const map = { controls, onStarClick, names, offs, flight: /** @type {gsap.core.Tween | null} */ (null) };
    this._map = map;
    // Un geste de l'utilisateur interrompt un centrage en cours.
    const onStart = () => {
      map.flight?.kill();
      map.flight = null;
    };
    controls.addEventListener('start', onStart);
    offs.push(() => controls.removeEventListener('start', onStart));
    this._listenClicks(controlsElement, offs);
    document.documentElement.classList.add(MAP_CLASS);

    if (names) {
      const labels = this.mapLabels;
      labels.setDocuments(this.galaxy.documents, { space: this.galaxy.object3d });
      labels.show();
    }
    return controls;
  }

  /**
   * Fin du mode carte : la caméra garde sa pose (la transition suivante part de là), le canvas ne reçoit
   * plus les pointeurs, filtres et mise en avant sont retirés.
   * @param {{station?: string}} [options] station : y aller ensuite (vol, ou fondu en mouvement réduit)
   */
  exitMapMode({ station } = {}) {
    const map = this._map;
    if (!map) return;
    this._map = null;
    map.flight?.kill();
    for (const off of map.offs) off();
    this.cameraRig.position.copy(this.camera.position);
    this.cameraRig.target.copy(map.controls.target);
    this.cameraRig.frameX = 0;
    map.controls.dispose();
    document.documentElement.classList.remove(MAP_CLASS);
    if ('mapLabels' in this.lazyObjects()) this.mapLabels.hide(0.2);
    this.galaxy.focusDocument(null);
    this.galaxy.setTypeFilter(null);
    if (station) this.cameraRig.goTo(station);
  }

  /**
   * Mode carte : centre l'orbite sur un point (milieu du segment d'un document, Galaxy.focusDocument) en gardant
   * la direction de vue. Sans vol en mouvement réduit.
   * @param {import('three').Vector3} point coordonnées du monde
   * @param {{distance?: number, duration?: number}} [options]
   * @returns {Promise<void>} résolue à l'arrivée, ou à l'interruption (geste de l'utilisateur)
   */
  mapFlyTo(point, { distance = 9, duration = 1.2 } = {}) {
    const map = this._map;
    if (!map || !point) return Promise.resolve();
    map.flight?.kill();
    const { controls } = map;
    const fromTarget = controls.target.clone();
    const fromPosition = this.camera.position.clone();
    const dir = fromPosition.clone().sub(fromTarget);
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
    dir.normalize();
    const toTarget = point.clone();
    const toPosition = point.clone().addScaledVector(dir, distance);
    if (this.reducedMotion || duration <= 0) {
      controls.target.copy(toTarget);
      this.camera.position.copy(toPosition);
      controls.update();
      if (this.frozen) this.renderFrame(0);
      return Promise.resolve();
    }
    const proxy = { k: 0 };
    return new Promise((resolve) => {
      map.flight = gsap.to(proxy, {
        k: 1,
        duration,
        ease: EASES.prismOut,
        onUpdate: () => {
          controls.target.lerpVectors(fromTarget, toTarget, proxy.k);
          this.camera.position.lerpVectors(fromPosition, toPosition, proxy.k);
        },
        onComplete: () => {
          map.flight = null;
          resolve();
        },
        onInterrupt: () => resolve(),
      });
    });
  }

  /**
   * Objets du palier 2 déjà créés, et s'ils sont actifs (dessinés).
   * @returns {Record<string, boolean>}
   */
  lazyObjects() {
    /** @type {Record<string, boolean>} */
    const out = {};
    for (const [name, object] of this._lazy) out[name] = Boolean(/** @type {any} */ (object).active);
    return out;
  }

  /**
   * Ajoute un objet à la scène et à la boucle.
   * @template {WorldObject} T
   * @param {T} object
   * @returns {T}
   */
  add(object) {
    this.objects.push(object);
    this.scene.add(object.object3d);
    return object;
  }

  /**
   * Retire un objet (sans le libérer : l'appelant appelle dispose()).
   * @param {WorldObject} object
   */
  remove(object) {
    this.objects = this.objects.filter((o) => o !== object);
    object.object3d.removeFromParent();
  }

  /**
   * Change le niveau de qualité : rapport de pixels, post-traitement, nombre de particules, pointeur.
   * Le niveau repli n'existe pas ici : world-loader libère alors le monde.
   * @param {string} level
   */
  setQuality(level) {
    if (level === this.quality || level === 'repli' || !this.ready) return;
    this.quality = level;
    for (const object of this.objects) object.setQuality?.(level);
    this.postfx.setQuality(level);
    this.resize();
    if (this.frozen) this.renderFrame(0);
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
    if (!this.ready) return;
    this.loop.reducedMotion = reduced;
    this.cameraRig.setReducedMotion(reduced);
    // Orbite de la carte : pas d'inertie en mouvement réduit.
    if (this._map) this._map.controls.enableDamping = !reduced;
    for (const object of this.objects) object.setReducedMotion?.(reduced);
  }

  /** Arrête la boucle (l'image reste affichée). */
  pause() {
    this.loop?.stop();
  }

  /** Relance la boucle (après pause() ou freezeAt()). */
  resume() {
    this.frozen = false;
    if (!this.ready || this.contextLost || this.disposed) return;
    if (document.visibilityState !== 'hidden') this.loop.start();
  }

  /**
   * Place le temps du monde à `t` sans arrêter la boucle.
   * @param {number} t secondes
   */
  seek(t) {
    this.loop.setTime(t);
  }

  /**
   * Fige le monde à l'instant `t` : boucle arrêtée, une seule image rendue (captures fx-lab).
   * Les transitions internes (éclat du prisme, teinte) sont amenées à leur valeur d'arrivée.
   * @param {number} t secondes
   */
  freezeAt(t) {
    this.frozen = true;
    this.loop.stop();
    this.loop.setTime(t);
    this.renderFrame(10);
  }

  /**
   * Rend une image au temps courant de la boucle.
   * @param {number} [dt] secondes passées aux update() (10 : transitions terminées)
   */
  renderFrame(dt = 0) {
    if (!this.ready || this.contextLost) return;
    this._frame(dt, this.loop.motionTime, 0);
  }

  /**
   * Abonnement à chaque image rendue par la boucle (gouverneur, stats-gl).
   * @param {(frameMs: number) => void} listener
   * @returns {() => void}
   */
  addFrameListener(listener) {
    this._frameListeners.add(listener);
    return () => this._frameListeners.delete(listener);
  }

  /**
   * Ressort branché sur la boucle du monde (world/spring.js) : avancé à chaque image, avant les objets,
   * avec le dt réel (sous-pas fixes : même mouvement à toute cadence). `onUpdate(value)` est appelé à
   * chaque image où il bouge : une séquence y pose une propriété publique d'un objet. Une image figée
   * (freezeAt) le pose sur sa cible. `spring.dispose()` le débranche (ses promesses settle() sont résolues
   * par false s'il n'était pas au repos).
   * @param {import('./spring.js').SpringOptions & {onUpdate?: (value: number) => void}} [options]
   * @returns {import('./spring.js').Spring & {dispose: () => void}}
   */
  createSpring({ onUpdate, ...options } = {}) {
    const spring = /** @type {import('./spring.js').Spring & {onUpdate?: ((value: number) => void) | null,
      dispose: () => void}} */ (createSpring(options));
    spring.onUpdate = typeof onUpdate === 'function' ? onUpdate : null;
    spring.dispose = () => {
      this._springs.delete(spring);
      spring.cancel();
    };
    this._springs.add(spring);
    return spring;
  }

  /**
   * Relit la mise en page (world/stage.js) et cadre la scène en conséquence (cameraRig.setStage).
   * Monde figé (captures fx-lab) : sans transition, puis une image.
   * @param {{duration?: number, immediate?: boolean}} [options]
   * @returns {import('./camera-rig.js').Stage | null} cadrage visé, null si le monde n'existe pas encore
   */
  refreshStage({ duration = 1.2, immediate = false } = {}) {
    if (!this.cameraRig) return null;
    const stage = readStage(this.viewport);
    const now = immediate || this.frozen;
    void this.cameraRig.setStage(stage, { duration, immediate: now });
    if (this.frozen) this.renderFrame(0);
    return stage;
  }

  /**
   * Orbe à l'écran, d'après la caméra courante : centre et rayon (sphère, sans le halo) en pixels CSS de la
   * fenêtre. Sert à poser un objet à côté de l'orbe : aperçu d'un document, avec cameraRig.setAside().
   * @returns {{x: number, y: number, radius: number} | null} null avant la création de la scène
   */
  orbOnScreen() {
    if (!this.camera || !this.galaxy) return null;
    const camera = this.camera;
    camera.updateMatrixWorld();
    const center = this.galaxy.object3d.getWorldPosition(_orbCenter);
    const distance = center.distanceTo(camera.position);
    const v = this.viewport;
    _orbNdc.copy(center).project(camera);
    return {
      x: v.left + ((_orbNdc.x + 1) / 2) * v.width,
      y: v.top + ((1 - _orbNdc.y) / 2) * v.height,
      radius: (ORB.radius * v.height) / visibleHeight(camera, Math.max(0.05, distance)),
    };
  }

  /** Recalcule tailles et rapport de pixels à partir de la fenêtre. */
  resize() {
    if (!this.renderer) return;
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP[this.quality] ?? 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.postfx?.setSize(width, height);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.cameraRig.resize(this.camera.aspect);
    const rect = this.canvas.getBoundingClientRect();
    const v = this.viewport;
    v.left = rect.left;
    v.top = rect.top;
    v.width = width;
    v.height = height;
    v.pixelRatio = dpr;
    v.bufferHeight = height * dpr;
    v.fov = this.camera.fov;
    v.pointScale = pointScale(v.bufferHeight, v.fov);
    for (const object of this.objects) /** @type {any} */ (object).setViewport?.(v);
    if (this.frozen) this.renderFrame(0);
  }

  /**
   * Mesures (fx-lab, window.__tekkos.stats()).
   * `scene` : appels de dessin hors post-traitement (budget ≤ 60) ; `frame` : image complète.
   */
  stats() {
    const n = Math.min(this._frameCount, FRAME_HISTORY);
    const times = Array.from(this._frameTimes.subarray(0, n)).sort((a, b) => a - b);
    const median = n ? times[n >> 1] : 0;
    const mean = n ? times.reduce((s, v) => s + v, 0) / n : 0;
    const info = this.renderer.info;
    return {
      fps: mean ? Math.round(1000 / mean) : 0,
      frameMs: Math.round(median * 10) / 10,
      scene: { ...this.postfx.sceneInfo },
      frame: { calls: info.render.calls, triangles: info.render.triangles },
      memory: { ...info.memory },
      programs: info.programs?.length ?? 0,
    };
  }

  /** État du monde (fx-lab, window.__tekkos.info()). */
  info() {
    const size = this.renderer.getSize(new Vector2());
    return {
      revision: REVISION,
      quality: this.quality,
      reducedMotion: this.reducedMotion,
      dpr: this.renderer.getPixelRatio(),
      size: [size.x, size.y],
      station: this.cameraRig.station,
      stage: { ...this.cameraRig.stage },
      immersion: this.cameraRig.immersion,
      running: this.loop.running,
      frozen: this.frozen,
      time: this.loop.motionTime,
      stars: this.galaxy.count,
      passages: this.galaxy.total,
      sampled: this.galaxy.sampled,
      documents: this.galaxy.documents.length,
      prism: this.prism.state,
      shatter: this.prism.shatter,
      morph: this.galaxy.morph,
      mapMode: this.mapMode,
      objects: this.lazyObjects(),
    };
  }

  /**
   * Libère tout : objets, post-traitement, écouteurs, renderer.
   * Le canvas doit ensuite être remplacé par un neuf (world-loader s'en charge) avant un nouveau monde.
   * @returns {{baseline: object, memory: {geometries: number, textures: number}}} compteurs relevés avant
   *   renderer.dispose() : ils doivent revenir à `baseline`.
   */
  dispose() {
    this.disposed = true;
    this.ready = false;
    this.loop?.stop();
    for (const off of this._offs) off();
    this._offs = [];
    this._frameListeners.clear();
    for (const spring of this._springs) spring.cancel();
    this._springs.clear();
    gsap.killTweensOf(this.canvas);
    this.canvas.style.opacity = '';
    if (this._map) this.exitMapMode();
    this.cameraRig?.dispose();
    for (const object of this.objects) object.dispose();
    this.objects = [];
    this._lazy.clear();
    this.postfx?.dispose();
    this.assets?.dispose();
    const memory = this.renderer ? { ...this.renderer.info.memory } : { geometries: 0, textures: 0 };
    this.renderer?.dispose();
    /** Gardé pour la vérification des fuites (fx-lab : le monde libéré reste consultable). */
    this.disposeReport = { baseline: this.baseline ?? { geometries: 0, textures: 0 }, memory };
    return this.disposeReport;
  }

  // --- Interne ---

  /**
   * Objet du palier 2, créé au premier accès.
   * @param {string} name
   * @returns {WorldObject}
   */
  _object(name) {
    let object = this._lazy.get(name);
    if (!object) {
      if (!this.scene || this.disposed) throw new Error(`Monde non prêt : ${name} indisponible.`);
      object = this.add(new LAZY_OBJECTS[name](this.objectContext()));
      /** @type {any} */ (object).setViewport?.(this.viewport);
      this._lazy.set(name, object);
    }
    return object;
  }

  _frame(dt, t, frameMs) {
    this.renderer.info.reset();
    const rig = this.cameraRig;
    if (this._map) {
      this._map.controls.update(dt);
      rig.updateProjection();
    } else rig.update(dt, t);
    // Voile de lecture de la galaxie : sous la colonne de l'interface (page « side ») ; aucun sur la carte.
    this.galaxy.readingVeil = this._map ? 0 : rig.stage.veil;
    this.galaxy.readingEdge = rig.stage.edge;
    this._stepSprings(dt);
    for (const object of this.objects) object.update(dt, t);
    this.postfx.render(dt);
    if (frameMs > 0) {
      this._frameTimes[this._frameCount % FRAME_HISTORY] = frameMs;
      this._frameCount++;
      for (const listener of this._frameListeners) listener(frameMs);
    }
  }

  /** @param {number} dt */
  _stepSprings(dt) {
    if (this._springs.size === 0) return;
    for (const spring of this._springs) {
      if (spring.settled) continue;
      spring.step(dt >= JUMP_DT ? JUMP_DT : dt);
      spring.onUpdate?.(spring.value);
    }
  }

  _listen() {
    const add = (target, type, handler) => {
      target.addEventListener(type, handler);
      this._offs.push(() => target.removeEventListener(type, handler));
    };
    add(window, 'resize', () => {
      this.resize();
      // La scène suit sa zone (passage du seuil de 1100 px…) ; saut en mouvement réduit.
      this.refreshStage({ duration: 0.6, immediate: this.reducedMotion });
    });
    add(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.loop.stop();
      else if (!this.frozen && !this.contextLost && this.ready) this.loop.start();
    });
    add(this.canvas, 'webglcontextlost', (event) => {
      event.preventDefault();
      this.contextLost = true;
      this.loop.stop();
    });
    add(this.canvas, 'webglcontextrestored', () => this._restore());

    // Pointeur sur le prisme de lumière (souris et stylet ; pas le toucher, qui ne survole pas).
    let lastTarget = /** @type {EventTarget | null} */ (null);
    let overInterface = false;
    add(window, 'pointermove', (event) => {
      if (event.pointerType === 'touch') return;
      if (event.target !== lastTarget) {
        lastTarget = event.target;
        overInterface = isInterfaceTarget(event.target);
      }
      const v = this.viewport;
      const ndcX = ((event.clientX - v.left) / Math.max(1, v.width)) * 2 - 1;
      const ndcY = -((event.clientY - v.top) / Math.max(1, v.height)) * 2 + 1;
      this.prism.setPointer(ndcX, ndcY, !overInterface);
      // L'orbe aussi, sauf sur la carte (le glisser y fait tourner la caméra).
      this.galaxy.setPointer(ndcX, ndcY, !overInterface && !this._map);
      for (const name of POINTER_OBJECTS) {
        /** @type {any} */ (this._lazy.get(name))?.setPointer(ndcX, ndcY, !overInterface && !this._map);
      }
    });
    const leave = () => {
      lastTarget = null;
      this.prism.setPointer(Number.NaN, Number.NaN, false);
      this.galaxy.setPointer(Number.NaN, Number.NaN, false);
      for (const name of POINTER_OBJECTS) {
        /** @type {any} */ (this._lazy.get(name))?.setPointer(Number.NaN, Number.NaN, false);
      }
    };
    add(document.documentElement, 'pointerleave', leave);
    add(window, 'blur', leave);

    this._offs.push(
      on('navigate', ({ page }) => {
        const station = stationFor(page);
        if (this._map) {
          // La page carte garde son orbite ; toute autre page rend la caméra aux stations.
          if (station === 'map') {
            this.refreshStage({ duration: 1.6 });
            return;
          }
          this.exitMapMode();
        }
        this.cameraRig.goTo(station);
        // Après goTo : en mouvement réduit, le nouveau cadrage se pose dans le même fondu que la station.
        this.refreshStage({ duration: 1.6 });
      }),
    );
    this._offs.push(
      on('galaxy', (data) => {
        this.galaxy.setData(data);
        if (this._map?.names) {
          this.mapLabels.setDocuments(this.galaxy.documents, { space: this.galaxy.object3d });
          this.mapLabels.show(0);
        }
      }),
    );
  }

  /**
   * Clics sur la carte (pas les glisser de l'orbite) : étoile visible sous le pointeur.
   * @param {HTMLElement} element
   * @param {Array<() => void>} offs
   */
  _listenClicks(element, offs) {
    /** @type {{x: number, y: number, t: number} | null} */
    let down = null;
    const onDown = (event) => {
      down =
        event.isPrimary && event.button === 0
          ? { x: event.clientX, y: event.clientY, t: performance.now() }
          : null;
    };
    const onUp = (event) => {
      const start = down;
      down = null;
      if (!start || !event.isPrimary || !this._map?.onStarClick) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved > CLICK_SLOP_PX || performance.now() - start.t > CLICK_MAX_MS) return;
      const rect = this.canvas.getBoundingClientRect();
      const ndcX = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      const chunkId = this.galaxy.pickStar(ndcX, ndcY);
      if (chunkId !== null) this._map.onStarClick(chunkId);
    };
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointerup', onUp);
    offs.push(() => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointerup', onUp);
    });
  }

  /** Contexte restauré : three recrée ses ressources ; le composer est refait. */
  _restore() {
    const level = this.quality;
    this.postfx.dispose();
    this.postfx = new PostFX(this.renderer, this.scene, this.camera, level);
    this.contextLost = false;
    this.resize();
    if (!this.frozen && document.visibilityState !== 'hidden') this.loop.start();
    else this.renderFrame(0);
  }

  /** Fondu de l'image (≤ 200 ms) autour d'un changement brusque : mouvement réduit. */
  _fade(swap) {
    return new Promise((resolve) => {
      gsap
        .timeline({ onComplete: resolve, onInterrupt: resolve })
        .to(this.canvas, { opacity: 0, duration: 0.09, ease: 'none' })
        .add(swap)
        .to(this.canvas, { opacity: 1, duration: 0.09, ease: 'none' });
    });
  }
}
