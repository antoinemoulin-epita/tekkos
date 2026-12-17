/**
 * Bus d'événements du front : CustomEvent `tekkos:*` sur window (liste : docs/CONTRACTS.md §6).
 * Les événements sont « tirer et oublier » : un écouteur absent ne casse rien.
 */

const PREFIX = 'tekkos:';

/**
 * Émet un événement du bus.
 * @param {string} name nom sans préfixe (ex. 'navigate')
 * @param {object} [detail]
 */
export function emit(name, detail = {}) {
  window.dispatchEvent(new CustomEvent(PREFIX + name, { detail }));
}

/**
 * Écoute un événement du bus.
 * @param {string} name nom sans préfixe
 * @param {(detail: any) => void} handler
 * @returns {() => void} fonction qui retire l'écouteur
 */
export function on(name, handler) {
  const listener = (event) => handler(event.detail);
  window.addEventListener(PREFIX + name, listener);
  return () => window.removeEventListener(PREFIX + name, listener);
}

/**
 * Attend un événement une seule fois, avec un délai maximal facultatif.
 * @param {string} name nom sans préfixe
 * @param {{timeout?: number, signal?: AbortSignal}} [options]
 * @returns {Promise<any>} le detail de l'événement ; rejet si le délai expire ou si le signal est annulé
 */
export function once(name, { timeout, signal } = {}) {
  return new Promise((resolve, reject) => {
    let timer;
    const off = on(name, (detail) => {
      cleanup();
      resolve(detail);
    });
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Annulé', 'AbortError'));
    };
    function cleanup() {
      off();
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }
    if (timeout) {
      timer = setTimeout(() => {
        cleanup();
        reject(new Error(`tekkos:${name} non reçu après ${timeout} ms`));
      }, timeout);
    }
  });
}
