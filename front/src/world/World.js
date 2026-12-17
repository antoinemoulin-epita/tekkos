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
 * Importé dynamiquement par boot/world-loader.js après le premier affichage, jamais au niveau repli.
 */
import { Color, PerspectiveCamera, REVISION, Scene, SRGBColorSpace, Vector2, WebGLRenderer } from 'three';
import { gsap } from 'gsap';
import { on } from '../bridge/events.js';
import { DPR_CAP } from '../boot/quality.js';
import { Capsule } from '../objects/Capsule.js';
import { Galaxy } from '../objects/Galaxy.js';
import { Labels } from '../objects/Labels.js';
import { PaperSheet } from '../objects/PaperSheet.js';
import { PdfPage } from '../objects/PdfPage.js';
import { Prism } from '../objects/Prism.js';
import { Probe } from '../objects/Probe.js';
import { Threads } from '../objects/Threads.js';
import { ThresholdRing } from '../objects/ThresholdRing.js';
import { Assets } from './assets.js';
import { CameraRig, stationFor } from './camera-rig.js';
import { Loop } from './loop.js';
import { PALETTE } from './palette.js';
import { PostFX } from './postfx.js';
import { mulberry32 } from './rng.js';
import { defaultViewport, pointScale } from './screen.js';

/** Résolution de la cible de transmission du verre (part de la taille de l'image). */
const TRANSMISSION_SCALE = Object.freeze({ ultra: 1, haute: 0.5, basse: 1, repli: 1 });
const FRAME_HISTORY = 120;

/** Objets créés à la demande (nom de la propriété de World vers classe). */
const LAZY_OBJECTS = Object.freeze({
  paper: PaperSheet,
  probe: Probe,
  threads: Threads,
  capsule: Capsule,
  labels: Labels,
  pdfPage: PdfPage,
  thresholdRing: ThresholdRing,
});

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
    /** @type {Array<() => void>} */
    this._offs = [];
    this._frameTimes = new Float32Array(FRAME_HISTORY);
    this._frameCount = 0;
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
    renderer.transmissionResolutionScale = TRANSMISSION_SCALE[this.quality] ?? 1;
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

    this.scene.environment = await this.assets.environment();
    if (this.disposed) return this;

    const ctx = this.objectContext();
    this.galaxy = this.add(new Galaxy(ctx));
    this.prism = this.add(new Prism(ctx));

    this.postfx = new PostFX(renderer, this.scene, this.camera, this.quality);
    this.resize();

    this.loop = new Loop((dt, t, frameMs) => this._frame(dt, t, frameMs));
    this.loop.reducedMotion = this.reducedMotion;

    this._listen();
    // Shaders compilés avant la première image et la première séquence (KHR_parallel_shader_compile).
    await renderer.compileAsync(this.scene, this.camera);
    if (this.disposed) return this;

    this.ready = true;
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

  /**
   * Crée les objets demandés et compile leurs shaders (à appeler au montage d'une page, avant la
   * première séquence). Les étiquettes préparent aussi leur police.
   * @param {string[]} [names] noms parmi paper, probe, threads, capsule, labels, pdfPage, thresholdRing
   * @returns {Promise<void>}
   */
  async prepare(names = Object.keys(LAZY_OBJECTS)) {
    if (!this.ready) return;
    const objects = names.filter((n) => Object.hasOwn(LAZY_OBJECTS, n)).map((n) => this._object(n));
    await Promise.all(
      objects.map((object) =>
        Promise.all([
          this.renderer.compileAsync(object.object3d, this.camera, this.scene),
          /** @type {any} */ (object).prepare?.(),
        ]),
      ),
    );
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
   * Change le niveau de qualité : rapport de pixels, post-traitement, verre, nombre de points.
   * Le niveau repli n'existe pas ici : world-loader libère alors le monde.
   * @param {string} level
   */
  setQuality(level) {
    if (level === this.quality || level === 'repli' || !this.ready) return;
    this.quality = level;
    this.renderer.transmissionResolutionScale = TRANSMISSION_SCALE[level] ?? 1;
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
      running: this.loop.running,
      frozen: this.frozen,
      time: this.loop.motionTime,
      stars: this.galaxy.count,
      passages: this.galaxy.total,
      sampled: this.galaxy.sampled,
      documents: this.galaxy.documents.length,
      prism: this.prism.state,
      objects: this.lazyObjects(),
    };
  }

  /**
   * Libère tout : objets, post-traitement, environnement, écouteurs, renderer.
   * Le canvas doit ensuite être remplacé par un neuf (world-loader s'en charge) avant un nouveau monde.
   * @returns {{baseline: object, memory: {geometries: number, textures: number}}} compteurs relevés avant
   *   renderer.dispose() : ils doivent revenir à `baseline`, à une texture près (la cible de transmission
   *   du verre, possédée par le renderer et libérée avec lui).
   */
  dispose() {
    this.disposed = true;
    this.ready = false;
    this.loop?.stop();
    for (const off of this._offs) off();
    this._offs = [];
    this._frameListeners.clear();
    gsap.killTweensOf(this.canvas);
    this.canvas.style.opacity = '';
    this.cameraRig?.dispose();
    for (const object of this.objects) object.dispose();
    this.objects = [];
    this._lazy.clear();
    this.postfx?.dispose();
    if (this.scene) this.scene.environment = null;
    this.assets?.resetEnvironment();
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
    this.cameraRig.update(dt, t);
    for (const object of this.objects) object.update(dt, t);
    this.postfx.render(dt);
    if (frameMs > 0) {
      this._frameTimes[this._frameCount % FRAME_HISTORY] = frameMs;
      this._frameCount++;
      for (const listener of this._frameListeners) listener(frameMs);
    }
  }

  _listen() {
    const add = (target, type, handler) => {
      target.addEventListener(type, handler);
      this._offs.push(() => target.removeEventListener(type, handler));
    };
    add(window, 'resize', () => this.resize());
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

    this._offs.push(on('navigate', ({ page }) => this.cameraRig.goTo(stationFor(page))));
    this._offs.push(on('galaxy', (data) => this.galaxy.setData(data)));
  }

  /** Contexte restauré : three recrée ses ressources ; l'environnement PMREM et le composer sont refaits. */
  async _restore() {
    this.assets.resetEnvironment();
    this.scene.environment = await this.assets.environment();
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
