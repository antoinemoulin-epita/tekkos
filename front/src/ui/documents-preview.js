/**
 * Page Documents : survol ou focus d'un document de la liste, côté interface (l'aperçu en particules est
 * joué par sequences/documents-preview.js, dans le monde).
 *
 * Au survol (souris ou stylet) ou au focus d'un élément li[data-document-id], après une courte intention
 * (140 ms), le fichier est lu sur notre domaine (GET /file.php?doc=ID, contrôle du propriétaire côté
 * serveur ; aucune autre origine) et passé au monde par tekkos:document-preview {document_id, file, type,
 * title}. Quitter le document émet {document_id: null}. Un survol rapide de plusieurs documents annule la
 * lecture en cours (AbortController) ; les quatre derniers fichiers lus sont gardés pour un retour immédiat.
 *
 * Rien n'est fait sans monde prêt (niveau repli, chargement), en mouvement réduit, ni sous 1100 px (pas de
 * zone de la scène à côté de la liste). Délégation d'événements sur #page : la liste rechargée après un
 * dépôt (refreshList) reste couverte. Purement décoratif : aucune information n'existe que dans la 3D.
 */
import { emit } from '../bridge/events.js';
import { fileUrl } from './source-panel.js';

/** Intention de survol avant de lire le fichier (ms). */
export const HOVER_INTENT_MS = 140;
/** Fichiers gardés en mémoire (retour immédiat sur un document déjà survolé). */
const CACHE_SIZE = 4;
/** Taille maximale d'un fichier lu pour l'aperçu (octets) : au-delà, pas d'aperçu. */
const MAX_PREVIEW_BYTES = 12 * 1024 * 1024;
const WIDE = '(min-width: 1100px)';
const REDUCED = '(prefers-reduced-motion: reduce)';

/**
 * Vrai si l'aperçu peut se jouer : monde prêt, grand écran, sans mouvement réduit.
 * @param {{world?: string, wide?: boolean, reduced?: boolean}} input
 */
export function previewAllowed({ world, wide, reduced }) {
  return world === 'ready' && Boolean(wide) && !reduced;
}

/**
 * Type d'un document de la liste d'après sa pastille (PDF, DOCX, TXT).
 * @param {Element} item
 * @returns {'pdf' | 'docx' | 'txt' | ''}
 */
export function itemType(item) {
  const text = item.querySelector('.badge')?.textContent?.trim().toLowerCase() ?? '';
  return text === 'pdf' || text === 'docx' || text === 'txt' ? text : '';
}

/**
 * Monte l'aperçu sur la page Documents.
 * @param {HTMLElement} root #page
 * @param {{fetchImpl?: typeof fetch, matchMedia?: (q: string) => {matches: boolean}}} [deps]
 * @returns {() => void}
 */
export function mountDocumentsPreview(root, { fetchImpl = globalThis.fetch, matchMedia } = {}) {
  const media = matchMedia ?? ((q) => globalThis.matchMedia?.(q) ?? { matches: false });
  /** @type {Map<number, Blob>} */
  const cache = new Map();
  /** @type {Element | null} */
  let item = null;
  /** @type {AbortController | null} */
  let controller = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  let shown = false;

  const allowed = () =>
    previewAllowed({
      world: document.documentElement.dataset.world,
      wide: media(WIDE).matches,
      reduced: media(REDUCED).matches,
    });

  /** @param {EventTarget | null} target */
  const itemOf = (target) =>
    target instanceof Element ? target.closest('[data-documents] > li[data-document-id]') : null;

  function cancel() {
    if (timer) clearTimeout(timer);
    timer = null;
    controller?.abort();
    controller = null;
  }

  function leave() {
    cancel();
    item = null;
    if (!shown) return;
    shown = false;
    emit('document-preview', { document_id: null });
  }

  /** @param {Element} next */
  function enter(next) {
    if (next === item) return;
    cancel();
    item = next;
    if (!allowed()) return;
    const id = Number(next.getAttribute('data-document-id'));
    if (!Number.isInteger(id) || id <= 0) return;
    timer = setTimeout(() => {
      timer = null;
      void load(next, id);
    }, HOVER_INTENT_MS);
  }

  /** @param {Element} target @param {number} id */
  async function load(target, id) {
    let file = cache.get(id) ?? null;
    if (!file) {
      const current = new AbortController();
      controller = current;
      try {
        const response = await fetchImpl(fileUrl(id), {
          credentials: 'same-origin',
          signal: current.signal,
        });
        const size = Number(response.headers.get('content-length'));
        if (!response.ok || (Number.isFinite(size) && size > MAX_PREVIEW_BYTES)) return;
        file = await response.blob();
      } catch {
        return; // annulé (autre document) ou réseau : pas d'aperçu, rien à signaler
      } finally {
        if (controller === current) controller = null;
      }
      if (current.signal.aborted || file.size > MAX_PREVIEW_BYTES) return;
      cache.set(id, file);
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
    }
    if (item !== target || !allowed()) return;
    shown = true;
    emit('document-preview', {
      document_id: id,
      file,
      type: itemType(target),
      title: target.querySelector('h3')?.textContent?.trim() ?? '',
    });
  }

  /** @param {PointerEvent} event */
  const onOver = (event) => {
    if (event.pointerType === 'touch') return;
    const next = itemOf(event.target);
    if (next) enter(next);
  };
  /** @param {PointerEvent} event */
  const onOut = (event) => {
    if (!item) return;
    const to = itemOf(event.relatedTarget);
    if (to !== item && !(document.activeElement && item.contains(document.activeElement))) leave();
  };
  /** @param {FocusEvent} event */
  const onFocusIn = (event) => {
    const next = itemOf(event.target);
    if (next) enter(next);
  };
  /** @param {FocusEvent} event */
  const onFocusOut = (event) => {
    if (!item) return;
    const to = itemOf(event.relatedTarget);
    if (to !== item) leave();
  };

  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusout', onFocusOut);
  return () => {
    root.removeEventListener('pointerover', onOver);
    root.removeEventListener('pointerout', onOut);
    root.removeEventListener('focusin', onFocusIn);
    root.removeEventListener('focusout', onFocusOut);
    leave();
    cache.clear();
  };
}
