/**
 * Caméra par stations : une station par page (valeur de data-page sur #page).
 * Transition douce (courbe « prism.out ») à chaque tekkos:navigate ; en mouvement réduit, fondu court
 * (≤ 200 ms) puis saut, sans vol de caméra. Légère dérive d'ambiance, figée en mouvement réduit.
 *
 * API des séquences : goTo(station), focusOn(point), pose(position, target), release() et stop() (arrêt
 * sur place d'une transition, avant d'animer position, target et frameX à la main) ; immerse(on) ou la
 * propriété animable `immersion` (0 à 1) pour les temps forts.
 *
 * Cadrage (« scène », contrat data-stage de #page, voir world/stage.js) : `setStage({x, y, veil, edge})`
 * place le point visé au centre de la zone de la scène, en coordonnées d'écran (−1 à 1), par un décalage
 * du tronc de vision (setViewOffset), sans tourner la caméra. World le calcule à chaque navigation et au
 * redimensionnement ; la transition est douce (fondu ≤ 200 ms en mouvement réduit). Les stations ne portent
 * plus de décalage : `frameX` reste un décalage supplémentaire (0 par défaut) que les séquences peuvent
 * animer (M6 : la page de la source se cale sur l'écran et non sur la zone).
 *
 * Ajustement : dans une zone plus étroite que FIT_ASPECT (portrait, colonne étroite), l'image est réduite
 * d'autant (fitZoom) pour que l'orbe et son anneau tiennent dans la largeur ; ailleurs, rien ne change. Les
 * stations sont placées pour que l'orbe occupe environ la moitié de la hauteur de la zone.
 *
 * Écart (`aside`, animable, ou setAside()) : la scène glisse vers la droite pour laisser la place à un objet
 * au premier plan (aperçu d'un document, page Documents) : l'orbe sort en partie de l'image, au-delà de la
 * borne du cadrage (MAX_SHIFT). 0 par défaut ; World.orbOnScreen() dit où est l'orbe pour le calculer.
 *
 * Immersion : à 1, l'image est agrandie autour du centre de la scène (zoom de la caméra) : l'action remplit
 * sa zone. L'agrandissement dépend de la place (rapport largeur sur hauteur de la zone, immersionRoom) :
 * IMMERSE_ZOOM dans une zone large, presque rien dans une zone étroite (portrait, colonne de droite à
 * 1100 px), où l'action touche déjà les bords. Jamais en mouvement réduit. Le zoom vaut aussi en mode carte
 * (OrbitControls garde la position, le rig garde la projection : updateProjection()).
 */
import { Vector3 } from 'three';
import { gsap } from 'gsap';
import { EASES } from '../sequences/eases.js';

/**
 * @typedef {{position: [number, number, number], target: [number, number, number]}} Station
 */

/**
 * Cadrage de la scène. x, y : centre de la zone de la scène à l'écran (−1 à 1, y vers le haut) ;
 * veil : force du voile de lecture de la galaxie (0 à 1) ; edge : bord gauche de la zone (x de l'écran) ;
 * aspect : largeur sur hauteur de la zone (place pour l'immersion).
 * @typedef {{x: number, y: number, veil: number, edge: number, aspect: number}} Stage
 */

/** @type {Readonly<Record<string, Station>>} */
export const STATIONS = Object.freeze({
  // L'orbe (rayon 2,9) occupe environ la moitié de la hauteur à 15,5 ou 16 unités.
  home: { position: [0, 1.3, 15.5], target: [0, 0, 0] },
  // Angles voisins d'une page à l'autre : l'anneau reste une bande fine vue un peu d'au-dessus.
  auth: { position: [2.4, 2.2, 15.8], target: [0, 0, 0] },
  dashboard: { position: [-3.6, 0.7, 15.3], target: [0, 0, 0] },
  documents: { position: [4.2, 3, 14.8], target: [0, 0, 0] },
  chat: { position: [0, 0.9, 13.5], target: [0, 0.1, 0] },
  map: { position: [0, 6.5, 16.5], target: [0, 0, 0] },
  default: { position: [2.4, 2.2, 15.8], target: [0, 0, 0] },
  // Stations de fx-lab.
  'lab-prism': { position: [0, 0.4, 6.2], target: [0, 0, 0] },
  'lab-galaxy': { position: [0, 4.5, 16.5], target: [0, 0, 0] },
  // Préréglages du palier 2 : la sonde des préréglages est en (1,2 ; 0,7 ; 4,2).
  'lab-probe': { position: [1.6, 1.5, 10.2], target: [1.2, 0.7, 4.2] },
  'lab-question': { position: [1.2, 2.6, 18], target: [1.2, 0.6, 0] },
});

const PAGE_STATIONS = Object.freeze({
  home: 'home',
  login: 'auth',
  register: 'auth',
  forgot: 'auth',
  reset: 'auth',
  verify: 'auth',
  dashboard: 'dashboard',
  documents: 'documents',
  chat: 'chat',
  galaxy: 'map',
});

/** Agrandissement de l'image à pleine immersion dans une zone large (+14 %, autour du centre de la scène). */
export const IMMERSE_ZOOM = 0.14;
/** Rapports largeur sur hauteur de la zone : sans place pour l'immersion, puis toute la place. */
const ROOM_NONE = 0.45;
const ROOM_FULL = 1;
/**
 * Rapport largeur sur hauteur de la zone sous lequel l'image est réduite (fitZoom) : l'anneau des documents
 * (environ 6,5 unités de large) tient alors dans la largeur de la zone, aux stations (15,5 à 16 unités).
 */
export const FIT_ASPECT = 0.7;
/** Réduction maximale (zones très étroites). */
const FIT_MIN = 0.55;
/** Cadrage neutre : scène au centre d'un écran 16:9, sans voile. */
export const CENTER_STAGE = Object.freeze({ x: 0, y: 0, veil: 0, edge: -1, aspect: 16 / 9 });
/** Décalage maximal du centre de la scène (le point visé reste dans l'image). */
const MAX_SHIFT = 0.9;
/** Écart maximal de la scène (aside, écran) : l'orbe peut sortir en partie de l'image, jamais en entier. */
const MAX_ASIDE = 1.2;

/**
 * Station d'une page.
 * @param {string | null | undefined} page valeur de data-page
 * @returns {string}
 */
export function stationFor(page) {
  return (page && PAGE_STATIONS[page]) || 'default';
}

/**
 * Valeurs du décalage du tronc de vision (setViewOffset avec fullWidth = aspect, fullHeight = 1) qui
 * placent l'axe de la caméra au point (x, y) de l'écran (−1 à 1, y vers le haut).
 * @param {number} x
 * @param {number} y
 * @param {number} aspect
 * @returns {{offsetX: number, offsetY: number}}
 */
export function viewOffsetFor(x, y, aspect) {
  return { offsetX: (-x * aspect) / 2, offsetY: y / 2 };
}

/**
 * Part de IMMERSE_ZOOM permise par la zone de la scène (0 à 1) : nulle sous un rapport 0,45 (portrait),
 * pleine à partir de 1 (zone au moins aussi large que haute).
 * @param {number} aspect largeur sur hauteur de la zone
 */
export function immersionRoom(aspect) {
  const a = Number.isFinite(aspect) ? aspect : CENTER_STAGE.aspect;
  return Math.max(0, Math.min(1, (a - ROOM_NONE) / (ROOM_FULL - ROOM_NONE)));
}

/**
 * Réduction de l'image pour une zone étroite : 1 à partir de FIT_ASPECT, proportionnelle en dessous.
 * @param {number} aspect largeur sur hauteur de la zone
 */
export function fitZoom(aspect) {
  const a = Number.isFinite(aspect) ? aspect : CENTER_STAGE.aspect;
  return Math.max(FIT_MIN, Math.min(1, a / FIT_ASPECT));
}

const _drift = new Vector3();

/** @param {number} v */
const clampShift = (v) => Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, Number.isFinite(v) ? v : 0));
/** @param {number} v */
const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
/** @param {number} v */
const clampAside = (v) => Math.max(-MAX_ASIDE, Math.min(MAX_ASIDE, Number.isFinite(v) ? v : 0));

/**
 * @param {Stage} out
 * @param {Partial<Stage>} from
 */
function copyStage(out, from) {
  out.x = clampShift(from.x ?? 0);
  out.y = clampShift(from.y ?? 0);
  out.veil = clamp01(from.veil ?? 0);
  out.edge = Math.max(-1, Math.min(1, Number.isFinite(from.edge) ? /** @type {number} */ (from.edge) : -1));
  const aspect = Number(from.aspect);
  out.aspect =
    Number.isFinite(aspect) && aspect > 0 ? Math.max(0.2, Math.min(5, aspect)) : CENTER_STAGE.aspect;
  return out;
}

export class CameraRig {
  /**
   * @param {import('three').PerspectiveCamera} camera
   * @param {{reducedMotion?: boolean, fade?: (swap: () => void) => Promise<void>}} [options]
   *   fade : fondu de l'image fourni par World (mouvement réduit)
   */
  constructor(camera, { reducedMotion = false, fade } = {}) {
    this.camera = camera;
    this.reducedMotion = reducedMotion;
    this.fade = fade ?? ((swap) => (swap(), Promise.resolve()));
    this.stations = STATIONS;
    this.station = 'default';
    this.driftAmount = 1;

    this.position = new Vector3();
    this.target = new Vector3();
    /** Décalage horizontal supplémentaire (écran, −1 à 1) posé par une séquence ; 0 aux stations. */
    this.frameX = 0;
    /**
     * Immersion des temps forts (0 à 1), animable par les séquences (gsap) ou par immerse().
     * Sans effet en mouvement réduit.
     */
    this.immersion = 0;
    /**
     * Écart de la scène vers la droite (écran, −1 à 1 pour toute la largeur ; borné à ±1,2), pour laisser
     * la place à un objet au premier plan. Animable (gsap) ou setAside() ; s'ajoute au cadrage et à frameX.
     */
    this.aside = 0;
    /** @type {gsap.core.Tween | null} */
    this._asideTween = null;
    /** @type {Stage} cadrage courant (lecture seule hors du rig) */
    this.stage = { ...CENTER_STAGE };
    /** @type {Stage} */
    this._stageTo = { ...CENTER_STAGE };
    this._stageFrom = { ...CENTER_STAGE };
    this._stageProgress = { p: 1 };
    /** @type {gsap.core.Tween | null} */
    this._stageTween = null;
    this._stageId = 0;
    /** @type {gsap.core.Tween | null} */
    this._immerseTween = null;

    this._from = { position: new Vector3(), target: new Vector3(), frameX: 0 };
    this._to = { position: new Vector3(), target: new Vector3(), frameX: 0 };
    this._progress = { p: 1 };
    /** @type {gsap.core.Tween | null} */
    this._tween = null;
    /** Numéro de la dernière transition demandée (une transition remplacée n'écrit plus la pose). */
    this._travelId = 0;
    this._fading = false;
    /** Fondu de mouvement réduit dont le saut n'a pas encore eu lieu (un cadrage s'y joint). */
    this._swapPending = false;
    /** @type {(() => void) | null} saut du cadrage à faire au milieu du fondu en cours */
    this._stageSnap = null;
    this._aspect = camera.aspect;
    /** Dernière projection posée (pour ne recalculer la matrice qu'au changement). */
    this._applied = { x: Number.NaN, y: Number.NaN, aspect: Number.NaN, zoom: Number.NaN };
    this._apply(STATIONS.default);
  }

  /**
   * Va à une station.
   * @param {string} name
   * @param {{duration?: number, immediate?: boolean}} [options]
   * @returns {Promise<void>} résolue à l'arrivée
   */
  goTo(name, { duration = 1.6, immediate = false } = {}) {
    const station = STATIONS[name] ?? STATIONS.default;
    this.station = STATIONS[name] ? name : 'default';
    return this._travel(station.position, station.target, 0, { duration, immediate });
  }

  /**
   * Rapproche la caméra d'un point (M6 : une étoile), en gardant la direction de vue actuelle.
   * @param {Vector3} point
   * @param {{duration?: number, distance?: number, immediate?: boolean}} [options]
   * @returns {Promise<void>}
   */
  focusOn(point, { duration = 1, distance = 3, immediate = false } = {}) {
    const dir = this.position.clone().sub(this.target).normalize();
    const position = point.clone().addScaledVector(dir, distance);
    return this._travel(position.toArray(), point.toArray(), 0, { duration, immediate });
  }

  /** Revient à la station courante (après focusOn). */
  release(options = {}) {
    return this.goTo(this.station, options);
  }

  /**
   * Pose quelconque (position et point visé), atteinte par un vol, ou par un fondu en mouvement réduit.
   * La station courante ne change pas : release() y ramène.
   * @param {Vector3 | [number, number, number]} position
   * @param {Vector3 | [number, number, number]} target
   * @param {{duration?: number, frameX?: number, immediate?: boolean}} [options] duration 0 ou immediate :
   *   saut sans transition ; frameX : décalage supplémentaire (défaut : le décalage courant)
   * @returns {Promise<void>} résolue à l'arrivée, ou quand la transition est interrompue (stop, goTo…)
   */
  pose(position, target, { duration = 1, frameX = this.frameX, immediate = false } = {}) {
    const p = Array.isArray(position) ? position : position.toArray();
    const q = Array.isArray(target) ? target : target.toArray();
    return this._travel(p, q, frameX, { duration, immediate });
  }

  /**
   * Arrête sur place toute transition en cours (goTo, focusOn, pose) : la caméra garde la pose atteinte
   * à cet instant, la promesse de la transition est résolue. Sans effet s'il n'y a pas de transition.
   * Les séquences l'appellent avant d'animer elles-mêmes position, target et frameX. Le cadrage de la page
   * (setStage) et l'immersion continuent.
   */
  stop() {
    // Un fondu de mouvement réduit en cours ne fera pas son saut.
    this._travelId++;
    this._tween?.kill();
    this._tween = null;
  }

  /** Vrai pendant une transition (vol ou fondu). */
  get moving() {
    return this._tween !== null || this._fading;
  }

  /** Cadrage visé par la dernière demande (setStage), atteint ou non. */
  get stageTarget() {
    return this._stageTo;
  }

  /**
   * Cadrage de la scène : le point visé apparaît en (x, y) de l'écran ; la galaxie reçoit le voile de
   * lecture (veil, edge). Transition douce ; en mouvement réduit, saut caché par un fondu de l'image
   * (≤ 200 ms), partagé avec le fondu d'une station demandée juste avant (navigation).
   * @param {Partial<Stage>} stage
   * @param {{duration?: number, immediate?: boolean}} [options]
   * @returns {Promise<void>} résolue à l'arrivée ou à l'interruption
   */
  setStage(stage, { duration = 1.2, immediate = false } = {}) {
    const to = copyStage(this._stageTo, stage);
    // Le bord du voile ne glisse pas : il garde sa place quand le voile s'éteint, et prend la nouvelle
    // tout de suite quand le voile s'allume depuis zéro.
    if (to.veil === 0) to.edge = this.stage.edge;
    else if (this.stage.veil < 1e-3) this.stage.edge = to.edge;
    this._stageTween?.kill();
    this._stageTween = null;
    const id = ++this._stageId;
    const snap = () => {
      if (id === this._stageId) copyStage(this.stage, to);
    };
    if (immediate || duration <= 0 || sameStage(this.stage, to)) {
      snap();
      return Promise.resolve();
    }
    if (this.reducedMotion) {
      if (this._swapPending) {
        this._stageSnap = snap;
        return Promise.resolve();
      }
      return this._fadeSwap(snap);
    }
    const from = copyStage(this._stageFrom, this.stage);
    this._stageProgress.p = 0;
    return new Promise((resolve) => {
      this._stageTween = gsap.to(this._stageProgress, {
        p: 1,
        duration,
        ease: EASES.prismOut,
        onUpdate: () => {
          const p = this._stageProgress.p;
          const s = this.stage;
          s.x = from.x + (to.x - from.x) * p;
          s.y = from.y + (to.y - from.y) * p;
          s.veil = from.veil + (to.veil - from.veil) * p;
          s.edge = from.edge + (to.edge - from.edge) * p;
          s.aspect = from.aspect + (to.aspect - from.aspect) * p;
        },
        onComplete: () => {
          this._stageTween = null;
          resolve();
        },
        onInterrupt: () => resolve(),
      });
    });
  }

  /**
   * Immersion des temps forts : la caméra se rapproche (l'image s'agrandit de IMMERSE_ZOOM autour du
   * centre de la scène), puis revient. Dans une timeline, animer plutôt `immersion` (sauts aux étiquettes
   * exacts : sequences/helpers.js, immerseTween). Mouvement réduit : immersion nulle, aucune transition.
   * @param {boolean} on
   * @param {{duration?: number}} [options] duration 0 : saut
   * @returns {Promise<void>} résolue à l'arrivée ou à l'interruption
   */
  immerse(on, { duration = 1 } = {}) {
    // Toute animation de l'immersion s'arrête, y compris celle d'une timeline (séquence déjà arrêtée).
    gsap.killTweensOf(this, 'immersion');
    this._immerseTween = null;
    const to = on && !this.reducedMotion ? 1 : 0;
    if (duration <= 0 || this.reducedMotion || this.immersion === to) {
      this.immersion = to;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this._immerseTween = gsap.to(this, {
        immersion: to,
        duration,
        ease: on ? EASES.prismOut : 'power2.inOut',
        onComplete: () => {
          this._immerseTween = null;
          resolve();
        },
        onInterrupt: () => resolve(),
      });
    });
  }

  /**
   * Écarte la scène (aside) : l'orbe glisse vers la droite pour laisser la place à un objet au premier plan,
   * puis revient (0). Transition douce ; saut en mouvement réduit (aucun objet n'y est montré à côté).
   * @param {number} amount écart, en coordonnées d'écran (2 : toute la largeur ; World.orbOnScreen() aide
   *   à le calculer)
   * @param {{duration?: number}} [options] duration 0 : saut
   * @returns {Promise<void>} résolue à l'arrivée ou à l'interruption
   */
  setAside(amount, { duration = 0.9 } = {}) {
    gsap.killTweensOf(this, 'aside');
    this._asideTween = null;
    const to = clampAside(amount);
    if (duration <= 0 || this.reducedMotion || Math.abs(this.aside - to) < 1e-4) {
      this.aside = to;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this._asideTween = gsap.to(this, {
        aside: to,
        duration,
        ease: EASES.prismOut,
        onComplete: () => {
          this._asideTween = null;
          resolve();
        },
        onInterrupt: () => resolve(),
      });
    });
  }

  /**
   * Zoom de la caméra pour un niveau d'immersion, selon la place dans la zone de la scène (M10 : taille
   * finale du logo), réduit dans une zone étroite (fitZoom, même en mouvement réduit : ce n'est pas un
   * mouvement).
   * @param {number} [level] défaut : l'immersion courante
   */
  zoomFor(level = this.immersion) {
    const fit = fitZoom(this.stage.aspect);
    if (this.reducedMotion) return fit;
    return fit * (1 + IMMERSE_ZOOM * immersionRoom(this.stage.aspect) * clamp01(level));
  }

  /** @param {boolean} reduced */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced;
  }

  /** @param {number} aspect largeur / hauteur de l'image */
  resize(aspect) {
    this._aspect = aspect;
  }

  /**
   * Pose (position, visée, dérive) puis projection (cadrage, immersion).
   * @param {number} _dt
   * @param {number} t temps de mouvement (figé en mouvement réduit)
   */
  update(_dt, t) {
    const cam = this.camera;
    const amount = this.driftAmount;
    _drift.set(Math.sin(t * 0.07) * 0.35 * amount, Math.sin(t * 0.05 + 1.3) * 0.2 * amount, 0);
    cam.position.copy(this.position).add(_drift);
    cam.lookAt(this.target);
    this.updateProjection();
  }

  /**
   * Projection seule : décalage du tronc de vision (centre de la scène + frameX, puis l'écart) et zoom
   * d'immersion.
   * Appelée par update(), et directement en mode carte (OrbitControls pose la caméra). La matrice n'est
   * recalculée que si une valeur change.
   */
  updateProjection() {
    const cam = this.camera;
    const x = clampShift(this.stage.x + this.frameX) + clampAside(this.aside);
    const y = this.stage.y;
    const zoom = this.zoomFor();
    const aspect = cam.aspect;
    const a = this._applied;
    if (a.x === x && a.y === y && a.aspect === aspect && a.zoom === zoom) return;
    a.x = x;
    a.y = y;
    a.aspect = aspect;
    a.zoom = zoom;
    cam.zoom = zoom;
    const { offsetX, offsetY } = viewOffsetFor(x, y, aspect);
    // fullWidth / fullHeight = aspect : setViewOffset ne change pas le rapport de l'image.
    cam.setViewOffset(aspect, 1, offsetX, offsetY, aspect, 1);
  }

  dispose() {
    this.stop();
    this._stageTween?.kill();
    this._stageTween = null;
    gsap.killTweensOf(this, 'immersion');
    this._immerseTween = null;
    gsap.killTweensOf(this, 'aside');
    this._asideTween = null;
  }

  // --- Interne ---

  _apply(station) {
    this.position.fromArray(station.position);
    this.target.fromArray(station.target);
    this.frameX = 0;
  }

  /**
   * Fondu de l'image autour d'un saut (mouvement réduit) ; un cadrage demandé avant le saut s'y joint.
   * @param {() => void} swap
   */
  _fadeSwap(swap) {
    this._swapPending = true;
    const runStage = () => {
      const stageSnap = this._stageSnap;
      this._stageSnap = null;
      stageSnap?.();
    };
    return this.fade(() => {
      this._swapPending = false;
      swap();
      runStage();
    }).finally(() => {
      // Fondu interrompu avant son saut : le cadrage en attente est posé quand même.
      if (this._swapPending) {
        this._swapPending = false;
        runStage();
      }
    });
  }

  _travel(position, target, frameX, { duration, immediate }) {
    this._tween?.kill();
    this._tween = null;
    const id = ++this._travelId;
    const to = this._to;
    to.position.fromArray(position);
    to.target.fromArray(target);
    to.frameX = frameX;

    const snap = () => {
      // Transition remplacée ou arrêtée (stop) pendant le fondu : pas de saut.
      if (id !== this._travelId) return;
      this.position.copy(to.position);
      this.target.copy(to.target);
      this.frameX = to.frameX;
    };
    if (immediate || duration <= 0) {
      snap();
      return Promise.resolve();
    }
    if (this.reducedMotion) {
      this._fading = true;
      return this._fadeSwap(snap).finally(() => {
        if (id === this._travelId) this._fading = false;
      });
    }

    const from = this._from;
    from.position.copy(this.position);
    from.target.copy(this.target);
    from.frameX = this.frameX;
    this._progress.p = 0;
    return new Promise((resolve) => {
      this._tween = gsap.to(this._progress, {
        p: 1,
        duration,
        ease: EASES.prismOut,
        onUpdate: () => {
          const p = this._progress.p;
          this.position.lerpVectors(from.position, to.position, p);
          this.target.lerpVectors(from.target, to.target, p);
          this.frameX = from.frameX + (to.frameX - from.frameX) * p;
        },
        onComplete: () => {
          this._tween = null;
          resolve();
        },
        onInterrupt: () => resolve(),
      });
    });
  }
}

/**
 * @param {Stage} a
 * @param {Stage} b
 */
function sameStage(a, b) {
  return (
    Math.abs(a.x - b.x) < 1e-4 &&
    Math.abs(a.y - b.y) < 1e-4 &&
    Math.abs(a.veil - b.veil) < 1e-4 &&
    Math.abs(a.edge - b.edge) < 1e-4 &&
    Math.abs(a.aspect - b.aspect) < 1e-4
  );
}
