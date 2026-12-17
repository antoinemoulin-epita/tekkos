/**
 * Caméra par stations : une station par page (valeur de data-page sur #page).
 * Transition douce (courbe « prism.out ») à chaque tekkos:navigate ; en mouvement réduit, fondu court
 * (≤ 200 ms) puis saut, sans vol de caméra. Légère dérive d'ambiance, figée en mouvement réduit.
 *
 * API des séquences : goTo(station), focusOn(point), pose(position, target), release() et stop() (arrêt
 * sur place d'une transition, avant d'animer position, target et frameX à la main).
 *
 * Cadrage : `frameX` place la cible à gauche ou à droite de l'écran (−1 à 1, en coordonnées d'écran)
 * par un décalage de film (filmOffset), sans tourner la caméra. Il s'annule sur écran étroit, où le
 * contenu occupe toute la largeur.
 */
import { Vector3 } from 'three';
import { gsap } from 'gsap';
import { EASES } from '../sequences/eases.js';

/**
 * @typedef {{position: [number, number, number], target: [number, number, number], frameX: number}} Station
 */

/** @type {Readonly<Record<string, Station>>} */
export const STATIONS = Object.freeze({
  home: { position: [0, 1.2, 15], target: [0, 0, 0], frameX: 0.38 },
  auth: { position: [2.5, 1.5, 16], target: [0, 0, 0], frameX: 0.42 },
  dashboard: { position: [-5.5, 3.2, 14], target: [0, 0, 0], frameX: 0.42 },
  documents: { position: [6, -1.8, 14.5], target: [0, 0, 0], frameX: 0.45 },
  chat: { position: [0, 0.6, 9], target: [0, 0.1, 0], frameX: 0.5 },
  map: { position: [0, 10, 24], target: [0, 0, 0], frameX: 0 },
  default: { position: [2.5, 1.5, 16], target: [0, 0, 0], frameX: 0.4 },
  // Stations de fx-lab.
  'lab-prism': { position: [0, 0.5, 6.5], target: [0, 0, 0], frameX: 0 },
  'lab-galaxy': { position: [0, 7, 25], target: [0, 0, 0], frameX: 0 },
  // Préréglages du palier 2 : la sonde des préréglages est en (1,2 ; 0,7 ; 4,2).
  'lab-probe': { position: [1.6, 1.5, 10.2], target: [1.2, 0.7, 4.2], frameX: 0 },
  'lab-question': { position: [1.5, 3, 20], target: [1.5, 0.8, 0], frameX: 0 },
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

/**
 * Station d'une page.
 * @param {string | null | undefined} page valeur de data-page
 * @returns {string}
 */
export function stationFor(page) {
  return (page && PAGE_STATIONS[page]) || 'default';
}

const _drift = new Vector3();

/**
 * Part du cadrage horizontal appliquée selon le rapport de l'image : nulle sous 0,9, pleine au-dessus de 1,4.
 * @param {number} aspect
 */
function wideness(aspect) {
  return Math.min(1, Math.max(0, (aspect - 0.9) / 0.5));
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
    this.frameX = 0;
    this._from = { position: new Vector3(), target: new Vector3(), frameX: 0 };
    this._to = { position: new Vector3(), target: new Vector3(), frameX: 0 };
    this._progress = { p: 1 };
    /** @type {gsap.core.Tween | null} */
    this._tween = null;
    /** Numéro de la dernière transition demandée (une transition remplacée n'écrit plus la pose). */
    this._travelId = 0;
    this._fading = false;
    this._aspect = camera.aspect;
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
    return this._travel(station.position, station.target, station.frameX, { duration, immediate });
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
   *   saut sans transition ; frameX : cadrage horizontal (défaut : le cadrage courant)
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
   * Les séquences l'appellent avant d'animer elles-mêmes position, target et frameX.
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

  /**
   * Décalage effectif de la cible à l'écran (coordonnées normalisées, 0 à 1) : frameX sur grand écran, 0 sur
   * écran étroit. Positif : le prisme est poussé à droite et le texte de l'interface occupe la gauche.
   */
  get screenShift() {
    return this.frameX * wideness(this._aspect);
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
   * @param {number} _dt
   * @param {number} t temps de mouvement (figé en mouvement réduit)
   */
  update(_dt, t) {
    const cam = this.camera;
    const amount = this.driftAmount;
    _drift.set(Math.sin(t * 0.07) * 0.35 * amount, Math.sin(t * 0.05 + 1.3) * 0.2 * amount, 0);
    cam.position.copy(this.position).add(_drift);
    cam.lookAt(this.target);
    // Décalage de film : la cible apparaît à frameX ; nul sous un rapport 0,9, plein au-dessus de 1,4.
    const wide = wideness(this._aspect);
    // Décalage du tronc de vision d'une fraction frameX de sa demi-largeur (voir PerspectiveCamera.updateProjectionMatrix).
    const halfTan = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom;
    const offset = -this.frameX * wide * cam.aspect * halfTan * cam.getFilmWidth();
    if (offset !== cam.filmOffset) {
      cam.filmOffset = offset;
      cam.updateProjectionMatrix();
    }
  }

  dispose() {
    this.stop();
  }

  // --- Interne ---

  _apply(station) {
    this.position.fromArray(station.position);
    this.target.fromArray(station.target);
    this.frameX = station.frameX;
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
      return this.fade(snap).finally(() => {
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
