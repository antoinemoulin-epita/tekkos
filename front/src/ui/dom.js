/**
 * Petits constructeurs DOM partagés par les modules d'interface. Tout le texte passe par textContent.
 */
import { TYPE_LABELS } from './format.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Tracés des icônes de type (identiques à templates/partials/doc-type.php). */
const ICON_PATHS = Object.freeze({
  pdf: [
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
    'M14 2v6h6',
    'M8 13h2.5a1.5 1.5 0 0 1 0 3H8v-3zm0 3v3',
  ],
  docx: [
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
    'M14 2v6h6',
    'm8 12 1.5 6 2.5-4 2.5 4 1.5-6',
  ],
  txt: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8M8 17h6'],
  unknown: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6'],
});

/** Classes de couleur par type (écrites en entier pour que Tailwind les trouve). */
const BADGE_COLORS = Object.freeze({
  pdf: 'border-pdf/40 text-pdf',
  docx: 'border-docx/40 text-docx',
  txt: 'border-txt/40 text-txt',
  unknown: 'border-line text-dim',
});

/**
 * Crée un élément avec ses classes et son texte.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {{className?: string, text?: string, attrs?: Record<string, string>}} [options]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function el(tag, { className, text, attrs } = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

/**
 * Pastille de type de document : icône, étiquette et couleur (même rendu que le partial PHP doc-type).
 * @param {string | null} type pdf, docx, txt ou null
 * @returns {HTMLSpanElement}
 */
export function createTypeBadge(type) {
  const key = type && type in TYPE_LABELS ? type : 'unknown';
  const badge = el('span', {
    className: `badge gap-1.5 rounded-md border bg-surface-2 px-2 py-0.5 font-mono text-xs ${BADGE_COLORS[key]}`,
  });
  const icon = document.createElementNS(SVG_NS, 'svg');
  for (const [name, value] of Object.entries({
    'aria-hidden': 'true',
    focusable: 'false',
    width: '14',
    height: '14',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  })) {
    icon.setAttribute(name, value);
  }
  for (const d of ICON_PATHS[key]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    icon.append(path);
  }
  badge.append(icon, document.createTextNode(TYPE_LABELS[key] ?? 'Fichier'));
  return badge;
}

/**
 * Lecture de prefers-reduced-motion (indépendante du niveau de qualité, THE_PLAN §4.5).
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
