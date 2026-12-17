/**
 * Recherche d'un passage dans le texte d'une page PDF (M6) : fonctions pures, sans PDF.js, testées par
 * Vitest (tests/front/pdf-text.test.js).
 *
 * Le texte d'un passage (découpé par B à partir de l'extraction de smalot/pdfparser) et celui que PDF.js
 * lit sur la page diffèrent par les espaces, les retours à la ligne, les ligatures (ﬁ, ﬂ), les tirets de
 * coupure et la ponctuation typographique. La normalisation ne garde donc que les lettres et les chiffres,
 * en minuscules, après décomposition-recomposition NFKC (qui défait les ligatures et recompose les accents).
 * Sur 80 caractères, la correspondance reste très spécifique.
 */

/** Longueur de l'aiguille cherchée (THE_PLAN §6 M6 : 80 premiers caractères normalisés). */
export const NEEDLE_LENGTH = 80;
/** En dessous, une correspondance n'est pas fiable : la page n'est pas localisée. */
export const MIN_NEEDLE = 16;

const NOT_ALNUM = /[^\p{L}\p{N}]+/gu;

/**
 * Normalisation de recherche : NFKC, minuscules, lettres et chiffres seulement.
 * @param {unknown} text
 * @returns {string}
 */
export function normalizeForSearch(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('fr')
    .replace(NOT_ALNUM, '');
}

/**
 * Retire les points de suspension d'un extrait (« … texte … ») et les espaces de bord.
 * @param {unknown} text
 * @returns {string}
 */
export function stripEllipsis(text) {
  return String(text ?? '')
    .trim()
    .replace(/^(?:…|\.\.\.)\s*/u, '')
    .replace(/\s*(?:…|\.\.\.)$/u, '');
}

/**
 * Aiguilles à chercher, de la plus sûre à la plus tolérante : début du passage (80 caractères), début
 * court (40), puis un morceau pris au tiers (si le début est coupé par un changement de page ou un
 * en-tête). `offset` : position de l'aiguille dans le passage normalisé.
 * @param {string} passage
 * @returns {{needles: Array<{text: string, offset: number}>, length: number}}
 */
export function passageNeedles(passage) {
  const normalized = normalizeForSearch(stripEllipsis(passage));
  const length = normalized.length;
  if (length < MIN_NEEDLE) return { needles: [], length };
  const needles = [{ text: normalized.slice(0, NEEDLE_LENGTH), offset: 0 }];
  if (length > 40) needles.push({ text: normalized.slice(0, 40), offset: 0 });
  const third = Math.floor(length / 3);
  if (length - third >= 40) needles.push({ text: normalized.slice(third, third + 40), offset: third });
  return { needles, length };
}

/**
 * Index d'une page : texte normalisé concaténé et intervalle de chaque élément de texte de PDF.js.
 * @param {Array<{str?: string, hasEOL?: boolean}>} items `items` de page.getTextContent()
 * @returns {{text: string, spans: Array<[number, number]>}}
 */
export function buildPageIndex(items) {
  let text = '';
  const spans = [];
  for (const item of items ?? []) {
    const start = text.length;
    if (typeof item?.str === 'string') text += normalizeForSearch(item.str);
    spans.push([start, text.length]);
  }
  return { text, spans };
}

/**
 * Cherche une aiguille dans l'index d'une page.
 * @param {{text: string, spans: Array<[number, number]>}} index
 * @param {{text: string, offset: number}} needle
 * @param {number} length longueur du passage normalisé (pour l'étendue du surlignage)
 * @returns {{start: number, end: number, items: number[]} | null} intervalle du passage dans la page
 *   (borné à la page) et indices des éléments de texte à surligner
 */
export function findInIndex(index, needle, length) {
  if (!needle?.text || needle.text.length < MIN_NEEDLE) return null;
  const at = index.text.indexOf(needle.text);
  if (at < 0) return null;
  const start = Math.max(0, at - needle.offset);
  const end = Math.min(index.text.length, start + length);
  const items = [];
  index.spans.forEach(([a, b], i) => {
    if (b > a && a < end && b > start) items.push(i);
  });
  return { start, end, items };
}

/**
 * Vrai si l'URL est sur l'origine de la page (jamais de PDF tiers).
 * @param {string} url
 * @param {string} [base] URL de la page
 */
export function isSameOriginUrl(url, base = globalThis.location?.href) {
  try {
    const target = new URL(url, base);
    return target.origin === new URL(base).origin;
  } catch {
    return false;
  }
}

/**
 * Découpe un texte en lignes d'au plus `maxWidth` (mesure fournie : canvas 2D, ou doublure en test).
 * Les sauts de ligne du texte sont gardés ; un mot trop long est coupé.
 * @param {string} text
 * @param {number} maxWidth
 * @param {(s: string) => number} measure largeur d'une chaîne
 * @returns {string[]}
 */
export function wrapText(text, maxWidth, measure) {
  const lines = [];
  for (const paragraph of String(text ?? '').split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (measure(word) <= maxWidth) {
        line = word;
        continue;
      }
      // Mot plus large que la ligne : coupé caractère par caractère.
      let part = '';
      for (const char of word) {
        if (measure(part + char) > maxWidth && part) {
          lines.push(part);
          part = char;
        } else {
          part += char;
        }
      }
      line = part;
    }
    lines.push(line);
  }
  // Pas de lignes vides en tête ni en queue.
  while (lines.length && lines[0] === '') lines.shift();
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}
