/**
 * Bouton « Son » de l'en-tête ([data-sound-toggle], THE_PLAN §3.5).
 *
 * L'en-tête est dans #page et change à chaque navigation htmx : branchement par délégation sur document,
 * et remise à jour de l'état (aria-pressed) après chaque remplacement. Sans JS, le bouton reste masqué
 * (attribut hidden) : il ne servirait à rien. Ce module ne charge pas Howler : audio/sound.js le fait,
 * à la demande, quand l'utilisateur active le son.
 */
import { on } from '../bridge/events.js';
import { initSound, isEnabled, setEnabled } from '../audio/sound.js';

const SELECTOR = '[data-sound-toggle]';
let initialized = false;

/** Affiche chaque bouton « Son » de la page et reflète l'état du son. */
export function syncSoundToggles() {
  const pressed = String(isEnabled());
  for (const button of document.querySelectorAll(SELECTOR)) {
    if (!(button instanceof HTMLElement)) continue;
    button.hidden = false;
    button.setAttribute('aria-pressed', pressed);
  }
}

/** Branche le bouton. Idempotent. */
export function initSoundToggle() {
  initSound();
  if (!initialized) {
    initialized = true;
    document.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest(SELECTOR) : null;
      if (!button) return;
      // État affiché tout de suite ; le chargement des sons se fait ensuite, sans bloquer.
      setEnabled(!isEnabled());
      syncSoundToggles();
    });
    document.addEventListener('htmx:afterSettle', syncSoundToggles);
    document.addEventListener('htmx:historyRestore', syncSoundToggles);
    on('navigate', syncSoundToggles);
  }
  syncSoundToggles();
}
