/**
 * Pointeur au-dessus du monde (prisme de lumière) : le canvas #world a `pointer-events: none` hors de la carte,
 * donc World écoute la fenêtre et demande ici si le pointeur survole l'interface. Au-dessus d'un élément
 * d'interface (lien, bouton, champ, texte, panneau), le monde ne réagit pas : l'interface reste prioritaire.
 */

/** Éléments interactifs ou porteurs de texte : jamais de réaction du monde dessous. */
const INTERFACE_SELECTOR = [
  'a',
  'button',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  'dialog',
  '[role="button"]',
  '[role="link"]',
  '[role="dialog"]',
  '[contenteditable]',
  '[tabindex]:not([tabindex="-1"])',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'dt',
  'dd',
  'blockquote',
  'figcaption',
  'pre',
  'table',
  'img',
  'svg',
  'video',
  'header',
  'footer',
  'nav',
  'form',
  '[data-ui]',
].join(', ');

/** Résultat par élément (les panneaux changent rarement de fond) : pas de recalcul de style à chaque mouvement. */
const panelCache = new WeakMap();

/**
 * Vrai si l'élément a un fond visible (panneau, carte, bandeau).
 * @param {Element} element
 */
function isPanel(element) {
  let known = panelCache.get(element);
  if (known === undefined) {
    const style = getComputedStyle(element);
    const color = style.backgroundColor;
    const alpha = /rgba?\(([^)]+)\)/.exec(color)?.[1].split(',')[3];
    const opaque = color !== 'transparent' && (alpha === undefined || Number.parseFloat(alpha) > 0.04);
    known = opaque || style.backgroundImage !== 'none';
    panelCache.set(element, known);
  }
  return known;
}

/**
 * Le pointeur survole-t-il l'interface (et non le monde) ?
 * @param {EventTarget | null} target cible de l'événement de pointeur
 * @returns {boolean}
 */
export function isInterfaceTarget(target) {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) return false;
  // Carte : le canvas reçoit lui-même les pointeurs.
  if (target.id === 'world') return false;
  if (target.closest(INTERFACE_SELECTOR)) return true;
  for (let node = target; node && node !== document.body; node = node.parentElement) {
    if (node.id === 'page' || node.id === 'app') break;
    if (isPanel(node)) return true;
  }
  return false;
}
