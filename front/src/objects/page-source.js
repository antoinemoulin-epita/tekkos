/**
 * Source d'une ParticleImage : la page d'un document rendue dans un canvas (papier clair, encre sombre),
 * sans aucune ressource externe (CSP stricte).
 *
 * - PDF : PDF.js (pdf-render.js, chargé à la demande : morceau séparé du build), `useWasm: false`, worker
 *   servi par notre domaine ; à partir des octets d'un fichier choisi (File, au moment du dépôt) ou d'une
 *   URL de notre origine (file.php?doc=ID, après contrôle du propriétaire côté serveur) ;
 * - TXT : texte du fichier (64 Ko lus au plus ; UTF-8, sinon Windows-1252), mis en page comme une page ;
 * - DOCX : texte de word/document.xml lu dans le navigateur (docx-text.js : zip, DecompressionStream, garde-
 *   fous de taille), mis en page comme le TXT ;
 * - rien de lisible : page de repli avec le type et le titre seulement (aucun texte inventé).
 *
 * Aucun appel réseau ici hors PDF.js sur une URL de notre origine : un TXT ou un DOCX déjà déposé arrive en
 * octets (`data`) ou en texte (`text`), chargés par l'appelant (bridge, interface).
 *
 * typesetQuestion() : une question en lettres, pour la condenser en particules (M5).
 */
import { extractDocxText } from './docx-text.js';
import { typesetDocument, typesetFallback, typesetLetters } from './page-canvas.js';

/** Largeur du canvas de la page par niveau (px) : bien au-delà de la grille, assez pour la page nette. */
export const SOURCE_WIDTH = Object.freeze({ ultra: 1200, haute: 1000, basse: 720 });
/** Octets lus au plus pour un TXT (la première page n'en demande que quelques milliers). */
export const MAX_TEXT_BYTES = 64 * 1024;
/** Taille maximale d'un fichier lu pour en rendre une page (octets). */
export const MAX_FILE_BYTES = 32 * 1024 * 1024;

const TYPES = Object.freeze(['pdf', 'docx', 'txt']);
const MIME = Object.freeze({
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/plain': 'txt',
});

/**
 * @typedef {object} PageSourceInput
 * @property {Blob} [file] fichier choisi (dépôt) : File ou Blob
 * @property {string} [url] URL de notre origine (PDF seulement)
 * @property {ArrayBuffer | Uint8Array} [data] octets du fichier déjà chargés
 * @property {string} [text] texte déjà connu (TXT)
 * @property {'pdf' | 'docx' | 'txt' | string} [type] sinon déduit du nom ou du type MIME du fichier
 * @property {string} [title] titre affiché (nom du document)
 */

/**
 * @typedef {object} PageSourceResult
 * @property {HTMLCanvasElement} canvas
 * @property {'pdf' | 'docx' | 'txt' | null} type
 * @property {'pdf' | 'text' | 'fallback'} kind pdf : page rendue par PDF.js ; text : texte mis en page ;
 *   fallback : type et titre seulement
 * @property {number} page numéro de la page rendue (1 pour la première ; 1 pour un texte)
 * @property {number | null} pages nombre de pages du PDF, sinon null
 */

/**
 * Type d'un document d'après son type déclaré, son type MIME, puis son extension.
 * @param {{type?: string, name?: string, mime?: string}} info
 * @returns {'pdf' | 'docx' | 'txt' | null}
 */
export function detectType({ type, name, mime } = {}) {
  if (typeof type === 'string' && TYPES.includes(type.toLowerCase())) {
    return /** @type {'pdf' | 'docx' | 'txt'} */ (type.toLowerCase());
  }
  if (typeof mime === 'string' && Object.hasOwn(MIME, mime))
    return MIME[/** @type {keyof typeof MIME} */ (mime)];
  const ext = /\.([a-z0-9]+)$/i.exec(String(name ?? ''))?.[1]?.toLowerCase();
  return ext && TYPES.includes(ext) ? /** @type {'pdf' | 'docx' | 'txt'} */ (ext) : null;
}

/**
 * Décode le début d'un fichier texte : UTF-8, sinon Windows-1252 (fichiers Windows anciens) si l'UTF-8 a
 * des séquences invalides ailleurs qu'en fin de tranche (un caractère coupé par la limite de lecture).
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function decodeText(bytes) {
  const utf8 = new TextDecoder('utf-8').decode(bytes);
  const body = utf8.replace(/�+$/, '');
  if (!body.includes('�')) return body;
  try {
    return new TextDecoder('windows-1252').decode(bytes);
  } catch {
    return body;
  }
}

/**
 * Début d'un fichier texte.
 * @param {Blob} file
 * @param {{maxBytes?: number}} [options]
 * @returns {Promise<string>}
 */
export async function readTextFile(file, { maxBytes = MAX_TEXT_BYTES } = {}) {
  const buffer = await file.slice(0, maxBytes).arrayBuffer();
  return decodeText(new Uint8Array(buffer));
}

/**
 * Page d'un document rendue dans un canvas. Ne lève jamais d'erreur pour un fichier illisible : la page de
 * repli (type et titre) est rendue à la place.
 * @param {PageSourceInput} source
 * @param {{width?: number, page?: number, signal?: AbortSignal}} [options] page : PDF seulement
 * @returns {Promise<PageSourceResult | null>} null si annulé (signal)
 */
export async function renderDocumentPage(source, { width = SOURCE_WIDTH.haute, page = 1, signal } = {}) {
  const file = source?.file ?? null;
  const type = detectType({ type: source?.type, name: /** @type {any} */ (file)?.name, mime: file?.type });
  const title = String(source?.title ?? /** @type {any} */ (file)?.name ?? '');
  const tooBig = file !== null && file.size > MAX_FILE_BYTES;

  if (type === 'pdf' && !tooBig && (file || source.url || source.data)) {
    try {
      const { renderPdfPage } = await import('./pdf-render.js');
      if (signal?.aborted) return null;
      const data = source.data ?? (file ? await file.arrayBuffer() : undefined);
      const out = await renderPdfPage({ url: data ? undefined : source.url, data, page, width, signal });
      if (!out) return null;
      return { canvas: out.canvas, type, kind: 'pdf', page: out.page, pages: out.pages };
    } catch {
      // PDF illisible, protégé ou hors de notre origine : page de repli.
    }
  }

  let text = '';
  if (!tooBig) {
    try {
      if (type === 'txt') {
        if (typeof source.text === 'string') text = source.text;
        else if (file) text = await readTextFile(file);
        else if (source.data) text = decodeText(toBytes(source.data).subarray(0, MAX_TEXT_BYTES));
      } else if (type === 'docx') {
        const data = source.data ?? (file ? await file.arrayBuffer() : null);
        if (data) text = (await extractDocxText(data)) ?? '';
      }
    } catch {
      text = '';
    }
  }
  if (signal?.aborted) return null;
  if (text.trim()) {
    const canvas = await typesetDocument({ title, type: type ?? 'txt', text, width });
    return { canvas, type, kind: 'text', page: 1, pages: null };
  }
  const canvas = await typesetFallback({ title, type: type ?? 'txt', width });
  return { canvas, type, kind: 'fallback', page: 1, pages: null };
}

/**
 * Une question en lettres (police du site), pour ParticleImage.setSource(canvas, { skipBlank: true }).
 * La taille des lettres du canvas fixe la finesse : à 64 px, une lettre fait une douzaine de particules de
 * haut avec une grille de 2,5 px.
 * @param {string} text
 * @param {{fontSize?: number, maxWidth?: number, maxLines?: number, font?: 'sans' | 'serif'}} [options]
 *   fontSize : taille des lettres dans le canvas (finesse), pas à l'écran ; maxWidth : largeur avant retour
 *   à la ligne, en pixels du canvas
 * @returns {Promise<HTMLCanvasElement>}
 */
export function typesetQuestion(text, options = {}) {
  return typesetLetters(text, { ...options, padding: LETTER_PADDING });
}

/** Marge des lettres de typesetQuestion() autour du texte, en part de la taille de police. */
export const LETTER_PADDING = 0.35;

/**
 * Rectangle à donner à ParticleImage.placeOnScreen() pour que les lettres de typesetQuestion() recouvrent
 * un texte affiché (le canvas a une marge de LETTER_PADDING × la police de chaque côté). La séquence lit la
 * boîte du texte (Range.getBoundingClientRect() du contenu du champ, par exemple) et sa taille de police.
 * @param {{left: number, top: number, width: number, height: number}} textRect boîte du texte (px CSS)
 * @param {number} fontSize taille de la police affichée (px CSS)
 * @returns {{left: number, top: number, width: number, height: number}}
 */
export function letterRect(textRect, fontSize) {
  const pad = fontSize * LETTER_PADDING;
  return {
    left: textRect.left - pad,
    top: textRect.top - pad,
    width: textRect.width + 2 * pad,
    height: textRect.height + 2 * pad,
  };
}

/** @param {ArrayBuffer | Uint8Array} data */
function toBytes(data) {
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}

export { extractDocxText };
