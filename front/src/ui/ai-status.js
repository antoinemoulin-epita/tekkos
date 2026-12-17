/**
 * Statut IA en administration (/admin/status.php, M9) : l'interrupteur de panne simulée sans rechargement.
 *
 * Sans JS (ou si la réponse JSON échoue) : le formulaire POST classique et la page de confirmation font
 * tout. Avec JS, quand la fonction de C existe (formulaire présent, interrupteur actif) :
 * - « Rétablir le fournisseur principal » part en fetch POST (en-tête X-CSRF-Token, Accept JSON) ;
 * - la réponse ({providers, providers_error, chaos: {on, until, available}}) met à jour [data-chaos-state],
 *   le texte d'état (role="status") et les actions, sans recharger la page ;
 * - « Simuler une panne » reste un lien vers la page de confirmation (action risquée : deux étapes).
 * Aujourd'hui (C-05 pas encore livrée), l'interrupteur est désactivé : ce module ne fait rien.
 */
import { csrfToken } from '../bridge/csrf.js';
import { registerPage } from '../bridge/pages.js';
import { el } from './dom.js';

export const STATUS_URL = '/admin/status.php';

const TIME = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/**
 * Heure d'expiration au format français (« 14:32 »), depuis 'Y-m-d H:i:s' ; null si illisible.
 * @param {unknown} until
 */
export function untilText(until) {
  if (typeof until !== 'string' || until === '') return null;
  const date = new Date(until.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : TIME.format(date);
}

/**
 * Valeur de data-chaos-state et texte d'état pour une réponse JSON.
 * @param {{on?: boolean | null, until?: string | null}} chaos
 * @returns {{state: 'on' | 'off' | 'unknown', text: string}}
 */
export function chaosView(chaos) {
  if (chaos?.on === true) {
    const at = untilText(chaos.until);
    return {
      state: 'on',
      text: at ? `Panne simulée en cours. Elle se coupe seule à ${at}.` : 'Panne simulée en cours.',
    };
  }
  if (chaos?.on === false) {
    return { state: 'off', text: 'Aucune panne simulée : le fournisseur principal répond normalement.' };
  }
  return {
    state: 'unknown',
    text: "État de la panne simulée inconnu : il n'est pas encore lisible. Vous pouvez la lancer ou l'arrêter.",
  };
}

/**
 * @param {HTMLElement} root #page
 * @param {{fetchImpl?: typeof fetch}} [deps]
 * @returns {() => void}
 */
export function mountAiStatus(root, { fetchImpl = globalThis.fetch } = {}) {
  const box = root.querySelector('[data-chaos]');
  const label = box?.querySelector('[data-chaos-label]');
  if (!(box instanceof HTMLElement) || !(label instanceof HTMLElement)) return () => {};
  let busy = false;

  /** @param {{on?: boolean | null, until?: string | null}} chaos */
  function render(chaos) {
    const view = chaosView(chaos);
    box.dataset.chaosState = view.state;
    label.textContent = view.text;
    const actions = label.nextElementSibling;
    if (!(actions instanceof HTMLElement)) return;
    const nodes = [];
    if (view.state !== 'on') {
      nodes.push(
        el('a', {
          className: 'btn min-h-11',
          text: 'Simuler une panne',
          attrs: { href: `${STATUS_URL}?confirm=on`, 'data-variant': 'destructive' },
        }),
      );
    }
    if (view.state !== 'off') {
      const form = el('form', { className: 'm-0', attrs: { method: 'post', action: STATUS_URL } });
      form.append(
        el('input', { attrs: { type: 'hidden', name: '_csrf', value: csrfToken() } }),
        el('input', { attrs: { type: 'hidden', name: 'state', value: 'off' } }),
        el('button', {
          className: 'btn min-h-11 w-full sm:w-auto',
          text: 'Rétablir le fournisseur principal',
          attrs: { type: 'submit', 'data-variant': 'outline' },
        }),
      );
      nodes.push(form);
    }
    actions.replaceChildren(...nodes);
  }

  /** Capture : passe avant htmx (hx-boost). Échec : le POST classique prend le relais. */
  const onSubmit = async (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !box.contains(form)) return;
    const state = form.querySelector('input[name="state"]');
    if (!(state instanceof HTMLInputElement) || busy) return;
    event.preventDefault();
    event.stopPropagation();
    busy = true;
    const button = form.querySelector('button[type="submit"]');
    if (button instanceof HTMLButtonElement) button.disabled = true;
    try {
      const response = await fetchImpl(STATUS_URL, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken() },
        body: new FormData(form),
      });
      const data = response.ok ? await response.json().catch(() => null) : null;
      if (!data?.chaos) throw new Error('réponse inattendue');
      render(data.chaos);
    } catch {
      busy = false;
      // Repli : envoi classique (redirection et message flash côté serveur).
      HTMLFormElement.prototype.submit.call(form);
      return;
    }
    busy = false;
  };
  root.addEventListener('submit', onSubmit, { capture: true });
  return () => root.removeEventListener('submit', onSubmit, { capture: true });
}

registerPage('admin', (root) => mountAiStatus(root));
