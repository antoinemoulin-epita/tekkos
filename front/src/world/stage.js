/**
 * Cadrage de la scène d'après la mise en page (contrat data-stage de #page, templates/layout.php et
 * styles/app.css, « Mise en page scène ») :
 * - side : à partir de 1100 px, l'interface tient dans une colonne à gauche et [data-stage-area] (vide,
 *   aria-hidden) couvre la zone libre de droite : la scène se centre dans ce rectangle, et le voile de
 *   lecture de la galaxie atténue le décor sous la colonne (à gauche du bord de la zone). Sous 1100 px, la
 *   zone est masquée (largeur nulle) : scène au centre de l'écran, sans voile ;
 * - center (fx-lab, carte) : scène au centre de l'écran, sans voile ;
 * - none : la page a sa propre mise en scène. Accueil des visiteurs : sur grand écran (deux colonnes, les
 *   emplacements [data-chapter-stage] du récit à droite du texte), la scène se centre dans toute la place
 *   libre, du bord gauche de cette colonne au bord droit de l'image : l'en-tête, dont le texte déborde de la
 *   colonne de gauche, n'est jamais touché par l'orbe ; sur une colonne (mobile, tablette), elle suit
 *   l'emplacement horizontalement ; pages d'erreur : centre ;
 * - attribut absent ou inconnu (ancien gabarit, transition) : comme center.
 *
 * Lecture du DOM seulement (getBoundingClientRect) : appelée par World à la navigation et au
 * redimensionnement, jamais à chaque image.
 */
import { CENTER_STAGE } from './camera-rig.js';

/** @typedef {'side' | 'center' | 'none'} StageMode */

const MODES = Object.freeze(['side', 'center', 'none']);

/**
 * Mode de mise en page de #page (center par défaut).
 * @param {HTMLElement | null | undefined} page
 * @returns {StageMode}
 */
export function stageMode(page) {
  const value = page?.dataset?.stage;
  return /** @type {StageMode} */ (MODES.includes(/** @type {string} */ (value)) ? value : 'center');
}

/**
 * Rectangle visible d'un élément (largeur et hauteur non nulles), sinon null.
 * @param {Element | null | undefined} element
 */
function visibleRect(element) {
  if (!element || typeof element.getBoundingClientRect !== 'function') return null;
  const r = element.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
}

/**
 * Cadrage de la scène pour la page affichée.
 * @param {{left: number, top: number, width: number, height: number}} viewport rectangle du canvas (px CSS)
 * @param {Document | null} [doc]
 * @returns {import('./camera-rig.js').Stage & {mode: StageMode, area: boolean}}
 *   area : vrai si la scène est centrée dans [data-stage-area]
 */
export function readStage(viewport, doc = typeof document === 'undefined' ? null : document) {
  const page = doc?.getElementById('page') ?? null;
  const mode = stageMode(page);
  const width = Math.max(1, viewport.width);
  const height = Math.max(1, viewport.height);
  const ndcX = (/** @type {number} */ px) => ((px - viewport.left) / width) * 2 - 1;
  const ndcY = (/** @type {number} */ py) => 1 - ((py - viewport.top) / height) * 2;
  const centered = { ...CENTER_STAGE, aspect: width / height, mode, area: false };

  if (mode === 'side' && page) {
    const r = visibleRect(page.querySelector('[data-stage-area]'));
    if (!r) return centered;
    // Partie du rectangle qui est dans l'image (la zone est fixe et pleine hauteur, mais rien ne l'impose).
    const top = Math.max(r.top, viewport.top);
    const bottom = Math.min(r.bottom, viewport.top + height);
    const y = bottom - top > 1 ? ndcY((top + bottom) / 2) : 0;
    const aspect = r.width / Math.max(1, bottom - top > 1 ? bottom - top : r.height);
    return { mode, area: true, x: ndcX(r.left + r.width / 2), y, veil: 1, edge: ndcX(r.left), aspect };
  }
  if (mode === 'none' && page) {
    // Récit de l'accueil : même colonne pour tous les chapitres ; seul l'axe horizontal compte (défilement).
    for (const element of page.querySelectorAll('[data-chapter-stage]')) {
      const r = visibleRect(element);
      if (!r) continue;
      // Colonne de l'image à droite du texte : la zone va de son bord gauche au bord droit de l'image.
      if (r.left - viewport.left > width / 2) {
        const right = viewport.left + width;
        return { ...centered, x: ndcX((r.left + right) / 2), aspect: (right - r.left) / height };
      }
      return { ...centered, x: ndcX(r.left + r.width / 2) };
    }
  }
  return centered;
}
