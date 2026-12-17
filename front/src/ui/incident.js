/**
 * Bandeau de la panne et de la bascule (M9, côté interface ; la 3D écoute le même tekkos:incident).
 *
 * - tekkos:incident {from, to, reason} : bandeau « Fournisseur principal indisponible, bascule vers le
 *   secours. » en haut de la zone de réponse du chat (role="status", construit en DOM) ;
 * - premier tekkos:token (ou réponse complète) après l'incident : le bandeau devient une pastille
 *   « Secours : <fournisseur> », placée dans l'en-tête de la réponse ;
 * - nouvelle question : plus de bandeau ; erreur ou « introuvable » pendant la bascule : le bandeau
 *   s'efface (le message de l'erreur ou de M7 dit la suite).
 * Aucune information n'existe seulement dans la 3D : le prisme fracturé double ce bandeau.
 */
import { on } from '../bridge/events.js';
import { el } from './dom.js';

export const FAILOVER_TEXT = 'Fournisseur principal indisponible, bascule vers le secours.';

/** Noms affichés des fournisseurs connus (CONTRACTS §8 : LLM_PROVIDER, LLM_FALLBACK_PROVIDER). */
const PROVIDER_NAMES = Object.freeze({
  anthropic: 'Anthropic',
  claude: 'Claude',
  cohere: 'Cohere',
  gemini: 'Gemini',
  google: 'Google',
  groq: 'Groq',
  mistral: 'Mistral',
  ollama: 'Ollama',
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
});

/**
 * Nom lisible d'un fournisseur (identifiant du serveur), 40 caractères au plus.
 * @param {unknown} id
 * @returns {string}
 */
export function providerName(id) {
  const raw = typeof id === 'string' ? id.trim() : '';
  if (raw === '') return 'fournisseur de secours';
  const known = PROVIDER_NAMES[/** @type {keyof typeof PROVIDER_NAMES} */ (raw.toLowerCase())];
  return known ?? raw.slice(0, 40);
}

/**
 * @typedef {{phase: 'idle' | 'failover' | 'backup', from: string | null, to: string | null}} IncidentState
 */

/** @type {IncidentState} */
export const IDLE = Object.freeze({ phase: 'idle', from: null, to: null });

/**
 * État du bandeau après un événement (logique pure, testée par Vitest).
 * @param {IncidentState} state
 * @param {{type: 'ask' | 'incident' | 'token' | 'done' | 'notfound' | 'error', detail?: any}} event
 * @returns {IncidentState}
 */
export function nextIncidentState(state, event) {
  switch (event.type) {
    case 'ask':
      return IDLE;
    case 'incident':
      return {
        phase: 'failover',
        from: typeof event.detail?.from === 'string' ? event.detail.from : null,
        to: typeof event.detail?.to === 'string' ? event.detail.to : null,
      };
    case 'token':
    case 'done':
      return state.phase === 'failover' ? { ...state, phase: 'backup' } : state;
    case 'notfound':
    case 'error':
      return state.phase === 'failover' ? IDLE : state;
    default:
      return state;
  }
}

/**
 * Texte affiché pour un état (null : rien).
 * @param {IncidentState} state
 */
export function incidentText(state) {
  if (state.phase === 'failover') return FAILOVER_TEXT;
  if (state.phase === 'backup') return `Secours : ${providerName(state.to)}`;
  return null;
}

/**
 * Monte le bandeau dans la zone de réponse du chat.
 * @param {HTMLElement} container [data-chat-result]
 * @returns {() => void}
 */
export function mountIncident(container) {
  /** @type {IncidentState} */
  let state = IDLE;
  /** @type {HTMLElement | null} */
  let node = null;

  function render() {
    const text = incidentText(state);
    if (text === null) {
      node?.remove();
      node = null;
      return;
    }
    if (state.phase === 'failover') {
      if (!node?.isConnected || node.dataset.incident !== 'failover') {
        node?.remove();
        node = el('div', {
          className: 'alert border-alert/60',
          attrs: { role: 'status', 'data-incident': 'failover' },
        });
        node.append(el('p', { attrs: { 'data-incident-text': '' } }));
        container.prepend(node);
      }
    } else {
      node?.remove();
      node = el('p', { className: 'm-0', attrs: { role: 'status', 'data-incident': 'backup' } });
      node.append(
        el('span', {
          className: 'badge rounded-md border border-line bg-surface-2 px-2 py-0.5 text-xs text-ink',
          attrs: { 'data-incident-text': '' },
        }),
      );
      // Pastille dans l'en-tête de la réponse (créée par ui/chat.js avant ce rendu) ; sinon en tête de zone.
      const header = container.querySelector('[data-status="answered"] header');
      if (header) header.append(node);
      else container.prepend(node);
    }
    // Texte posé après l'insertion : la zone role="status" l'annonce.
    const target = node.querySelector('[data-incident-text]');
    if (target) target.textContent = text;
  }

  /** @param {Parameters<typeof nextIncidentState>[1]} event */
  const dispatch = (event) => {
    const next = nextIncidentState(state, event);
    if (next === state) return;
    state = next;
    render();
  };

  const offs = [
    on('ask', () => dispatch({ type: 'ask' })),
    on('incident', (detail) => dispatch({ type: 'incident', detail })),
    on('token', () => dispatch({ type: 'token' })),
    on('answer-done', () => dispatch({ type: 'done' })),
    on('notfound', () => dispatch({ type: 'notfound' })),
    on('error', (detail) => {
      if (detail?.source === 'chat') dispatch({ type: 'error' });
    }),
  ];
  return () => {
    offs.forEach((off) => off());
    node?.remove();
    node = null;
  };
}
