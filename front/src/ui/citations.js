/**
 * Citations de la réponse : les marqueurs [n] deviennent des boutons construits en DOM (jamais innerHTML).
 *
 * - createCitationParser() découpe un texte qui arrive par morceaux en segments texte et citation,
 *   même quand un marqueur est coupé entre deux morceaux (« [ » puis « 2] »).
 * - appendSegments() ajoute ces segments à un conteneur (nœuds texte et boutons).
 * - bindCitations() branche les écouteurs délégués : clic -> tekkos:source-open {chunk_id},
 *   survol ou focus -> tekkos:citation {n, chunk_id}.
 */
import { emit } from '../bridge/events.js';

/** Marqueur complet : 1 ou 2 chiffres entre crochets (comme chatview_cite_html() en PHP). */
const MARKER = /\[(\d{1,2})\]/g;
/** Début possible d'un marqueur en fin de morceau : « [ », « [1 », « [12 ». */
const PARTIAL_TAIL = /\[\d{0,2}$/;

/**
 * @typedef {{type: 'text', text: string} | {type: 'cite', n: number, raw: string}} Segment
 */

/**
 * Parseur incrémental des marqueurs [n].
 * @param {{isKnown?: (n: number) => boolean}} [options] un marqueur inconnu reste du texte
 */
export function createCitationParser({ isKnown = () => true } = {}) {
  let pending = '';

  /** @param {string} text @returns {Segment[]} */
  function split(text) {
    /** @type {Segment[]} */
    const segments = [];
    let last = 0;
    for (const match of text.matchAll(MARKER)) {
      const n = Number(match[1]);
      if (!isKnown(n)) continue;
      if (match.index > last) segments.push({ type: 'text', text: text.slice(last, match.index) });
      segments.push({ type: 'cite', n, raw: match[0] });
      last = match.index + match[0].length;
    }
    if (last < text.length) segments.push({ type: 'text', text: text.slice(last) });
    return merge(segments);
  }

  return {
    /**
     * Ajoute un morceau ; renvoie les segments sûrs (la fin qui peut commencer un marqueur est gardée).
     * @param {string} chunk
     * @returns {Segment[]}
     */
    push(chunk) {
      const text = pending + chunk;
      const tail = text.match(PARTIAL_TAIL);
      const cut = tail ? text.length - tail[0].length : text.length;
      pending = text.slice(cut);
      return split(text.slice(0, cut));
    },
    /** Fin de la réponse : la fin gardée est rendue telle quelle. @returns {Segment[]} */
    flush() {
      const rest = pending;
      pending = '';
      return rest ? split(rest) : [];
    },
    reset() {
      pending = '';
    },
  };
}

/** Fusionne les segments texte voisins. @param {Segment[]} segments */
function merge(segments) {
  /** @type {Segment[]} */
  const out = [];
  for (const segment of segments) {
    const prev = out[out.length - 1];
    if (segment.type === 'text' && prev?.type === 'text') prev.text += segment.text;
    else if (segment.type !== 'text' || segment.text !== '') out.push(segment);
  }
  return out;
}

/**
 * Texte lisible d'une suite de segments, pour la zone aria-live : « [2] » devient « (source 2) ».
 * @param {Segment[]} segments
 * @param {(n: number) => string} [cite]
 */
export function segmentsToText(segments, cite = (n) => ` (source ${n})`) {
  return segments.map((s) => (s.type === 'text' ? s.text : cite(s.n))).join('');
}

/**
 * Bouton d'une citation.
 * @param {number} n
 * @param {{chunk_id?: number, title?: string} | undefined} source
 * @returns {HTMLButtonElement}
 */
export function createCitationButton(n, source) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'citation';
  button.dataset.citation = String(n);
  if (source?.chunk_id !== undefined) button.dataset.chunkId = String(source.chunk_id);
  button.textContent = `[${n}]`;
  const label = source?.title ? `Source ${n} : ${source.title}` : `Source ${n}`;
  button.setAttribute('aria-label', `${label}. Afficher le passage`);
  return button;
}

/**
 * Ajoute des segments à un conteneur : nœuds texte et boutons de citation.
 * @param {HTMLElement} container
 * @param {Segment[]} segments
 * @param {(n: number) => ({chunk_id?: number, title?: string} | undefined)} lookup source d'un numéro
 */
export function appendSegments(container, segments, lookup) {
  for (const segment of segments) {
    if (segment.type === 'text') {
      const last = container.lastChild;
      if (last && last.nodeType === Node.TEXT_NODE) last.appendData(segment.text);
      else container.append(document.createTextNode(segment.text));
    } else {
      container.append(createCitationButton(segment.n, lookup(segment.n)));
    }
  }
}

/**
 * Écouteurs délégués des citations d'un conteneur.
 * @param {HTMLElement} container
 * @returns {() => void} retrait des écouteurs
 */
export function bindCitations(container) {
  /** @param {Event} event */
  const find = (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-citation]') : null;
    return target instanceof HTMLElement && container.contains(target) ? target : null;
  };
  /** @param {HTMLElement} button */
  const detail = (button) => ({
    n: Number(button.dataset.citation),
    chunk_id: button.dataset.chunkId !== undefined ? Number(button.dataset.chunkId) : null,
  });
  const onClick = (event) => {
    const button = find(event);
    if (!button) return;
    const { chunk_id } = detail(button);
    if (chunk_id !== null) emit('source-open', { chunk_id });
  };
  const onHover = (event) => {
    const button = find(event);
    if (button) emit('citation', detail(button));
  };
  container.addEventListener('click', onClick);
  container.addEventListener('mouseover', onHover);
  container.addEventListener('focusin', onHover);
  return () => {
    container.removeEventListener('click', onClick);
    container.removeEventListener('mouseover', onHover);
    container.removeEventListener('focusin', onHover);
  };
}
