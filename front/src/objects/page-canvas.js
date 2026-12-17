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
