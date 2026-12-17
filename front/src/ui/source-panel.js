/**
 * Panneau HTML de la source (M6, et « Voir le passage le plus proche » de M7).
 *
 * Ouvert sur tekkos:source-open {chunk_id} : appelle GET /source.php?chunk=ID (CONTRACTS §4).
 * - 200 : texte du passage, document, position, lien « Ouvrir le document » ;
 * - 501 (get_chunk de B pas encore livrée) : extrait déjà reçu dans retrieval, notfound ou done ;
 * - 404 : « passage introuvable » ; autre échec : message humain, avec l'extrait s'il est connu.
 * Fermeture : bouton Fermer ou Échap ; émet tekkos:source-close et rend le focus à l'élément d'origine.
 * Un tekkos:source-close venu d'ailleurs (monde 3D) ferme aussi le panneau.
 *
 * Dialogue natif <dialog> ouvert par showModal() : rôle dialog, modal, focus piégé, fond inerte.
 */
import { emit, on } from '../bridge/events.js';
import { createTypeBadge, el } from './dom.js';
import { sourceType } from './format.js';
import { humanError } from './messages.js';

export const SOURCE_URL = '/source.php';

/**
 * Lien vers le fichier d'un document.
 * @param {number} documentId
 */
export function fileUrl(documentId) {
  return `/file.php?doc=${encodeURIComponent(String(documentId))}`;
}

/**
 * Charge un passage.
 * @param {number} chunkId
 * @param {{fetchImpl?: typeof fetch, signal?: AbortSignal}} [options]
 * @returns {Promise<{status: 'ok', source: any} | {status: 'unavailable'} | {status: 'notfound'} | {status: 'error', code: string}>}
 */
export async function fetchSource(chunkId, { fetchImpl = globalThis.fetch, signal } = {}) {
  let response;
  try {
    response = await fetchImpl(`${SOURCE_URL}?chunk=${encodeURIComponent(String(chunkId))}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: 'error', code: 'hors_ligne' };
  }
  if (response.status === 501) return { status: 'unavailable' };
  if (response.status === 404) return { status: 'notfound' };
  const json = (response.headers.get('content-type') ?? '').includes('application/json');
  if (response.status === 401 || (response.ok && !json)) return { status: 'error', code: 'non_connecte' };
  if (!response.ok) return { status: 'error', code: 'erreur' };
  const source = await response.json().catch(() => null);
  return source && typeof source === 'object'
    ? { status: 'ok', source }
    : { status: 'error', code: 'erreur' };
}

/**
 * Contenu du panneau pour un passage.
 * @param {{title?: string, type?: string, mime_type?: string, position?: number, text?: string,
 *   excerpt?: string, document_id?: number, file_url?: string}} source
 * @param {{partial?: boolean}} [options] partial : seul l'extrait est connu
 * @returns {HTMLElement[]}
 */
export function buildSourceContent(source, { partial = false } = {}) {
  const head = el('div', { className: 'flex flex-wrap items-center gap-2' });
  head.append(
    createTypeBadge(sourceType(source)),
    el('h3', { className: 'min-w-0 font-medium wrap-anywhere', text: String(source.title ?? 'Document') }),
  );
  const nodes = [head];
  if (Number.isFinite(source.position)) {
    nodes.push(el('p', { className: 'text-sm text-dim', text: `Passage ${source.position}` }));
  }
  const text = String((partial ? source.excerpt : (source.text ?? source.excerpt)) ?? '');
  const quote = el('blockquote', {
    className:
      'max-h-[50dvh] overflow-y-auto rounded-md border border-line bg-surface-2 p-4 text-sm leading-relaxed whitespace-pre-line wrap-anywhere',
    attrs: { 'data-source-text': '' },
  });
  quote.textContent = text;
  nodes.push(quote);
  if (partial) {
    nodes.push(
      el('p', {
        className: 'text-xs text-dim',
        text: 'Extrait du passage. Le texte complet sera bientôt disponible.',
      }),
    );
  }
  const documentId = Number(source.document_id);
  // Lien local seulement : « //hote » ou « /\\hote » pointeraient vers un autre domaine (constat S15).
  const href =
    typeof source.file_url === 'string' && /^\/(?![/\\])/.test(source.file_url) ? source.file_url : null;
  if (href || Number.isInteger(documentId)) {
    const link = el('a', {
      className: 'btn min-h-11 w-full sm:w-auto',
      attrs: {
        href: href ?? fileUrl(documentId),
        target: '_blank',
        rel: 'noopener',
        'hx-boost': 'false',
        'data-variant': 'outline',
        'data-source-file': '',
      },
    });
    link.append('Ouvrir le document', el('span', { className: 'sr-only', text: ' (nouvel onglet)' }));
    nodes.push(link);
  }
  return nodes;
}

/**
 * Monte le panneau [data-source-panel] de la page.
 * @param {HTMLElement} root #page
 * @param {{fetchImpl?: typeof fetch}} [options]
 * @returns {() => void}
 */
export function mountSourcePanel(root, { fetchImpl } = {}) {
  const dialog = root.querySelector('[data-source-panel]');
  if (!(dialog instanceof HTMLElement)) return () => {};
  const body = dialog.querySelector('[data-source-body]');
  const closeButton = dialog.querySelector('[data-source-close]');
  if (!(body instanceof HTMLElement)) return () => {};

  /** Passages déjà reçus (retrieval, notfound, done), pour le repli sur l'extrait. */
  const known = new Map();
  /** @type {Element | null} */
  let opener = null;
  /** @type {AbortController | null} */
  let controller = null;
  let isOpen = false;

  /** @param {any} detail */
  const remember = (detail) => {
    for (const list of [detail?.top, detail?.sources]) {
      if (!Array.isArray(list)) continue;
      for (const item of list)
        if (item && item.chunk_id !== undefined) known.set(Number(item.chunk_id), item);
    }
  };

  function show() {
    if (isOpen) return;
    isOpen = true;
    const native = /** @type {HTMLDialogElement} */ (dialog);
    if (typeof native.showModal === 'function') {
      if (!native.open) native.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  /**
   * @param {number} chunkId
   */
  async function open(chunkId) {
    if (!Number.isFinite(chunkId)) return;
    if (!isOpen) {
      const active = document.activeElement;
      opener = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    controller?.abort();
    const current = new AbortController();
    controller = current;
    body.setAttribute('aria-busy', 'true');
    body.replaceChildren(el('p', { className: 'text-dim', text: 'Chargement du passage…' }));
    show();
    (closeButton instanceof HTMLElement ? closeButton : dialog).focus();

    const cached = known.get(chunkId);
    let result;
    try {
      result = await fetchSource(chunkId, { fetchImpl, signal: current.signal });
    } catch {
      return; // annulé : un autre passage est demandé ou le panneau est fermé
    }
    if (current.signal.aborted || controller !== current) return;
    body.removeAttribute('aria-busy');

    if (result.status === 'ok') {
      body.replaceChildren(...buildSourceContent({ ...cached, ...result.source }));
    } else if (cached && result.status !== 'notfound') {
      body.replaceChildren(...buildSourceContent(cached, { partial: true }));
      if (result.status === 'error') {
        body.prepend(
          el('p', { className: 'text-sm', attrs: { role: 'alert' }, text: humanError(result.code) }),
        );
      }
    } else {
      const code = result.status === 'error' ? result.code : 'introuvable';
      body.replaceChildren(el('p', { attrs: { role: 'alert' }, text: humanError(code) }));
    }
  }

  /**
   * @param {{emitEvent?: boolean}} [options]
   */
  function close({ emitEvent = true } = {}) {
    if (!isOpen) return;
    isOpen = false;
    controller?.abort();
    controller = null;
    const native = /** @type {HTMLDialogElement} */ (dialog);
    if (typeof native.close === 'function' && native.open) native.close();
    else dialog.removeAttribute('open');
    if (opener && opener.isConnected) opener.focus();
    opener = null;
    if (emitEvent) emit('source-close', {});
  }

  /** @param {Event} event */
  const onCancel = (event) => {
    event.preventDefault();
    close();
  };
  /** @param {KeyboardEvent} event */
  const onKey = (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
  };
  // Fermeture par le navigateur (formulaire method="dialog", etc.) : état remis en ordre.
  const onNativeClose = () => close();
  const onCloseClick = () => close();

  dialog.addEventListener('cancel', onCancel);
  dialog.addEventListener('keydown', onKey);
  dialog.addEventListener('close', onNativeClose);
  closeButton?.addEventListener('click', onCloseClick);
  const offs = [
    on('retrieval', remember),
    on('notfound', remember),
    on('answer-done', remember),
    on('source-open', (detail) => open(Number(detail?.chunk_id))),
    on('source-close', () => close({ emitEvent: false })),
    on('ask', () => close()),
  ];

  return () => {
    offs.forEach((off) => off());
    dialog.removeEventListener('cancel', onCancel);
    dialog.removeEventListener('keydown', onKey);
    dialog.removeEventListener('close', onNativeClose);
    closeButton?.removeEventListener('click', onCloseClick);
    controller?.abort();
    if (isOpen) close();
  };
}
