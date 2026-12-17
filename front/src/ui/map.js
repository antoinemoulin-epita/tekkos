/**
 * Contrôleur de la page « map » (galaxy.php, M10 côté interface ; la 3D est pilotée par le régisseur,
 * sequences/map-page.js, à travers les événements tekkos:*).
 *
 * Sans JS, ou au niveau « Sans 3D » : la liste HTML seule, filtrée par le formulaire GET (serveur).
 * Avec JS :
 * - filtres par type et recherche par titre appliqués tout de suite à la liste (mêmes règles que
 *   mapview_filter côté serveur : types cochés, ou tous si aucun ; titre qui contient la recherche, sans
 *   tenir compte des majuscules ni des accents) ; [data-map-count] suit ; état « aucun document » construit
 *   en DOM. Un filtre plus large que celui de la page chargée (documents absents du DOM) repart par le
 *   formulaire GET (navigation htmx) ;
 * - avec le monde prêt (tekkos:map-ready) : bouton « Finale » affiché (tekkos:finale), boutons « Centrer »
 *   et clic sur un document de la liste : tekkos:map-focus {document_id} ; les filtres sont envoyés au
 *   monde (tekkos:map-filter) ; clic sur une étoile (tekkos:map-star) : le document est mis en avant dans
 *   la liste et annoncé ;
 * - les panneaux HTML portent [data-map-ui] : ils restent cliquables quand le canvas reçoit les pointeurs
 *   (html.world-map, posée par World.enterMapMode).
 * Clavier : tout se fait depuis la liste (Centrer, Ouvrir) et le bouton Finale.
 */
import { emit, on } from '../bridge/events.js';
import { registerPage } from '../bridge/pages.js';
import { el } from './dom.js';
import { formatInteger } from './format.js';

export const DOC_TYPES = Object.freeze(['pdf', 'docx', 'txt']);
/** Écrans où la composition passe en variante mobile (sequences/timing.js : MOBILE_MAX_WIDTH). */
const NARROW_QUERY = '(max-width: 819px)';
/** Délai de la recherche pendant la frappe (ms). */
const SEARCH_DELAY_MS = 180;

/**
 * Texte comparable : minuscules, sans accents (comme mapview_fold).
 * @param {unknown} text
 */
export function foldText(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '');
}

/**
 * Filtre normalisé : types (liste vide : tous, comme côté serveur) et recherche pliée.
 * @param {{types?: string[], query?: string}} input
 * @returns {{types: string[], query: string, needle: string}}
 */
export function normalizeFilter({ types = [], query = '' } = {}) {
  const picked = DOC_TYPES.filter((t) => types.includes(t));
  const trimmed = String(query ?? '')
    .trim()
    .slice(0, 255);
  return {
    types: picked.length === DOC_TYPES.length ? [] : picked,
    query: trimmed,
    needle: foldText(trimmed),
  };
}

/**
 * Un document passe-t-il le filtre ? (mapview_filter)
 * @param {{type?: string | null, title?: string}} doc
 * @param {{types: string[], needle: string}} filter
 */
export function matchesFilter(doc, filter) {
  if (filter.types.length && !filter.types.includes(String(doc.type ?? ''))) return false;
  return filter.needle === '' || foldText(doc.title).includes(filter.needle);
}

/**
 * Le filtre `next` peut-il être appliqué à la liste chargée avec `loaded` (tous ses documents sont déjà
 * dans le DOM) ? Vrai si ses types sont inclus dans ceux de la page et si sa recherche prolonge la sienne.
 * @param {{types: string[], needle: string}} loaded
 * @param {{types: string[], needle: string}} next
 */
export function canFilterLocally(loaded, next) {
  const loadedAll = loaded.types.length === 0;
  const typesOk = loadedAll || (next.types.length > 0 && next.types.every((t) => loaded.types.includes(t)));
  return typesOk && next.needle.includes(loaded.needle);
}

/**
 * Texte de [data-map-count] (même formulation que le gabarit).
 * @param {number} shown
 * @param {number} total
 * @param {boolean} filtered
 */
export function countText(shown, total, filtered) {
  const plural = (n) => (n > 1 ? 's' : '');
  if (!filtered) return `${formatInteger(total)} document${plural(total)}.`;
  return `${formatInteger(shown)} document${plural(shown)} sur ${formatInteger(total)}.`;
}

/**
 * Dernier nombre d'un texte au format français (« 3 documents sur 1 204. » donne 1204), ou null.
 * @param {string} text
 */
export function lastNumber(text) {
  const matches = String(text ?? '')
    .replace(/\s/g, ' ')
    .match(/\d+(?: \d{3})*/g);
  if (!matches) return null;
  const value = Number(matches[matches.length - 1].replace(/ /g, ''));
  return Number.isFinite(value) ? value : null;
}

/**
 * Monte la carte côté interface.
 * @param {HTMLElement} root #page[data-page="map"]
 * @returns {() => void}
 */
export function mountMap(root) {
  const form = /** @type {HTMLFormElement | null} */ (root.querySelector('form[data-map-filters]'));
  const list = root.querySelector('[data-map-list]');
  const count = root.querySelector('[data-map-count]');
  const finale = /** @type {HTMLButtonElement | null} */ (root.querySelector('button[data-finale]'));
  const items = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('[data-map-item]')]);
  /** @type {Array<() => void>} */
  const offs = [];

  // Panneaux HTML cliquables au-dessus du canvas en mode carte.
  for (const panel of root.querySelectorAll('[data-map-panel], [data-map-empty], [data-map-controls]')) {
    panel.setAttribute('data-map-ui', '');
  }
  // Écran étroit : le texte d'en-tête défile comme la page (sinon un glissé dessus ferait tourner la carte).
  const header = root.querySelector('[data-map] > header');
  const narrow = typeof window.matchMedia === 'function' ? window.matchMedia(NARROW_QUERY) : null;
  const syncHeader = () => header?.toggleAttribute('data-map-ui', Boolean(narrow?.matches));
  syncHeader();
  narrow?.addEventListener?.('change', syncHeader);
  offs.push(() => narrow?.removeEventListener?.('change', syncHeader));

  const centerButtons = /** @type {HTMLButtonElement[]} */ ([
    ...root.querySelectorAll('button[data-focus-document]'),
  ]);
  /** Sans monde (repli) : ni Finale ni Centrer, la liste suffit. */
  const setWorldReady = (ready) => {
    if (finale) finale.hidden = !ready;
    for (const button of centerButtons) button.hidden = !ready;
    root.toggleAttribute('data-map-world', ready);
  };
  setWorldReady(false);

  // Annonce des actions de la carte 3D (étoile cliquée), pour les lecteurs d'écran.
  const announcer = el('p', { className: 'sr-only', attrs: { role: 'status', 'data-map-announce': '' } });
  (count?.parentElement ?? root).append(announcer);

  const readForm = () => {
    if (!form) return normalizeFilter();
    const types = [...form.querySelectorAll('input[data-map-type]')]
      .filter((input) => /** @type {HTMLInputElement} */ (input).checked)
      .map((input) => /** @type {HTMLInputElement} */ (input).value);
    const search = /** @type {HTMLInputElement | null} */ (form.querySelector('[data-map-search]'));
    return normalizeFilter({ types, query: search?.value ?? '' });
  };
  const loaded = readForm();
  const loadedFiltered = loaded.types.length > 0 || loaded.needle !== '';
  const total = (loadedFiltered ? lastNumber(count?.textContent ?? '') : null) ?? items.length;

  /** @type {HTMLElement | null} */
  let noMatch = null;
  let current = loaded;

  function apply(filter) {
    current = filter;
    const ids = [];
    for (const item of items) {
      const visible = matchesFilter({ type: item.dataset.type, title: item.dataset.title }, filter);
      item.hidden = !visible;
      if (visible) ids.push(Number(item.dataset.documentId));
    }
    const filtered = filter.types.length > 0 || filter.needle !== '';
    if (count) count.textContent = countText(ids.length, total, filtered);
    if (list instanceof HTMLElement) {
      list.hidden = ids.length === 0;
      if (ids.length === 0 && items.length > 0) {
        noMatch ??= buildNoMatch();
        if (!noMatch.isConnected) list.after(noMatch);
      } else noMatch?.remove();
    }
    emit('map-filter', { types: filter.types.length ? filter.types : null, query: filter.query, ids });
  }

  function buildNoMatch() {
    const box = el('div', {
      className: 'empty rounded-lg border border-dashed border-line px-6 py-10',
      attrs: { 'data-map-no-match': '', 'data-map-ui': '' },
    });
    const header = el('header');
    header.append(
      el('h3', { className: 'text-xl font-medium', text: 'Aucun document ne correspond' }),
      el('p', { className: 'text-dim', text: "Cochez d'autres types ou changez la recherche." }),
    );
    box.append(header);
    return box;
  }

  /** Filtre courant du formulaire : appliqué ici si possible, sinon envoyé au serveur. */
  function update() {
    const next = readForm();
    if (!list || !canFilterLocally(loaded, next)) {
      form?.requestSubmit();
      return;
    }
    apply(next);
  }

  let searchTimer = 0;
  if (form) {
    const onChange = (event) => {
      const target = /** @type {HTMLElement} */ (event.target);
      if (target.matches('input[data-map-type]')) update();
    };
    const onInput = (event) => {
      const target = /** @type {HTMLElement} */ (event.target);
      if (!target.matches('[data-map-search]')) return;
      clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        // Recherche élargie au-delà de la page chargée : on attend « Filtrer » (pas de navigation à la frappe).
        const next = readForm();
        if (list && canFilterLocally(loaded, next)) apply(next);
      }, SEARCH_DELAY_MS);
    };
    /** Capture : passe avant htmx (hx-boost), qui enverrait le formulaire. */
    const onSubmit = (event) => {
      if (event.target !== form) return;
      const next = readForm();
      if (!list || !canFilterLocally(loaded, next)) return;
      event.preventDefault();
      event.stopPropagation();
      clearTimeout(searchTimer);
      apply(next);
    };
    form.addEventListener('change', onChange);
    form.addEventListener('input', onInput);
    root.addEventListener('submit', onSubmit, { capture: true });
    offs.push(() => {
      form.removeEventListener('change', onChange);
      form.removeEventListener('input', onInput);
      root.removeEventListener('submit', onSubmit, { capture: true });
      clearTimeout(searchTimer);
    });
  }

  /** @param {number} id */
  function focusDocument(id) {
    if (!Number.isFinite(id) || !root.hasAttribute('data-map-world')) return;
    markCurrent(id);
    emit('map-focus', { document_id: id });
  }

  /** @param {number | null} id */
  function markCurrent(id) {
    for (const item of items) {
      if (Number(item.dataset.documentId) === id) item.setAttribute('data-map-current', '');
      else item.removeAttribute('data-map-current');
    }
  }

  /** @param {MouseEvent} event */
  const onClick = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const center = target.closest('button[data-focus-document]');
    if (center instanceof HTMLElement) {
      focusDocument(Number(center.dataset.focusDocument));
      return;
    }
    if (target.closest('button[data-finale]')) {
      emit('finale', {});
      return;
    }
    // Clic sur un document de la liste (hors liens et boutons) : centrer.
    if (target.closest('a, button, input, label')) return;
    const item = target.closest('[data-map-item]');
    if (item instanceof HTMLElement && root.contains(item)) focusDocument(Number(item.dataset.documentId));
  };
  root.addEventListener('click', onClick);
  offs.push(() => root.removeEventListener('click', onClick));

  offs.push(
    on('map-ready', ({ ready } = {}) => {
      setWorldReady(Boolean(ready));
      // Le monde reprend l'état des filtres de la liste.
      if (ready) apply(current);
      else markCurrent(null);
    }),
    on('map-star', ({ document_id: id } = {}) => {
      const item = items.find((i) => Number(i.dataset.documentId) === Number(id));
      if (!item) return;
      markCurrent(Number(id));
      if (!item.hidden) item.scrollIntoView({ block: 'nearest' });
      announcer.textContent = `Document centré : ${item.dataset.title ?? ''}.`;
    }),
  );
  return () => {
    offs.forEach((off) => off());
    announcer.remove();
    noMatch?.remove();
  };
}

registerPage('map', (root) => mountMap(root));
