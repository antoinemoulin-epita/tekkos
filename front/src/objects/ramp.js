/**
 * Transitions internes des objets du monde, avancées par update(dt) : pas de GSAP, pas de
 * requestAnimationFrame, aucune allocation par image. Elles servent aux méthodes « tout-en-un »
 * (dissolveTo, travelTo, fadeOut…) ; les séquences qui veulent un contrôle fin (scrub, étiquettes)
 * animent directement les propriétés publiques des objets avec GSAP.
 *
 * Le temps vient du dt réel de la boucle (il avance aussi en mouvement réduit), et World.freezeAt()
 * passe un grand dt : une transition en cours y atteint sa valeur d'arrivée.
 */

/** @param {number} k */
export const linear = (k) => k;
/** @param {number} k */
export const easeOutCubic = (k) => 1 - (1 - k) ** 3;
/** @param {number} k */
export const easeInOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
/** @param {number} k */
export const easeInCubic = (k) => k * k * k;

export class Ramp {
  /** @param {number} [value] valeur de départ */
  constructor(value = 0) {
    this.value = value;
    this.from = value;
    this.to = value;
    this.duration = 0;
    this.elapsed = 0;
    this.active = false;
    /** @type {(k: number) => number} */
    this.ease = easeInOutCubic;
    /** @type {(() => void) | null} */
    this._resolve = null;
  }

  /**
   * Part de la valeur courante vers `to`. Une transition en cours est abandonnée (sa promesse est résolue).
   * @param {number} to
   * @param {number} duration secondes ; 0 : saut immédiat
   * @param {(k: number) => number} [ease]
   * @returns {Promise<void>} résolue à l'arrivée, ou quand la transition est interrompue
   */
  start(to, duration, ease = easeInOutCubic) {
    this._settle();
    this.from = this.value;
    this.to = to;
    this.duration = Math.max(0, duration);
    this.elapsed = 0;
    this.ease = ease;
    if (this.duration === 0) {
      this.value = to;
      this.active = false;
      return Promise.resolve();
    }
    this.active = true;
    return new Promise((resolve) => {
      this._resolve = resolve;
    });
  }

  /**
   * Fixe la valeur et arrête la transition (promesse en attente résolue).
   * @param {number} value
   */
  set(value) {
    this.value = value;
    this.active = false;
    this._settle();
  }

  /**
   * Avance la transition.
   * @param {number} dt secondes
   * @returns {boolean} vrai si la valeur a changé
   */
  step(dt) {
    if (!this.active) return false;
    this.elapsed += dt;
    const k = Math.min(1, this.elapsed / this.duration);
    this.value = this.from + (this.to - this.from) * this.ease(k);
    if (k >= 1) {
      this.active = false;
      this._settle();
    }
    return true;
  }

  _settle() {
    const resolve = this._resolve;
    this._resolve = null;
    resolve?.();
  }
}

/**
 * Pas d'approche exponentielle indépendant de la cadence : value += (target - value) * approach(dt, rate).
 * @param {number} dt
 * @param {number} rate plus grand : plus rapide
 */
export function approach(dt, rate) {
  return 1 - Math.exp(-dt * rate);
}
