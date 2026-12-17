/**
 * Cadran des distances (M5, M7) : SVG accessible à côté du chat, présent à tous les niveaux de qualité.
 *
 * - anneaux de distance 0,2 / 0,4 / 0,6 / 0,8 (le centre est la question, distance 0) ;
 * - anneau du seuil en pointillé ;
 * - un point par passage du top, à une distance du centre proportionnelle à sa distance réelle ;
 *   titre et distance au survol et au focus (élément <title>, et légende visible sous le cadran) ;
 * - points au-delà du seuil visibles (classe is-far), au-delà de 1 posés sur le bord ;
 * - alternative : tableau visuellement masqué (passage, document, distance, position par rapport au seuil).
 *
 * CSP : aucun attribut style. Positions par attributs SVG (cx, cy, r), couleurs par classes (app.css).
 * Réagit à tekkos:retrieval et tekkos:notfound ; se vide à tekkos:ask.
 */
import { on } from '../bridge/events.js';
import { formatDistance, sourceType, TYPE_LABELS } from './format.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
export const DIAL_SIZE = 240;
const CENTER = DIAL_SIZE / 2;
/** Rayon en unités SVG pour une distance de 1. */
const SCALE = 100;
/** Distance maximale représentée (au-delà, le point est posé sur le bord). */
const MAX_DISTANCE = 1.08;
export const RINGS = Object.freeze([0.2, 0.4, 0.6, 0.8]);

/**
 * Position d'un point : rayon = distance (bornée), angle réparti selon le rang (premier passage en haut).
 * @param {number} distance
 * @param {number} index rang dans le top (0 = le plus proche)
 * @param {number} count taille du top
 * @returns {{x: number, y: number}}
 */
export function pointPosition(distance, index, count) {
  const r = Math.min(Math.max(distance, 0), MAX_DISTANCE) * SCALE;
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / Math.max(count, 1);
  return { x: round(CENTER + r * Math.cos(angle)), y: round(CENTER + r * Math.sin(angle)) };
}

/** @param {number} v */
function round(v) {
  return Math.round(v * 100) / 100;
}

/**
 * @param {string} name
 * @param {Record<string, string | number>} [attrs]
 * @returns {SVGElement}
 */
function svg(name, attrs = {}) {
  const el = /** @type {SVGElement} */ (document.createElementNS(SVG_NS, name));
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

/**
 * Libellé complet d'un passage (accessibilité et légende).
 * @param {any} item
 * @param {number} threshold
 */
export function pointLabel(item, threshold) {
  const type = TYPE_LABELS[sourceType(item) ?? ''] ?? 'Fichier';
  const side = item.distance <= threshold ? 'sous le seuil' : 'au-delà du seuil';
  return `Passage ${item.n} : ${item.title} (${type}), distance ${formatDistance(item.distance)}, ${side}`;
}

/**
 * Construit le SVG du cadran.
 * @param {{top: Array<any>, threshold: number}} data
 * @returns {SVGSVGElement}
 */
export function buildDialSvg({ top, threshold }) {
  const root = /** @type {SVGSVGElement} */ (
    svg('svg', {
      viewBox: `0 0 ${DIAL_SIZE} ${DIAL_SIZE}`,
      class: 'dial-svg',
      role: 'group',
      'aria-label': `Cadran des distances : ${top.length} passages, seuil ${formatDistance(threshold)}`,
      focusable: 'false',
    })
  );

  const rings = svg('g', { class: 'dial-rings', 'aria-hidden': 'true' });
  for (const d of RINGS) {
    rings.append(svg('circle', { cx: CENTER, cy: CENTER, r: d * SCALE, class: 'dial-ring' }));
    const label = svg('text', { x: CENTER + 3, y: round(CENTER - d * SCALE + 9), class: 'dial-ring-label' });
    label.textContent = formatDistance(d).replace(/0$/, '');
    rings.append(label);
  }
  rings.append(svg('circle', { cx: CENTER, cy: CENTER, r: 2.5, class: 'dial-center' }));
  if (Number.isFinite(threshold)) {
    rings.append(
      svg('circle', {
        cx: CENTER,
        cy: CENTER,
        r: round(Math.min(threshold, MAX_DISTANCE) * SCALE),
        class: 'dial-threshold',
        'stroke-dasharray': '4 4',
        'data-threshold': String(threshold),
      }),
    );
  }
  root.append(rings);

  const points = svg('g', { class: 'dial-points' });
  top.forEach((item, index) => {
    const { x, y } = pointPosition(item.distance, index, top.length);
    const near = item.distance <= threshold;
    const label = pointLabel(item, threshold);
    const type = sourceType(item) ?? 'unknown';
    const point = svg('circle', {
      cx: x,
      cy: y,
      r: 6,
      class: `dial-point ${near ? 'is-near' : 'is-far'} type-${type}`,
      tabindex: 0,
      role: 'img',
      'aria-label': label,
      'data-n': item.n,
      'data-chunk-id': item.chunk_id,
      'data-distance': item.distance,
    });
    const title = svg('title');
    title.textContent = label;
    point.append(title);
    points.append(point);
  });
  root.append(points);
  return root;
}

/**
 * Tableau visuellement masqué, alternative au cadran. Le masquage est posé sur un conteneur : un tableau
 * ne se laisse pas réduire à 1 px (il déborderait de la page sur mobile).
 * @param {{top: Array<any>, threshold: number}} data
 * @returns {HTMLDivElement}
 */
export function buildDialTable({ top, threshold }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'sr-only';
  const table = document.createElement('table');
  const caption = document.createElement('caption');
  caption.textContent = `Distances des passages les plus proches de la question (seuil ${formatDistance(threshold)} ; plus la distance est petite, plus le passage est proche)`;
  table.append(caption);
  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const label of ['Passage', 'Document', 'Distance', 'Seuil']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    headRow.append(th);
  }
  head.append(headRow);
  const body = document.createElement('tbody');
  for (const item of top) {
    const row = document.createElement('tr');
    const cells = [
      String(item.n),
      String(item.title ?? ''),
      formatDistance(item.distance),
      item.distance <= threshold ? 'sous le seuil' : 'au-delà du seuil',
    ];
    cells.forEach((text, i) => {
      const cell = document.createElement(i === 0 ? 'th' : 'td');
      if (i === 0) cell.setAttribute('scope', 'row');
      cell.textContent = text;
      row.append(cell);
    });
    body.append(row);
  }
  table.append(head, body);
  wrapper.append(table);
  return wrapper;
}

/**
 * Normalise les données d'un événement retrieval ou notfound (entrées invalides retirées, tri par distance).
 * @param {any} detail
 * @returns {{top: Array<any>, threshold: number} | null}
 */
export function dialData(detail) {
  if (!detail || !Array.isArray(detail.top)) return null;
  const top = detail.top
    .filter((t) => t && Number.isFinite(Number(t.distance)))
    .map((t, i) => ({ ...t, n: Number.isFinite(t.n) ? t.n : i + 1, distance: Number(t.distance) }));
  const threshold = Number(detail.threshold);
  return { top, threshold: Number.isFinite(threshold) ? threshold : NaN };
}

/**
 * Monte le cadran dans [data-dial] (gabarit du chat).
 * @param {HTMLElement} root #page
 * @returns {() => void} démontage
 */
export function mountDial(root) {
  const container = root.querySelector('[data-dial]');
  if (!(container instanceof HTMLElement)) return () => {};
  const figure = container.querySelector('[data-dial-figure]');
  const caption = container.querySelector('[data-dial-caption]');
  const summary = container.querySelector('[data-dial-summary]');
  if (!(figure instanceof HTMLElement)) return () => {};
  const defaultCaption = caption?.textContent ?? '';

  /** @param {any} detail */
  function render(detail) {
    const data = dialData(detail);
    if (!data) return;
    figure.replaceChildren(buildDialSvg(data), buildDialTable(data));
    const near = data.top.filter((t) => t.distance <= data.threshold).length;
    if (summary) {
      summary.textContent =
        data.top.length === 0
          ? 'Aucun passage trouvé.'
          : near === 0
            ? `Aucun passage sous le seuil de ${formatDistance(data.threshold)}, sur ${data.top.length}.`
            : `${near} passage${near > 1 ? 's' : ''} sous le seuil de ${formatDistance(data.threshold)}, sur ${data.top.length}.`;
    }
    if (caption) caption.textContent = defaultCaption;
    container.hidden = false;
  }

  function clear() {
    figure.replaceChildren();
    if (summary) summary.textContent = '';
    if (caption) caption.textContent = defaultCaption;
    container.hidden = true;
  }

  /** @param {Event} event */
  function describe(event) {
    const point = event.target instanceof Element ? event.target.closest('.dial-point') : null;
    if (point && caption) caption.textContent = point.getAttribute('aria-label') ?? '';
  }

  figure.addEventListener('mouseover', describe);
  figure.addEventListener('focusin', describe);
  const offs = [on('retrieval', render), on('notfound', render), on('ask', clear)];
  return () => {
    offs.forEach((off) => off());
    figure.removeEventListener('mouseover', describe);
    figure.removeEventListener('focusin', describe);
  };
}
