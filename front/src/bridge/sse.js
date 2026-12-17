/**
 * Flux de la question : POST /chat_stream.php lu avec fetch, puis événements tekkos:* (CONTRACTS §5 et §6).
 *
 * Pourquoi fetch et pas EventSource : EventSource ne fait que des GET, sans en-tête. Une question coûte un
 * appel payant au modèle : elle passe par POST avec le jeton CSRF, pour qu'un simple lien ne puisse pas
 * la déclencher (THE_PLAN §4.7).
 *
 * Correspondance des événements du serveur :
 *   retrieval -> tekkos:retrieval, token -> tekkos:token, incident -> tekkos:incident,
 *   done -> tekkos:answer-done, notfound -> tekkos:notfound, error -> tekkos:error {code, message, source: 'chat'}.
 *
 * Une seule question à la fois : une nouvelle question, une navigation (tekkos:navigate) ou cancelChat()
 * annulent la précédente (AbortController). Un flux annulé n'émet plus rien.
 */
import { emit, on } from './events.js';
import { csrfToken } from './csrf.js';
import { errorFromBody, humanError } from '../ui/messages.js';

export const STREAM_URL = '/chat_stream.php';

/** Sans aucun octet pendant ce délai (le serveur envoie « : ping » toutes les 15 s), le flux est abandonné. */
export const IDLE_TIMEOUT_MS = 35_000;

/** Après l'événement final, délai laissé au serveur pour fermer le flux avant que le navigateur le coupe. */
const DRAIN_TIMEOUT_MS = 2_000;

/** Événements du serveur et nom de l'événement tekkos:* émis. */
const EVENT_NAMES = Object.freeze({
  retrieval: 'retrieval',
  token: 'token',
  incident: 'incident',
  done: 'answer-done',
  notfound: 'notfound',
  error: 'error',
});

/** Événements qui terminent une réponse. */
const FINAL_EVENTS = new Set(['done', 'notfound', 'error']);

/**
 * Parseur SSE incrémental (spécification WHATWG « server-sent events », partie interprétation du flux).
 * Accepte des morceaux de texte coupés n'importe où : au milieu d'une ligne, entre \r et \n, au milieu
 * d'un événement. Fins de ligne CRLF, LF ou CR. Les commentaires (« : ping ») sont ignorés.
 * Un événement sans ligne data n'est pas émis.
 */
export class SseParser {
  constructor() {
    this.buffer = '';
    this.eventType = '';
    this.data = [];
    this.started = false;
    this.pendingCR = false;
  }

  /**
   * Ajoute un morceau de texte et renvoie les événements complets.
   * @param {string} chunk
   * @returns {Array<{event: string, data: string}>}
   */
  push(chunk) {
    let text = chunk;
    if (!this.started && text.length > 0) {
      this.started = true;
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    }
    // Un \r en fin de morceau précédent suivi d'un \n : c'est une seule fin de ligne (CRLF coupé en deux).
    if (this.pendingCR) {
      this.pendingCR = false;
      if (text.startsWith('\n')) text = text.slice(1);
    }
    this.buffer += text;
    const events = [];
    let start = 0;
    for (let i = 0; i < this.buffer.length; i += 1) {
      const char = this.buffer[i];
      if (char !== '\n' && char !== '\r') continue;
      const line = this.buffer.slice(start, i);
      if (char === '\r') {
        if (i + 1 < this.buffer.length) {
          if (this.buffer[i + 1] === '\n') i += 1;
        } else {
          this.pendingCR = true;
        }
      }
      start = i + 1;
      const event = this.#line(line);
      if (event) events.push(event);
    }
    this.buffer = this.buffer.slice(start);
    return events;
  }

  /**
   * Fin du flux : selon la spécification, un événement non terminé par une ligne vide est abandonné.
   * @returns {Array<{event: string, data: string}>}
   */
  end() {
    this.buffer = '';
    this.eventType = '';
    this.data = [];
    return [];
  }

  /** @param {string} line */
  #line(line) {
    if (line === '') return this.#dispatch();
    if (line.startsWith(':')) return null;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') this.eventType = value;
    else if (field === 'data') this.data.push(value);
    // « id » et « retry » ne servent pas : le flux d'une question n'est jamais repris.
    return null;
  }

  #dispatch() {
    const event =
      this.data.length > 0 ? { event: this.eventType || 'message', data: this.data.join('\n') } : null;
    this.eventType = '';
    this.data = [];
    return event;
  }
}

/**
 * Transforme un événement SSE brut en événement tekkos:*. Données JSON invalides : événement ignoré.
 * @param {{event: string, data: string}} raw
 * @returns {{name: string, detail: any, final: boolean} | null}
 */
export function toBusEvent(raw) {
  const name = EVENT_NAMES[raw.event];
  if (!name) return null;
  let detail;
  try {
    detail = JSON.parse(raw.data);
  } catch {
    return null;
  }
  if (!detail || typeof detail !== 'object') return null;
  if (raw.event === 'error') {
    const code = typeof detail.code === 'string' ? detail.code : 'erreur';
    const message =
      typeof detail.message === 'string' && detail.message.trim() !== '' ? detail.message : humanError(code);
    detail = { code, message, source: 'chat' };
  }
  if (raw.event === 'token' && typeof detail.t !== 'string') return null;
  return { name, detail, final: FINAL_EVENTS.has(raw.event) };
}

/** @type {AbortController | null} */
let current = null;

/** Annule la question en cours (s'il y en a une). Aucun événement n'est émis pour un flux annulé. */
export function cancelChat() {
  current?.abort();
  current = null;
}

/** @returns {boolean} une question est en cours */
export function isStreaming() {
  return current !== null;
}

/**
 * Pose une question et émet les événements du flux. Annule la question précédente.
 * @param {string} question
 * @param {{signal?: AbortSignal, fetchImpl?: typeof fetch, idleTimeout?: number}} [options]
 * @returns {Promise<'done' | 'notfound' | 'error' | 'aborted'>} comment le flux s'est terminé
 */
export async function streamChat(
  question,
  { signal, fetchImpl = globalThis.fetch, idleTimeout = IDLE_TIMEOUT_MS } = {},
) {
  cancelChat();
  const controller = new AbortController();
  current = controller;
  const onOuterAbort = () => controller.abort();
  signal?.addEventListener('abort', onOuterAbort, { once: true });
  if (signal?.aborted) controller.abort();

  let timer;
  let timedOut = false;
  const armIdle = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, idleTimeout);
  };

  /** @param {string} code @param {string} [message] */
  const fail = (code, message) => {
    if (controller.signal.aborted && !timedOut) return 'aborted';
    emit('error', { code, message: message ?? humanError(code), source: 'chat' });
    return 'error';
  };

  try {
    armIdle();
    const body = new URLSearchParams({ question });
    let response;
    try {
      response = await fetchImpl(STREAM_URL, {
        method: 'POST',
        body,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'text/event-stream', 'X-CSRF-Token': csrfToken() },
        signal: controller.signal,
      });
    } catch {
      return timedOut ? fail('delai_depasse') : fail('hors_ligne');
    }

    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !type.includes('text/event-stream')) {
      let json = null;
      if (type.includes('application/json')) json = await response.json().catch(() => null);
      // Session expirée : une redirection vers la page de connexion (HTML) peut arriver à la place du flux.
      const status = response.ok ? 401 : response.status;
      const { code, message } = errorFromBody(json, status);
      return fail(code, message);
    }
    if (!response.body) return fail('flux_interrompu');

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const parser = new SseParser();
    const abortRead = () => reader.cancel().catch(() => {});
    controller.signal.addEventListener('abort', abortRead, { once: true });

    /** Événement final reçu : on lit la fin du flux sans rien émettre, pour que le serveur ferme proprement. */
    /** @type {'done' | 'notfound' | 'error' | null} */
    let final = null;
    for (;;) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch {
        if (final) return final;
        return timedOut ? fail('delai_depasse') : fail('flux_interrompu');
      }
      if (final && (chunk.done || controller.signal.aborted)) return final;
      if (controller.signal.aborted) return timedOut ? fail('delai_depasse') : 'aborted';
      if (chunk.done) break;
      if (final) continue;
      armIdle();
      for (const raw of parser.push(decoder.decode(chunk.value, { stream: true }))) {
        const event = toBusEvent(raw);
        if (!event) continue;
        if (controller.signal.aborted) return 'aborted';
        emit(event.name, event.detail);
        if (event.final) {
          final = /** @type {'done' | 'notfound' | 'error'} */ (raw.event);
          // La question est finie : une nouvelle question ne doit plus annuler cette lecture de fin.
          if (current === controller) current = null;
          clearTimeout(timer);
          timer = setTimeout(() => controller.abort(), DRAIN_TIMEOUT_MS);
          break;
        }
      }
    }
    for (const raw of parser.push(decoder.decode())) {
      const event = toBusEvent(raw);
      if (event && !controller.signal.aborted) {
        emit(event.name, event.detail);
        if (event.final) return /** @type {any} */ (raw.event);
      }
    }
    // Flux fermé sans done, notfound ni error : réponse incomplète.
    return fail('flux_interrompu');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
    if (current === controller) current = null;
  }
}

// Une navigation (htmx) annule la question en cours : aucun flux ne reste ouvert derrière une autre page.
on('navigate', () => cancelChat());
