/**
 * Rendu d'une page de PDF qui contient un passage (M6), avec PDF.js 6 (API-VERIFIEES §2.7 et §3.3).
 *
 * Ce module est le seul à importer pdfjs-dist ; PdfPage le charge par import() à l'ouverture d'une source :
 * PDF.js est un morceau séparé du build, jamais téléchargé si l'on n'ouvre pas de source PDF.
 *
 * Sécurité (THE_PLAN §4.7) :
 * - worker servi par notre domaine (import `?url` de Vite, /build/assets/ en production) ;
 * - `useWasm: false` : pas de WebAssembly (la CSP n'a pas 'wasm-unsafe-eval') ;
 * - cMaps, polices standard, profils ICC et wasm : aucune URL fournie, donc aucun appel réseau hors du
 *   fichier lui-même. Les polices non incorporées passent par les polices du système (useSystemFonts,
 *   vrai par défaut dans un navigateur) ; un PDF à cMap (CJK) peut s'afficher incomplet : la recherche du
 *   passage échoue alors proprement (carte « page non localisée ») ;
 * - le fichier n'est lu que sur notre origine (file.php après contrôle du propriétaire).
 */
import { AnnotationMode, getDocument, GlobalWorkerOptions, Util, VerbosityLevel } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { buildPageIndex, findInIndex, isSameOriginUrl, passageNeedles } from './pdf-text.js';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Pages lues au plus pour chercher un passage (le texte d'une page coûte quelques millisecondes). */
const MAX_PAGES = 400;

/** @type {{key: string, task: any, pdf: Promise<any>} | null} dernier document ouvert (réouvertures rapides) */
let cached = null;

/**
 * Ouvre (ou reprend du cache) un document.
 * @param {{url?: string, data?: Uint8Array | ArrayBuffer}} source
 * @returns {Promise<any>} PDFDocumentProxy
 */
function openDocument(source) {
  const key = source.url ? `url:${source.url}` : null;
  if (key && cached?.key === key) return cached.pdf;
  releasePdf();
  /** @type {Record<string, unknown>} */
  const params = {
    useWasm: false,
    enableXfa: false,
    disableWorkerRendering: true,
    verbosity: VerbosityLevel.ERRORS,
  };
  if (source.url) {
    if (!isSameOriginUrl(source.url)) return Promise.reject(new Error('Fichier hors de notre domaine.'));
    params.url = source.url;
  } else if (source.data) {
    // getDocument() transfère le tableau au worker : on lui passe une copie.
    params.data = new Uint8Array(source.data).slice();
  } else {
    return Promise.reject(new Error('Aucun fichier.'));
  }
  const task = getDocument(params);
  cached = { key: key ?? `data:${Date.now()}`, task, pdf: task.promise };
  // Échec (fichier absent, PDF illisible) : rien n'est gardé, le prochain essai repart de zéro.
  task.promise.catch(() => {
    if (cached?.task === task) releasePdf();
  });
  return task.promise;
}

/** Libère le document gardé en cache (fermeture de la source, libération du monde). */
export function releasePdf() {
  const old = cached;
  cached = null;
  old?.task.destroy().catch(() => {});
}

/**
 * Cherche la page qui contient le passage.
 * @param {any} pdf PDFDocumentProxy
 * @param {string} passage texte du passage (ou extrait)
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<{page: number, items: any[], match: {start: number, end: number, items: number[]}} | null>}
 */
export async function locatePassage(pdf, passage, { signal } = {}) {
  const { needles, length } = passageNeedles(passage);
  if (needles.length === 0) return null;
  const pages = Math.min(pdf.numPages, MAX_PAGES);
  /** @type {Array<{index: ReturnType<typeof buildPageIndex>, items: any[]}>} */
  const read = [];
  for (const needle of needles) {
    for (let n = 1; n <= pages; n++) {
      if (signal?.aborted) return null;
      if (!read[n]) {
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        read[n] = { index: buildPageIndex(content.items), items: content.items };
        page.cleanup();
      }
      const match = findInIndex(read[n].index, needle, length);
      if (match) return { page: n, items: read[n].items, match };
    }
  }
  return null;
}

/**
 * @typedef {[number, number, number, number]} HighlightRect rectangle [x0, y0, x1, y1] en fraction de la
 *   page (origine en haut à gauche), comme le canvas
 */

/**
 * Rend une page dans un canvas, et calcule les rectangles du passage à surligner. Le surlignage n'est pas
 * peint dans la page : PdfPage le dessine dans un masque à part, pour que son intensité s'anime.
 * @param {any} pdf
 * @param {number} pageNumber
 * @param {{width: number, highlight?: {items: any[], indices: number[]} | null, maxHeight?: number}} options
 * @returns {Promise<{canvas: HTMLCanvasElement, highlights: HighlightRect[]}>}
 */
export async function renderPage(pdf, pageNumber, { width, highlight = null, maxHeight = Infinity }) {
  const page = await pdf.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  // Page très haute (format inhabituel) : la hauteur est plafonnée, la largeur suit.
  const scale = Math.min(width / base.width, maxHeight / base.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport, annotationMode: AnnotationMode.DISABLE }).promise;
  /** @type {HighlightRect[]} */
  const highlights = [];
  for (const i of highlight?.indices ?? []) {
    const item = highlight?.items[i];
    if (!item?.transform) continue;
    const tx = Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]);
    const w = item.width * scale;
    const x0 = tx[4] - 2;
    const y0 = tx[5] - fontHeight * 0.9;
    highlights.push([
      x0 / canvas.width,
      y0 / canvas.height,
      (x0 + w + 4) / canvas.width,
      (y0 + fontHeight * 1.2) / canvas.height,
    ]);
  }
  page.cleanup();
  return { canvas, highlights };
}

/**
 * Tout-en-un pour PdfPage : ouvre le document, trouve la page du passage, la rend avec les rectangles du
 * surlignage.
 * @param {{url?: string, data?: Uint8Array | ArrayBuffer, text: string, width: number, signal?: AbortSignal}} options
 * @returns {Promise<{canvas: HTMLCanvasElement, page: number, highlights: HighlightRect[]} | null>} null si
 *   le passage n'est pas localisé
 */
export async function renderPassagePage({ url, data, text, width, signal }) {
  const pdf = await openDocument({ url, data });
  const found = await locatePassage(pdf, text, { signal });
  if (!found || signal?.aborted) return null;
  const { canvas, highlights } = await renderPage(pdf, found.page, {
    width,
    highlight: { items: found.items, indices: found.match.items },
  });
  return { canvas, page: found.page, highlights };
}

/**
 * Rend une page donnée d'un document (ParticleImage, page-source.js) : première page au dépôt (octets du
 * fichier choisi), ou page d'un document existant (file.php, même origine seulement).
 * @param {{url?: string, data?: Uint8Array | ArrayBuffer, page?: number, width: number, maxHeight?: number,
 *   signal?: AbortSignal}} options page : numéro (1 pour la première), ramené dans les bornes du document
 * @returns {Promise<{canvas: HTMLCanvasElement, page: number, pages: number} | null>} null si annulé
 */
export async function renderPdfPage({ url, data, page = 1, width, maxHeight = width * 2, signal }) {
  const pdf = await openDocument({ url, data });
  if (signal?.aborted) return null;
  const pages = pdf.numPages;
  const n = Math.min(Math.max(1, Math.floor(Number(page) || 1)), pages);
  const { canvas } = await renderPage(pdf, n, { width, maxHeight });
  if (signal?.aborted) return null;
  return { canvas, page: n, pages };
}
