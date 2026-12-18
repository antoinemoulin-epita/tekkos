/**
 * Contrôleur de la page « documents » : dépôt d'un fichier par XHR (M4, côté interface).
 *
 * Sans JS, le formulaire fait un POST classique sur /documents.php (repli complet). Avec JS :
 * - envoi par XMLHttpRequest vers /upload.php, pour la progression réelle (fetch ne la donne pas à l'envoi) ;
 * - glisser-déposer sur toute la fenêtre, avec une surcouche (Échap l'efface) ; le champ fichier et le bouton
 *   restent utilisables au clavier ; un seul fichier à la fois ;
 * - machine d'états : inactif, envoi, traitement, succès, erreur, annulation ;
 * - événements tekkos:upload-start (avec le File choisi : M4 en rend la première page), upload-progress,
 *   ingested, upload-error (CONTRACTS §6) ;
 * - survol de la liste : aperçu du document en particules (ui/documents-preview.js) ;
 * - barre <progress> HTML ; message « Document « X » ajouté. N passages ajoutés. » ; liste HTML rechargée
 *   sans rechargement de la page (fragment de /documents.php, rendu et échappé par le serveur).
 */
import { emit } from '../bridge/events.js';
import { csrfToken } from '../bridge/csrf.js';
import { registerPage } from '../bridge/pages.js';
import { mountDocumentsPreview } from './documents-preview.js';
import { el } from './dom.js';
import { formatInteger, formatPercent } from './format.js';
import { errorFromBody, humanError } from './messages.js';

export const UPLOAD_URL = '/upload.php';
export const LIST_URL = '/documents.php';
/** Délai maximal d'un dépôt (envoi, extraction, découpage, vecteurs). */
export const UPLOAD_TIMEOUT_MS = 180_000;
const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;

/** États de la machine. */
export const STATES = Object.freeze(['idle', 'sending', 'processing', 'success', 'error', 'cancelled']);

/** Transitions permises : état -> action -> état suivant. */
const TRANSITIONS = Object.freeze({
  idle: { start: 'sending' },
  sending: {
    progress: 'sending',
    sent: 'processing',
    success: 'success',
    fail: 'error',
    cancel: 'cancelled',
  },
  processing: { success: 'success', fail: 'error', cancel: 'cancelled' },
  success: { start: 'sending', reset: 'idle' },
  error: { start: 'sending', reset: 'idle' },
  cancelled: { start: 'sending', reset: 'idle' },
});

/**
 * État suivant, ou null si l'action n'est pas permise dans cet état.
 * @param {string} state
 * @param {string} action start, progress, sent, success, fail, cancel, reset
 * @returns {string | null}
 */
export function nextState(state, action) {
  return TRANSITIONS[state]?.[action] ?? null;
}

/**
 * Machine d'états du dépôt.
 * @param {(state: string, previous: string, payload?: any) => void} [onChange]
 */
export function createUploadMachine(onChange = () => {}) {
  let state = 'idle';
  return {
    get state() {
      return state;
    },
    /** Un dépôt est en cours (envoi ou traitement). */
    get busy() {
      return state === 'sending' || state === 'processing';
    },
    /**
     * @param {string} action
     * @param {any} [payload]
     * @returns {boolean} la transition a eu lieu
     */
    send(action, payload) {
      const next = nextState(state, action);
      if (next === null) return false;
      const previous = state;
      state = next;
      onChange(state, previous, payload);
      return true;
    },
  };
}

/**
 * Type de document d'après l'extension du nom (pour la teinte de la feuille de M4).
 * @param {string} name
 * @returns {'pdf' | 'docx' | 'txt' | ''}
 */
export function typeFromName(name) {
  const ext = String(name).toLowerCase().split('.').pop();
  return ext === 'pdf' || ext === 'docx' || ext === 'txt' ? ext : '';
}

/**
 * Vérifications faites avant l'envoi (le serveur revérifie tout).
 * @param {File | null | undefined} file
 * @param {number} [maxBytes]
 * @returns {string | null} code d'erreur, ou null
 */
export function checkFile(file, maxBytes = DEFAULT_MAX_BYTES) {
  if (!file) return 'fichier_manquant';
  if (file.size > maxBytes) return 'fichier_trop_gros';
  return null;
}

/**
 * Message de succès d'un dépôt.
 * @param {{document?: {title?: string}, chunk_count?: number | null}} response
 */
export function successMessage(response) {
  const title = response?.document?.title;
  let message = title ? `Document « ${title} » ajouté.` : 'Document ajouté.';
  const count = response?.chunk_count;
  if (Number.isInteger(count)) {
    message += ` ${formatInteger(count)} passage${count > 1 ? 's' : ''} ajouté${count > 1 ? 's' : ''}.`;
  }
  return message;
}

/**
 * Envoie un fichier par XHR.
 * @param {FormData} data
 * @param {{
 *   onProgress?: (loaded: number, total: number) => void,
 *   onSent?: () => void,
 *   createXhr?: () => XMLHttpRequest,
 *   timeout?: number,
 * }} [options]
 * @returns {{promise: Promise<{ok: true, body: any} | {ok: false, code: string, message: string, aborted?: boolean}>, abort: () => void}}
 */
export function sendUpload(
  data,
  { onProgress, onSent, createXhr = () => new XMLHttpRequest(), timeout = UPLOAD_TIMEOUT_MS } = {},
) {
  const xhr = createXhr();
  const promise = new Promise((resolve) => {
    xhr.open('POST', UPLOAD_URL);
    xhr.timeout = timeout;
    xhr.responseType = 'text';
    xhr.setRequestHeader('X-CSRF-Token', csrfToken());
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded, event.total);
    });
    xhr.upload.addEventListener('load', () => onSent?.());
    xhr.addEventListener('load', () => {
      let body = null;
      const type = xhr.getResponseHeader('content-type') ?? '';
      if (type.includes('application/json')) {
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          body = null;
        }
      }
      if (xhr.status >= 200 && xhr.status < 300 && body && body.document) {
        resolve({ ok: true, body });
        return;
      }
      // 2xx sans JSON : session expirée (page de connexion renvoyée à la place).
      const status = xhr.status >= 200 && xhr.status < 300 ? 401 : xhr.status;
      resolve({ ok: false, ...errorFromBody(body, status) });
    });
    xhr.addEventListener('error', () =>
      resolve({ ok: false, code: 'hors_ligne', message: humanError('hors_ligne') }),
    );
    xhr.addEventListener('timeout', () =>
      resolve({ ok: false, code: 'depot_trop_long', message: humanError('depot_trop_long') }),
    );
    xhr.addEventListener('abort', () =>
      resolve({ ok: false, code: 'annule', message: 'Envoi annulé.', aborted: true }),
    );
    xhr.send(data);
  });
  return { promise, abort: () => xhr.abort() };
}

/**
 * Recharge la liste des documents : fragment [data-documents-section] de /documents.php, rendu par le serveur
 * (texte échappé), importé tel quel. Aucune donnée n'est insérée par innerHTML.
 * @param {HTMLElement} root
 * @param {{fetchImpl?: typeof fetch}} [options]
 * @returns {Promise<boolean>}
 */
export async function refreshList(root, { fetchImpl = globalThis.fetch } = {}) {
  const current = root.querySelector('[data-documents-section]');
  if (!current) return false;
  try {
    const response = await fetchImpl(LIST_URL, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'text/html' },
    });
    if (!response.ok) return false;
    const html = await response.text();
    const fresh = new DOMParser()
      .parseFromString(html, 'text/html')
      .querySelector('[data-documents-section]');
    if (!fresh || !current.isConnected) return false;
    const node = document.importNode(fresh, true);
    current.replaceWith(node);
    // Liens boostés par htmx (Modifier, Supprimer) dans le fragment importé.
    /** @type {any} */ (window).htmx?.process?.(node);
    return true;
  } catch {
    return false;
  }
}

/**
 * Monte le dépôt dans #page.
 * @param {HTMLElement} root
 * @param {{createXhr?: () => XMLHttpRequest, fetchImpl?: typeof fetch}} [deps]
 * @returns {() => void}
 */
export function mountUpload(root, { createXhr, fetchImpl } = {}) {
  const form = root.querySelector('[data-upload-form]');
  if (!(form instanceof HTMLFormElement)) return () => {};
  const input = /** @type {HTMLInputElement | null} */ (form.querySelector('input[type="file"]'));
  const submit = /** @type {HTMLButtonElement | null} */ (form.querySelector('[type="submit"]'));
  const status = root.querySelector('[data-upload-status]');
  const progress = /** @type {HTMLProgressElement | null} */ (root.querySelector('[data-upload-progress]'));
  const label = root.querySelector('[data-upload-label]');
  const percent = root.querySelector('[data-upload-percent]');
  const cancelButton = /** @type {HTMLButtonElement | null} */ (root.querySelector('[data-upload-cancel]'));
  const live = root.querySelector('[data-upload-live]');
  const overlay = root.querySelector('[data-drop-overlay]');
  const maxBytes =
    Number(form.querySelector('input[name="MAX_FILE_SIZE"]')?.getAttribute('value')) || DEFAULT_MAX_BYTES;
  if (!input) return () => {};

  /** @type {{abort: () => void} | null} */
  let request = null;
  let dragDepth = 0;
  let mounted = true;

  /** @param {string} text */
  const say = (text) => {
    if (live) live.textContent = text;
  };

  const machine = createUploadMachine((state) => {
    form.dataset.uploadState = state;
    const busy = state === 'sending' || state === 'processing';
    if (submit) submit.disabled = busy;
    input.disabled = busy;
    if (cancelButton) cancelButton.hidden = state !== 'sending';
    if (status instanceof HTMLElement) status.hidden = !busy;
    if (state === 'sending') {
      if (label) label.textContent = 'Envoi du fichier';
      say('Envoi du fichier en cours.');
    } else if (state === 'processing') {
      progress?.removeAttribute('value');
      if (label) label.textContent = 'Analyse du document (extraction, découpage, vecteurs)';
      if (percent) percent.textContent = '';
      say('Fichier envoyé. Analyse du document en cours.');
    }
  });

  function clearMessages() {
    root.querySelector('#upload-error')?.remove();
    input.removeAttribute('aria-invalid');
    input.setAttribute('aria-describedby', 'file-help');
    root.querySelector('[data-flash]')?.replaceChildren();
  }

  /** @param {string} message */
  function showError(message) {
    root.querySelector('#upload-error')?.remove();
    const alert = el('div', {
      className: 'alert mb-6',
      attrs: { 'data-variant': 'destructive', role: 'alert', id: 'upload-error' },
    });
    alert.append(el('p', { text: message }));
    form.before(alert);
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', 'file-help upload-error');
  }

  /** @param {string} message */
  function showSuccess(message) {
    const flash = root.querySelector('[data-flash]');
    const box = el('div', { className: 'alert mt-4', attrs: { 'data-upload-success': '' } });
    box.append(el('p', { text: message }));
    if (flash) flash.replaceChildren(box);
    else form.before(box);
  }

  /** @param {File} file */
  async function upload(file) {
    if (machine.busy) {
      say('Un dépôt est déjà en cours : attendez la fin ou annulez-le.');
      return;
    }
    clearMessages();
    const problem = checkFile(file, maxBytes);
    if (problem) {
      const message = humanError(problem);
      emit('upload-error', { code: problem, message });
      showError(message);
      return;
    }
    const data = new FormData(form);
    data.set('file', file, file.name);
    if (progress) progress.value = 0;
    if (percent) percent.textContent = formatPercent(0);
    machine.send('start');
    // Le File lui-même : le monde rend sa première page dans le navigateur (M4), sans réseau.
    const title = String(data.get('title') ?? '').trim();
    emit('upload-start', {
      name: file.name,
      size: file.size,
      type: typeFromName(file.name),
      mime: file.type,
      file,
      title: title || file.name,
    });

    const current = sendUpload(data, {
      createXhr,
      onProgress(loaded, total) {
        if (!machine.send('progress')) return;
        if (progress) progress.value = total > 0 ? Math.round((loaded / total) * 100) : 0;
        if (percent) percent.textContent = formatPercent(total > 0 ? loaded / total : 0);
        emit('upload-progress', { loaded, total });
      },
      onSent() {
        machine.send('sent');
      },
    });
    request = current;
    const outcome = await current.promise;
    if (request === current) request = null;
    if (!mounted) return;

    if (outcome.ok) {
      machine.send('success', outcome.body);
      emit('ingested', outcome.body);
      form.reset();
      const refreshed = await refreshList(root, { fetchImpl });
      if (!mounted) return;
      const message =
        successMessage(outcome.body) + (refreshed ? '' : ' Rechargez la page pour voir la liste à jour.');
      showSuccess(message);
      say(message);
      input.focus();
    } else if (outcome.aborted) {
      machine.send('cancel');
      // Code interne (pas un message d'erreur affiché) : la feuille de M4 s'efface sans se froisser.
      emit('upload-error', { code: 'annule', message: 'Envoi annulé.' });
      say('Envoi annulé.');
      input.focus();
    } else {
      machine.send('fail', outcome);
      emit('upload-error', { code: outcome.code, message: outcome.message });
      showError(outcome.message);
      say(outcome.message);
      input.focus();
    }
  }

  /** @param {SubmitEvent} event */
  const onSubmit = (event) => {
    const file = input.files?.[0];
    // Sans fichier : la validation du navigateur (required) ou le serveur répondent, comme sans JS.
    if (!file) return;
    event.preventDefault();
    upload(file);
  };
  const onCancel = () => request?.abort();

  /** @param {DragEvent} event */
  const hasFiles = (event) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
  /** @param {boolean} visible */
  const setOverlay = (visible) => {
    if (overlay instanceof HTMLElement) overlay.hidden = !visible;
  };
  /** @param {DragEvent} event */
  const onDragEnter = (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    if (dragDepth === 1) {
      setOverlay(true);
      say('Fichier au-dessus de la page : relâchez pour le déposer, ou appuyez sur Échap.');
    }
  };
  /** @param {DragEvent} event */
  const onDragOver = (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = machine.busy ? 'none' : 'copy';
  };
  /** @param {DragEvent} event */
  const onDragLeave = (event) => {
    if (!hasFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setOverlay(false);
  };
  /** @param {DragEvent} event */
  const onDrop = (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    setOverlay(false);
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      clearMessages();
      const message = humanError('un_seul_fichier');
      emit('upload-error', { code: 'un_seul_fichier', message });
      showError(message);
      return;
    }
    try {
      input.files = files;
    } catch {
      // Navigateur qui refuse l'affectation : le fichier part quand même.
    }
    upload(files[0]);
  };
  /** @param {KeyboardEvent} event */
  const onKeydown = (event) => {
    if (event.key === 'Escape' && overlay instanceof HTMLElement && !overlay.hidden) {
      dragDepth = 0;
      setOverlay(false);
    }
  };

  form.addEventListener('submit', onSubmit);
  cancelButton?.addEventListener('click', onCancel);
  window.addEventListener('dragenter', onDragEnter);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', onDrop);
  document.addEventListener('keydown', onKeydown);

  return () => {
    mounted = false;
    request?.abort();
    request = null;
    setOverlay(false);
    form.removeEventListener('submit', onSubmit);
    cancelButton?.removeEventListener('click', onCancel);
    window.removeEventListener('dragenter', onDragEnter);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('dragleave', onDragLeave);
    window.removeEventListener('drop', onDrop);
    document.removeEventListener('keydown', onKeydown);
  };
}

registerPage('documents', (root) => {
  const unmountUpload = mountUpload(root);
  const unmountPreview = mountDocumentsPreview(root);
  return () => {
    unmountUpload();
    unmountPreview();
  };
});
