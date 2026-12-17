/**
 * Cycle de vie des pages avec htmx (hx-boost, hx-select="#page").
 * Le canvas #world est hors de #page : il n'est jamais remplacé. À chaque nouvelle page :
 * on démonte le contrôleur précédent, on monte le suivant, on place le focus et on émet tekkos:navigate.
 */
import { emit } from './events.js';

/** @type {Map<string, (root: HTMLElement) => (void | (() => void))>} */
const controllers = new Map();
let current = { page: null, root: null, unmount: null };

/**
 * Déclare le contrôleur d'une page (valeur de data-page sur #page).
 * Le contrôleur reçoit #page et peut renvoyer une fonction de démontage.
 * @param {string} page
 * @param {(root: HTMLElement) => (void | (() => void))} mount
 */
export function registerPage(page, mount) {
  controllers.set(page, mount);
}

function mountCurrent({ focus }) {
  const root = document.getElementById('page');
  // Montage idempotent : lors d'un retour arrière, htmx émet afterSettle puis historyRestore pour le même #page.
  if (!root || root === current.root) return;
  const page = root.dataset.page ?? '';
  const from = current.page;

  try {
    current.unmount?.();
  } catch (error) {
    console.error(error);
  }
  current = { page, root, unmount: null };

  const mount = controllers.get(page);
  if (mount) {
    const unmount = mount(root);
    current.unmount = typeof unmount === 'function' ? unmount : null;
  }

  if (focus) {
    // Après une navigation : focus sur le message flash s'il y en a un, sinon sur le titre de la page.
    const target =
      root.querySelector('[data-flash] [role="alert"], [data-flash] .alert') ?? root.querySelector('h1');
    if (target) {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: false });
    }
  }

  emit('navigate', { page, from });
}

/** Branche le cycle de vie sur les événements htmx. */
export function initPages() {
  document.addEventListener('htmx:afterSettle', (event) => {
    const target = event.detail?.target ?? event.target;
    if (target instanceof HTMLElement && target.id === 'page') mountCurrent({ focus: true });
  });
  document.addEventListener('htmx:historyRestore', () => mountCurrent({ focus: true }));
  mountCurrent({ focus: false });
}
