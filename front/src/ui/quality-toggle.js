/**
 * Menu « Effets » du pied de page : choix du niveau de qualité du monde 3D, mémorisé.
 *
 * Branché par délégation d'événements sur tout élément [data-quality-menu] (le pied de page est dans
 * #page et change à chaque navigation htmx). Le menu contient un <select name="quality"> ou des boutons
 * radio name="quality", valeurs : auto, ultra, haute, basse, repli. Il reste masqué (attribut hidden)
 * tant que ce module ne l'a pas affiché : sans JS, il ne servirait à rien.
 * Un élément [data-quality-current] facultatif reçoit le niveau effectif (texte).
 *
 * Ce module ne touche pas au monde : il appelle boot/quality.js, qui émet tekkos:quality.
 */
import { on } from '../bridge/events.js';
import {
  clearQualityPreference,
  detectQuality,
  getQuality,
  getQualityPreference,
  isLevel,
  setQuality,
} from '../boot/quality.js';

/** Libellés affichés dans [data-quality-current]. */
export const LEVEL_LABELS = Object.freeze({
  ultra: 'ultra',
  haute: 'haute',
  basse: 'basse',
  repli: 'sans 3D',
});

let initialized = false;

/** Met chaque menu de la page à jour (valeur choisie, niveau effectif) et l'affiche. */
export function syncQualityMenus() {
  const preference = getQualityPreference() ?? 'auto';
  const level = getQuality();
  for (const menu of document.querySelectorAll('[data-quality-menu]')) {
    if (menu instanceof HTMLElement) menu.hidden = false;
    for (const field of menu.querySelectorAll('select[name="quality"]')) {
      /** @type {HTMLSelectElement} */ (field).value = preference;
    }
    for (const field of menu.querySelectorAll('input[name="quality"]')) {
      const input = /** @type {HTMLInputElement} */ (field);
      input.checked = input.value === preference;
    }
    const current = menu.querySelector('[data-quality-current]');
    if (current) current.textContent = level ? LEVEL_LABELS[level] : '';
  }
}

/**
 * Applique un choix du menu.
 * @param {string} value auto, ultra, haute, basse ou repli
 */
export function chooseQuality(value) {
  if (value === 'auto') {
    clearQualityPreference();
    // Nouvelle détection sans l'URL ni la préférence effacée ; setQuality émet le changement s'il y en a un.
    setQuality(detectQuality({ search: '', commit: false }).level, 'auto');
  } else if (isLevel(value)) {
    setQuality(value, 'user');
  }
  syncQualityMenus();
}

/** Branche le menu. Idempotent. */
export function initQualityToggle() {
  if (initialized) return;
  initialized = true;

  document.addEventListener('change', (event) => {
    const field = event.target;
    if (!(field instanceof HTMLSelectElement || field instanceof HTMLInputElement)) return;
    if (field.name !== 'quality' || !field.closest('[data-quality-menu]')) return;
    chooseQuality(field.value);
  });

  // Le menu n'a pas d'action serveur : Entrée dans le formulaire ne doit rien envoyer (ni htmx ni POST).
  document.addEventListener(
    'submit',
    (event) => {
      const form = event.target;
      if (form instanceof HTMLFormElement && form.matches('[data-quality-menu]')) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );

  on('navigate', syncQualityMenus);
  on('quality', syncQualityMenus);
  syncQualityMenus();
}
