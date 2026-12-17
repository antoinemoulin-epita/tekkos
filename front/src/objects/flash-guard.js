/**
 * Garde-fou des clignements (WCAG 2.3.1, THE_PLAN §3.4 : pas plus de 3 flashs par seconde).
 *
 * Filtre une intensité lumineuse 0 à 1 avant qu'elle n'atteigne un shader : un « flash » commence quand
 * l'intensité se remet à monter après avoir baissé. Une nouvelle montée n'est permise que si la précédente
 * a commencé il y a au moins 1/3 s ; sinon l'intensité reste à son niveau (elle peut baisser, jamais
 * remonter). Quelle que soit la façon dont une séquence anime la lueur (yoyo trop rapide, valeurs
 * aléatoires), la sortie ne dépasse donc jamais 3 montées par seconde.
 */

export const MAX_FLASHES_PER_SECOND = 3;
/** Écart minimal entre deux montées (s), avec une marge pour les arrondis de la boucle. */
const MIN_INTERVAL = 1 / MAX_FLASHES_PER_SECOND - 1e-3;
/** Variation en dessous de laquelle l'intensité est considérée comme stable. */
const STILL = 1e-4;

export class FlashGuard {
  constructor() {
    /** Intensité filtrée (à envoyer au shader). */
    this.value = 0;
    /** Nombre de montées laissées passer depuis la création (tests, mesures). */
    this.onsets = 0;
    this._rising = false;
    this._sinceOnset = Infinity;
  }

  /**
   * @param {number} desired intensité voulue, 0 à 1
   * @param {number} dt secondes depuis l'image précédente
   * @returns {number} intensité filtrée
   */
  step(desired, dt) {
    this._sinceOnset += Math.max(0, dt);
    const target = Math.max(0, Math.min(1, Number.isFinite(desired) ? desired : 0));
    if (target > this.value + STILL) {
      if (!this._rising) {
        // Nouvelle montée : refusée tant que la précédente est trop récente.
        if (this._sinceOnset < MIN_INTERVAL) return this.value;
        this._rising = true;
        this._sinceOnset = 0;
        this.onsets++;
      }
    } else if (target < this.value - STILL) {
      this._rising = false;
    }
    this.value = target;
    return this.value;
  }

  /** Remet à zéro (aucune lueur, prochaine montée permise tout de suite). */
  reset() {
    this.value = 0;
    this._rising = false;
    this._sinceOnset = Infinity;
  }
}
