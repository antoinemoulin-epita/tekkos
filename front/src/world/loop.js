/**
 * Boucle unique du monde, sur gsap.ticker (une seule boucle pour GSAP, Lenis et le rendu).
 * Aucun objet ne lance son propre requestAnimationFrame.
 *
 * Deux horloges :
 * - `elapsed` : temps réel écoulé pendant que la boucle tourne ;
 * - `motionTime` : temps « de mouvement », qui n'avance pas en mouvement réduit. Les objets s'en servent
 *   pour la dérive et le scintillement : le monde est immobile sans saut quand la préférence change.
 * La boucle s'arrête quand l'onglet est caché (le gestionnaire visibilitychange est posé par World).
 */
import { gsap } from 'gsap';

/** Écart maximal pris en compte entre deux images (s) : évite les sauts après une longue image. */
const MAX_DT = 1 / 15;

export class Loop {
  /**
   * @param {(dt: number, motionTime: number, frameMs: number) => void} onFrame
   */
  constructor(onFrame) {
    this.onFrame = onFrame;
    this.running = false;
    this.elapsed = 0;
    this.motionTime = 0;
    this.reducedMotion = false;
    this._skip = false;
    this._tick = (_time, deltaMs) => this._step(deltaMs);
  }

  start() {
    if (this.running) return;
    this.running = true;
    // La première image après une reprise a un écart artificiel (onglet caché, gel) : on l'ignore.
    this._skip = true;
    gsap.ticker.add(this._tick);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    gsap.ticker.remove(this._tick);
  }

  /**
   * Place les horloges à un instant donné (fx-lab : captures figées, saut dans le temps).
   * @param {number} t secondes
   */
  setTime(t) {
    this.elapsed = t;
    this.motionTime = t;
  }

  /** @param {number} deltaMs */
  _step(deltaMs) {
    if (this._skip) {
      this._skip = false;
      this.onFrame(0, this.motionTime, 0);
      return;
    }
    const dt = Math.min(deltaMs / 1000, MAX_DT);
    this.elapsed += dt;
    if (!this.reducedMotion) this.motionTime += dt;
    this.onFrame(dt, this.motionTime, deltaMs);
  }
}
