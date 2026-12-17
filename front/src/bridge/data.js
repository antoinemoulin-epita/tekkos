/**
 * Données des étoiles : GET /galaxy_data.php, puis tekkos:galaxy (CONTRACTS §4 et §6).
 * Le monde ne fait aucun appel réseau : c'est ce pont qui va chercher les données et les émet.
 *
 * - Appel seulement si l'utilisateur est connecté (#page[data-auth="1"], posé par le gabarit).
 * - Nouvel appel : à la connexion (data-auth passe à 1), après un dépôt (tekkos:ingested), et en arrivant
 *   sur une page où la liste des documents a pu changer (tableau de bord, documents, carte).
 * - À la déconnexion : galaxie vide émise, pour qu'aucune étoile d'un compte ne reste à l'écran.
 * - Réponse identique à la précédente : rien n'est émis (la galaxie n'est pas reconstruite pour rien).
 * - En cas d'échec : rien n'est émis et rien n'est affiché (la galaxie est décorative, la liste HTML fait foi).
 */
import { emit, on } from './events.js';

export const GALAXY_URL = '/galaxy_data.php';
const REFRESH_PAGES = new Set(['dashboard', 'documents', 'galaxy']);
const TYPES = new Set(['pdf', 'docx', 'txt']);

/** Galaxie vide (déconnexion). */
export const EMPTY_GALAXY = Object.freeze({ version: 1, layout: 'constellations', documents: [], stars: [] });

/**
 * @typedef {{version: number, layout: string, documents: Array<{id: number, title: string, type: string}>,
 *   stars: Array<{chunk_id: number, document_id: number, position: number}>}} GalaxyData
 */

/**
 * @param {HTMLElement | null} [root]
 * @returns {boolean}
 */
export function isAuthenticated(root = document.getElementById('page')) {
  return root?.dataset.auth === '1';
}

/**
 * Valide et nettoie une réponse : entrées invalides retirées, types inconnus ramenés à « txt ».
 * @param {unknown} data
 * @returns {GalaxyData | null}
 */
export function normalizeGalaxy(data) {
  if (!data || typeof data !== 'object') return null;
  const raw = /** @type {any} */ (data);
  if (!Array.isArray(raw.documents) || !Array.isArray(raw.stars)) return null;
  const documents = raw.documents
    .filter((d) => d && Number.isInteger(d.id))
    .map((d) => ({ id: d.id, title: String(d.title ?? ''), type: TYPES.has(d.type) ? d.type : 'txt' }));
  const ids = new Set(documents.map((d) => d.id));
  const stars = raw.stars
    .filter((s) => s && Number.isInteger(s.chunk_id) && ids.has(s.document_id) && Number.isFinite(s.position))
    .map((s) => ({ chunk_id: s.chunk_id, document_id: s.document_id, position: s.position }));
  return {
    version: Number.isFinite(raw.version) ? raw.version : 1,
    layout: raw.layout === 'semantic' ? 'semantic' : 'constellations',
    documents,
    stars,
  };
}

/**
 * Empreinte courte d'une réponse, pour ne pas réémettre la même galaxie.
 * @param {GalaxyData} data
 * @returns {string}
 */
export function galaxySignature(data) {
  let sum = 0;
  for (const s of data.stars) sum = (sum + s.chunk_id * 31 + s.position) % 2147483647;
  const docs = data.documents.map((d) => `${d.id}:${d.type}:${d.title.length}`).join(',');
  return `${data.layout}|${docs}|${data.stars.length}|${sum}`;
}

/**
 * Récupère la galaxie de l'utilisateur connecté.
 * @param {{fetchImpl?: typeof fetch, signal?: AbortSignal}} [options]
 * @returns {Promise<GalaxyData | null>} null si la réponse n'est pas un JSON valide
 */
export async function fetchGalaxy({ fetchImpl = globalThis.fetch, signal } = {}) {
  const response = await fetchImpl(GALAXY_URL, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal,
  });
  if (!response.ok) return null;
  // Session expirée : la page de connexion (HTML) peut revenir à la place du JSON.
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) return null;
  return normalizeGalaxy(await response.json());
}

/**
 * Branche le pont de données. Idempotent : un second appel renvoie le même arrêt.
 * @param {{fetchImpl?: typeof fetch}} [options]
 * @returns {() => void} arrêt (écouteurs retirés, requête en cours annulée)
 */
export function initGalaxyData({ fetchImpl } = {}) {
  if (active) return active.stop;
  let authenticated = false;
  let signature = '';
  /** @type {AbortController | null} */
  let controller = null;

  async function refresh() {
    controller?.abort();
    if (!isAuthenticated()) {
      if (authenticated) {
        signature = '';
        emit('galaxy', EMPTY_GALAXY);
      }
      authenticated = false;
      return;
    }
    authenticated = true;
    const current = new AbortController();
    controller = current;
    try {
      const data = await fetchGalaxy({ fetchImpl, signal: current.signal });
      if (!data || current.signal.aborted) return;
      const next = galaxySignature(data);
      if (next === signature) return;
      signature = next;
      emit('galaxy', data);
    } catch {
      // Réseau indisponible ou requête annulée : la galaxie garde son état.
    } finally {
      if (controller === current) controller = null;
    }
  }

  const offs = [
    on('navigate', ({ page }) => {
      if (isAuthenticated() !== authenticated || REFRESH_PAGES.has(page)) refresh();
    }),
    on('ingested', () => refresh()),
  ];
  refresh();

  active = {
    stop() {
      offs.forEach((off) => off());
      controller?.abort();
      active = null;
    },
  };
  return active.stop;
}

/** @type {{stop: () => void} | null} */
let active = null;
