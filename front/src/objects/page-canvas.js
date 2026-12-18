/**
 * Page typographiée sur un canvas 2D (M6) : pour un DOCX ou un TXT (pas de mise en page d'origine), et
 * carte de repli « page non localisée » d'un PDF. Polices du site (Instrument Serif, Inter, JetBrains
 * Mono), déjà servies par notre domaine. Le texte vient des documents de l'utilisateur : il est dessiné
 * avec fillText (jamais interprété comme du HTML).
 */
import { wrapText } from './pdf-text.js';

const FONTS = Object.freeze({
  serif: "'Instrument Serif', Georgia, serif",
  sans: "'Inter Variable', system-ui, sans-serif",
  mono: "'JetBrains Mono Variable', ui-monospace, monospace",
});
const INK = '#1b1a17';
const DIM = '#6d665c';
const PAPER = '#f7f3ea';
const TYPE_LABELS = Object.freeze({ pdf: 'PDF', docx: 'DOCX', txt: 'TXT' });

/** @type {Promise<void> | null} */
let fontsReady = null;

/**
 * Attend les polices du site (1 s au plus : sinon, polices de secours du système).
 * @returns {Promise<void>}
 */
function loadFonts() {
  const set = globalThis.document?.fonts;
  if (!set?.load) return Promise.resolve();
  fontsReady ??= Promise.race([
    Promise.all([
      set.load(`400 40px ${FONTS.serif}`),
      set.load(`400 24px ${FONTS.sans}`),
      set.load(`italic 400 24px ${FONTS.sans}`),
      set.load(`400 18px ${FONTS.mono}`),
    ]).then(() => {}),
    new Promise((resolve) => setTimeout(resolve, 1000)),
  ]).catch(() => {});
  return fontsReady;
}

/**
 * @typedef {object} TypesetOptions
 * @property {string} [title] titre du document
 * @property {string} [type] pdf, docx ou txt
 * @property {number | null} [position] rang du passage dans le document (0 pour le premier)
 * @property {string} text texte du passage
 * @property {string | null} [notice] avertissement en tête (repli « page non localisée »)
 * @property {number} [width] largeur du canvas en pixels
 * @property {Array<[number, number, number, number]>} [highlights] tableau rempli par typesetPage avec les
 *   rectangles du passage à surligner ([x0, y0, x1, y1] en fraction de la page, origine en haut à gauche) :
 *   PdfPage les dessine dans un masque à part, pour que l'intensité du surlignage s'anime
 */

/**
 * Dessine la page (proportions A4). Le passage n'est pas surligné dans le canvas : ses rectangles sont
 * ajoutés à `highlights`.
 * @param {TypesetOptions} options
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function typesetPage({
  title = '',
  type = 'txt',
  position = null,
  text,
  notice = null,
  width = 1024,
  highlights = [],
}) {
  await loadFonts();
  const w = Math.round(width);
  const h = Math.round(w * Math.SQRT2);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const margin = Math.round(w * 0.09);
  const inner = w - margin * 2;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'alphabetic';

  let y = margin;
  // En-tête : type et rang du passage.
  const mono = Math.round(w * 0.017);
  ctx.font = `400 ${mono}px ${FONTS.mono}`;
  ctx.fillStyle = DIM;
  const label = TYPE_LABELS[type] ?? 'TXT';
  const where = Number.isFinite(position) ? ` · passage n° ${Number(position) + 1}` : '';
  y += mono;
  ctx.fillText(`${label}${where}`, margin, y);

  // Titre (deux lignes au plus).
  const serif = Math.round(w * 0.045);
  ctx.font = `400 ${serif}px ${FONTS.serif}`;
  ctx.fillStyle = INK;
  const titleLines = wrapText(title || 'Document', inner, (s) => ctx.measureText(s).width);
  y += Math.round(serif * 0.5);
  for (const line of clampLines(titleLines, 2, (s) => ctx.measureText(s).width, inner)) {
    y += Math.round(serif * 1.1);
    ctx.fillText(line, margin, y);
  }
  y += Math.round(w * 0.025);
  ctx.fillStyle = '#d8d0c2';
  ctx.fillRect(margin, y, inner, Math.max(1, Math.round(w * 0.0015)));
  y += Math.round(w * 0.035);

  if (notice) {
    const small = Math.round(w * 0.021);
    ctx.font = `italic 400 ${small}px ${FONTS.sans}`;
    ctx.fillStyle = '#8a5a1c';
    for (const line of wrapText(notice, inner, (s) => ctx.measureText(s).width)) {
      y += Math.round(small * 1.4);
      ctx.fillText(line, margin, y);
    }
    y += Math.round(w * 0.02);
  }

  // Corps : le passage (surligné par le masque de PdfPage).
  const body = Math.round(w * 0.025);
  const lineHeight = Math.round(body * 1.55);
  ctx.font = `400 ${body}px ${FONTS.sans}`;
  const footer = Math.round(w * 0.06);
  const maxLines = Math.max(1, Math.floor((h - margin - footer - y) / lineHeight));
  const lines = clampLines(
    wrapText(text, inner, (s) => ctx.measureText(s).width),
    maxLines,
    (s) => ctx.measureText(s).width,
    inner,
  );
  ctx.fillStyle = INK;
  for (const line of lines) {
    y += lineHeight;
    if (line) {
      const x0 = margin - 6;
      const y0 = y - body * 1.05;
      highlights.push([x0 / w, y0 / h, (x0 + ctx.measureText(line).width + 12) / w, (y0 + body * 1.4) / h]);
    }
    ctx.fillText(line, margin, y);
  }

  ctx.font = `400 ${mono}px ${FONTS.mono}`;
  ctx.fillStyle = DIM;
  ctx.fillText('Extrait du document', margin, h - margin * 0.6);
  return canvas;
}

/**
 * Garde au plus `max` lignes ; la dernière se termine par « … » si du texte est coupé.
 * @param {string[]} lines
 * @param {number} max
 * @param {(s: string) => number} measure
 * @param {number} maxWidth
 * @returns {string[]}
 */
export function clampLines(lines, max, measure, maxWidth) {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  let last = kept[max - 1];
  while (last && measure(`${last} …`) > maxWidth) last = last.slice(0, -1);
  kept[max - 1] = `${last.trimEnd()} …`;
  return kept;
}

// --- Première page d'un document (TXT, DOCX) et lettres d'un texte court (ParticleImage) ---

/**
 * @typedef {object} LayoutLine
 * @property {'heading' | 'body'} kind
 * @property {string} text
 * @property {number} y ligne de base, en pixels depuis le haut de la zone de texte
 */

/**
 * Vrai si un paragraphe se lit comme un titre : court, sans ponctuation finale de phrase. Le style change,
 * le texte jamais.
 * @param {string} paragraph
 */
export function looksLikeHeading(paragraph) {
  const text = paragraph.trim();
  return text.length > 0 && text.length <= 70 && !/[.,;:!?…]$/.test(text) && !/^[-•*]\s/.test(text);
}

/**
 * Mise en page du début d'un document dans une zone de hauteur donnée : un paragraphe par ligne du texte,
 * les paragraphes courts et sans point final en titres (plus grands), les autres en corps de texte coupé à
 * la largeur. S'arrête quand la zone est pleine (le reste du document n'est pas sur cette page). Pure :
 * la mesure est fournie (canvas 2D, ou doublure en test).
 * @param {string} text
 * @param {{maxWidth: number, maxHeight: number, bodyLine: number, headingLine: number, gap: number,
 *   measureBody: (s: string) => number, measureHeading: (s: string) => number}} options
 * @returns {LayoutLine[]}
 */
export function layoutDocument(
  text,
  { maxWidth, maxHeight, bodyLine, headingLine, gap, measureBody, measureHeading },
) {
  /** @type {LayoutLine[]} */
  const lines = [];
  let y = 0;
  const paragraphs = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((p) => p.replace(/\s+/g, ' ').trim());
  let blank = false;
  for (const paragraph of paragraphs) {
    if (!paragraph) {
      blank = lines.length > 0;
      continue;
    }
    if (blank) y += gap;
    blank = false;
    const heading = looksLikeHeading(paragraph);
    const lineHeight = heading ? headingLine : bodyLine;
    const measure = heading ? measureHeading : measureBody;
    // Un titre prend un peu d'air au-dessus (sauf en tête de page).
    if (heading && lines.length > 0) y += gap;
    for (const line of wrapText(paragraph, maxWidth, measure)) {
      if (y + lineHeight > maxHeight) return lines;
      y += lineHeight;
      lines.push({ kind: heading ? 'heading' : 'body', text: line, y });
    }
    y += gap * 0.5;
  }
  return lines;
}

/**
 * Première page d'un document texte (TXT, DOCX) : en-tête discret (type, titre), puis le texte du document
 * mis en page comme une page (titres, paragraphes). Proportions A4. Le texte vient du document de
 * l'utilisateur : dessiné avec fillText, jamais interprété.
 * @param {{title?: string, type?: string, text: string, width?: number}} options
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function typesetDocument({ title = '', type = 'txt', text, width = 1000 }) {
  await loadFonts();
  const w = Math.round(width);
  const h = Math.round(w * Math.SQRT2);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const margin = Math.round(w * 0.1);
  const inner = w - margin * 2;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'alphabetic';

  // En-tête : type et titre du fichier, en petit (comme un en-tête de page).
  const mono = Math.round(w * 0.016);
  ctx.font = `400 ${mono}px ${FONTS.mono}`;
  ctx.fillStyle = DIM;
  const label = TYPE_LABELS[type] ?? 'TXT';
  const header = clampToWidth(`${label} · ${title || 'Document'}`, inner, (s) => ctx.measureText(s).width);
  let y = margin * 0.7 + mono;
  ctx.fillText(header, margin, y);
  y += Math.round(w * 0.018);
  ctx.fillStyle = '#d8d0c2';
  ctx.fillRect(margin, y, inner, Math.max(1, Math.round(w * 0.0015)));
  y += Math.round(w * 0.03);

  const body = Math.round(w * 0.0205);
  const heading = Math.round(w * 0.036);
  const bodyFont = `400 ${body}px ${FONTS.sans}`;
  const headingFont = `400 ${heading}px ${FONTS.serif}`;
  const measureWith = (/** @type {string} */ font) => (/** @type {string} */ s) => {
    ctx.font = font;
    return ctx.measureText(s).width;
  };
  const lines = layoutDocument(text, {
    maxWidth: inner,
    maxHeight: h - y - margin,
    bodyLine: Math.round(body * 1.6),
    headingLine: Math.round(heading * 1.25),
    gap: Math.round(body * 0.9),
    measureBody: measureWith(bodyFont),
    measureHeading: measureWith(headingFont),
  });
  ctx.fillStyle = INK;
  for (const line of lines) {
    ctx.font = line.kind === 'heading' ? headingFont : bodyFont;
    ctx.fillText(line.text, margin, y + line.y);
  }
  return canvas;
}

/**
 * Page de repli quand rien n'est lisible : le type et le titre du document, rien d'autre (aucun texte
 * inventé).
 * @param {{title?: string, type?: string, width?: number}} options
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function typesetFallback({ title = '', type = 'txt', width = 1000 }) {
  await loadFonts();
  const w = Math.round(width);
  const h = Math.round(w * Math.SQRT2);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const margin = Math.round(w * 0.12);
  const inner = w - margin * 2;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const big = Math.round(w * 0.12);
  ctx.font = `400 ${big}px ${FONTS.mono}`;
  ctx.fillStyle = '#d8d0c2';
  ctx.fillText(TYPE_LABELS[type] ?? 'TXT', w / 2, h * 0.42);
  const serif = Math.round(w * 0.05);
  ctx.font = `400 ${serif}px ${FONTS.serif}`;
  ctx.fillStyle = INK;
  const lines = clampLines(
    wrapText(title || 'Document', inner, (s) => ctx.measureText(s).width),
    3,
    (s) => ctx.measureText(s).width,
    inner,
  );
  let y = h * 0.42 + serif * 1.8;
  for (const line of lines) {
    ctx.fillText(line, w / 2, y);
    y += serif * 1.15;
  }
  return canvas;
}

/**
 * Texte court (la question) rendu en lettres sur un canvas ajusté au texte, encre sombre sur fond clair
 * (même convention qu'une page) : ParticleImage n'en garde que l'encre (skipBlank). Police du site.
 * @param {string} text
 * @param {{fontSize?: number, maxWidth?: number, maxLines?: number, font?: 'sans' | 'serif',
 *   padding?: number}} [options] fontSize et maxWidth en pixels du canvas
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function typesetLetters(
  text,
  { fontSize = 64, maxWidth = 1600, maxLines = 3, font = 'sans', padding = 0.35 } = {},
) {
  await loadFonts();
  const family = font === 'serif' ? FONTS.serif : FONTS.sans;
  const css = `${font === 'serif' ? 400 : 500} ${Math.round(fontSize)}px ${family}`;
  const probe = document.createElement('canvas');
  const measureCtx = probe.getContext('2d');
  const measure = (/** @type {string} */ s) => {
    if (!measureCtx) return s.length * fontSize * 0.55;
    measureCtx.font = css;
    return measureCtx.measureText(s).width;
  };
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const lines = clampLines(wrapText(clean, maxWidth, measure), maxLines, measure, maxWidth);
  const pad = Math.round(fontSize * padding);
  const lineHeight = Math.round(fontSize * 1.25);
  const width = Math.max(1, Math.ceil(Math.max(1, ...lines.map(measure))) + pad * 2);
  const height = Math.max(1, lines.length * lineHeight + pad * 2);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#000000';
  ctx.font = css;
  ctx.textBaseline = 'alphabetic';
  lines.forEach((line, i) => ctx.fillText(line, pad, pad + i * lineHeight + fontSize * 0.95));
  return canvas;
}

/**
 * Coupe une ligne à la largeur, avec « … ».
 * @param {string} line
 * @param {number} maxWidth
 * @param {(s: string) => number} measure
 */
function clampToWidth(line, maxWidth, measure) {
  if (measure(line) <= maxWidth) return line;
  let s = line;
  while (s && measure(`${s} …`) > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()} …`;
}
