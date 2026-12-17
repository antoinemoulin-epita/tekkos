/**
 * Carte côté monde (M10) : le régisseur l'allume sur la page « map » quand le monde est prêt.
 *
 * - World.enterMapMode : orbite libre (OrbitControls, amortissement, limites), noms des documents en 3D,
 *   canvas qui reçoit les pointeurs (html.world-map) ;
 * - tekkos:map-filter {types, ids} (ui/map.js) : types visibles dans la galaxie et sur les noms ; un
 *   document mis en avant qui sort du filtre n'est plus mis en avant ;
 * - tekkos:map-focus {document_id} : la constellation est mise en avant, l'orbite s'y centre (mapFlyTo) ;
 * - clic sur une étoile : son document est centré et annoncé à l'interface (tekkos:map-star) ;
 * - tekkos:map-ready {ready} : l'interface affiche ou retire Finale et Centrer.
 * La sortie du mode carte est faite par World à la navigation (ou par retireObjects hors de la carte).
 */
import { emit, on } from '../bridge/events.js';
import { Vector3 } from 'three';

/** Distance de la caméra à la constellation centrée. */
const FOCUS_DISTANCE = 9;
const FLY_DURATION = 1.2;

/** Largeur à partir de laquelle la liste est un panneau à droite (styles/app.css, mode carte). */
const SIDE_PANEL_MIN_WIDTH = 1024;
/** Décalage de la constellation centrée vers la gauche (part de la demi-largeur visible). */
const SIDE_PANEL_SHIFT = 0.32;

const _star = new Vector3();
const _center = new Vector3();
const _right = new Vector3();

/**
 * Point visé pour centrer une constellation : sur grand écran, le panneau de la liste couvre la droite de
 * l'image ; la cible de l'orbite est décalée vers la droite pour que la constellation apparaisse dans la
 * partie libre (même direction de vue, comme mapFlyTo).
 * @param {import('../world/World.js').World} world
 * @param {Vector3} center
 * @returns {Vector3}
 */
export function framedTarget(world, center) {
  const camera = world.camera;
  if (!camera || window.innerWidth < SIDE_PANEL_MIN_WIDTH) return center;
  camera.updateMatrixWorld();
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const halfWidth = FOCUS_DISTANCE * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
  return center.clone().addScaledVector(_right, halfWidth * SIDE_PANEL_SHIFT);
}

/**
 * Document d'une étoile : table chunk_id vers document_id (données de galaxy_data.php), sinon la
 * constellation dont le centre est le plus proche de l'étoile.
 * @param {import('../world/World.js').World} world
 * @param {number} chunkId
 * @param {Map<number, number>} chunkDocs
 * @returns {number | null}
 */
export function documentOfStar(world, chunkId, chunkDocs) {
  const known = chunkDocs.get(chunkId);
  if (known !== undefined) return known;
  const galaxy = world.galaxy;
  if (!galaxy.getStarLocalPosition(chunkId, _star)) return null;
  let best = null;
  let bestD = Infinity;
  for (const doc of galaxy.documents ?? []) {
    if (!Array.isArray(doc.center)) continue;
    const d = _center.fromArray(doc.center).distanceToSquared(_star);
    if (d < bestD) {
      bestD = d;
      best = doc.id;
    }
  }
  return best;
}

/**
 * Table chunk_id vers document_id d'une réponse de galaxy_data.php.
 * @param {any} data
 * @returns {Map<number, number>}
 */
export function chunkDocuments(data) {
  const map = new Map();
  for (const star of Array.isArray(data?.stars) ? data.stars : []) {
    const chunk = Number(star?.chunk_id);
    const doc = Number(star?.document_id);
    if (Number.isFinite(chunk) && Number.isFinite(doc)) map.set(chunk, doc);
  }
  return map;
}

/**
 * Allume la carte.
 * @param {import('../world/World.js').World} world
 * @param {{chunkDocs: () => Map<number, number>}} options
 * @returns {() => void} arrêt des écouteurs (le mode carte lui-même est quitté par World ou retireObjects)
 */
export function startMapPage(world, { chunkDocs }) {
  /** @type {number[] | null} documents visibles selon la liste HTML (null : tous) */
  let visible = null;

  /** @param {number | null} id */
  const focus = (id) => {
    const center = world.galaxy.focusDocument(id);
    if ('mapLabels' in world.lazyObjects()) world.mapLabels.focus(center ? id : null);
    if (center)
      void world.mapFlyTo(framedTarget(world, center), { distance: FOCUS_DISTANCE, duration: FLY_DURATION });
    return center;
  };

  const controls = world.enterMapMode({
    onStarClick: (chunkId) => {
      const id = documentOfStar(world, chunkId, chunkDocs());
      if (id === null) return;
      if (visible && !visible.includes(id)) return;
      focus(id);
      emit('map-star', { chunk_id: chunkId, document_id: id });
    },
  });
  if (!controls) return () => {};

  const offs = [
    on('map-filter', ({ types = null, ids = null } = {}) => {
      const list = Array.isArray(types) ? types : null;
      world.galaxy.setTypeFilter(list);
      if ('mapLabels' in world.lazyObjects()) world.mapLabels.setTypeFilter(list);
      visible = Array.isArray(ids) ? ids.map(Number) : null;
      const focused = world.galaxy.focusedDocument;
      if (focused !== null && visible && !visible.includes(focused)) focus(null);
    }),
    on('map-focus', ({ document_id: id } = {}) => {
      if (Number.isFinite(Number(id))) focus(Number(id));
    }),
  ];
  emit('map-ready', { ready: true });

  return () => {
    offs.forEach((off) => off());
    emit('map-ready', { ready: false });
  };
}
