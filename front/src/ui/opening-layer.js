/**
 * Couche de l'ouverture (M1) : construite en DOM, sans GSAP, pour s'afficher dès le premier script, avant
 * que le morceau de GSAP n'arrive. La séquence sequences/m01-ouverture.js l'anime ensuite.
 *
 * - La partie dessinée (grain, fil, prisme, rayons, logo TEKKOS) est décorative : aria-hidden.
 * - Le bouton « Passer » est un vrai bouton (caché au départ, montré après 1 s par ui/opening.js).
 * - Le contenu de la page reste dans le DOM, lisible par les lecteurs d'écran ; la couche est en position
 *   fixe : aucun décalage de mise en page.
 * - Aucun attribut style (CSP) : positions et traits par attributs SVG, apparence par classes (app.css).
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Couleurs de la palette (THE_PLAN §3.2), des rayons dans l'ordre du spectre. */
const RAY_COLORS = Object.freeze(['#9C7BFF', '#6FA8FF', '#3FE0CF', '#FFE08A', '#FFB547', '#FF4D5E']);
const ANSWER = '#FFF3DD';

/**
 * Lettres du logo, tracées dans une boîte de 70 × 100 (traits seulement, pour être « dessinées »).
 * Un chemin par trait, chacun avec pathLength = 1 : stroke-dashoffset de 1 à 0 le trace en entier (le
 * motif de tirets recommence à chaque sous-chemin : un chemin à plusieurs traits se tracerait par morceaux).
 */
const LETTERS = Object.freeze({
  T: ['M0 0H70', 'M35 0V100'],
  E: ['M70 0H0V100H70', 'M0 50H56'],
  K: ['M0 0V100', 'M70 0L0 62', 'M24 47L70 100'],
  O: ['M35 0C15 0 0 22 0 50C0 78 15 100 35 100C55 100 70 78 70 50C70 22 55 0 35 0Z'],
  S: [
    'M67 14C61 5 50 0 36 0C18 0 5 10 5 26C5 44 21 47 36 50C53 53 68 58 68 75C68 91 54 100 36 100C20 100 8 94 2 84',
  ],
});
const WORD = Object.freeze(['T', 'E', 'K', 'K', 'O', 'S']);

/**
 * Composition selon la largeur : paysage (prisme en haut, logo dessous) ou portrait (mobile, sous 820 px).
 * @param {boolean} mobile
 */
export function openingGeometry(mobile) {
  if (mobile) {
    return {
      width: 600,
      height: 1000,
      prism: { cx: 300, cy: 330, size: 120 },
      threadStart: { x: -30, y: 120 },
      logo: { x: 75, y: 520, scale: 60 / 70, advance: 78 },
    };
  }
  return {
    width: 1200,
    height: 700,
    prism: { cx: 600, cy: 215, size: 120 },
    threadStart: { x: -40, y: 60 },
    logo: { x: 325, y: 410, scale: 1, advance: 96 },
  };
}

/**
 * Points du prisme (triangle pointe en haut), point d'entrée du fil (face gauche) et de sortie des rayons (base).
 * @param {{cx: number, cy: number, size: number}} prism
 */
export function prismPoints({ cx, cy, size }) {
  const h = size * 0.87;
  const apex = { x: cx, y: cy - h / 2 };
  const left = { x: cx - size / 2, y: cy + h / 2 };
  const right = { x: cx + size / 2, y: cy + h / 2 };
  const entry = { x: apex.x + (left.x - apex.x) * 0.45, y: apex.y + (left.y - apex.y) * 0.45 };
  const exit = { x: cx + size * 0.06, y: cy + h / 2 };
  return { apex, left, right, entry, exit };
}

/**
 * @param {Document} doc
 * @param {string} name
 * @param {Record<string, string | number>} [attrs]
 */
function svg(doc, name, attrs = {}) {
  const el = doc.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

/**
 * Crée la couche (non insérée dans la page).
 * @param {Document} doc
 * @param {{mobile?: boolean, lab?: boolean}} [options] lab : sans bouton (captures de fx-lab)
 */
export function createOpeningLayer(doc, { mobile = false, lab = false } = {}) {
  const g = openingGeometry(mobile);
  const p = prismPoints(g.prism);

  const root = doc.createElement('div');
  root.className = 'opening';
  root.dataset.opening = '';

  const art = doc.createElement('div');
  art.className = 'opening-art';
  art.setAttribute('aria-hidden', 'true');

  const grain = doc.createElement('div');
  grain.className = 'opening-grain';

  const canvas = svg(doc, 'svg', {
    viewBox: `0 0 ${g.width} ${g.height}`,
    preserveAspectRatio: 'xMidYMid meet',
    class: 'opening-svg',
    focusable: 'false',
  });

  // Fil de lumière : halo large et pâle, cœur fin, pointe lumineuse.
  const thread = svg(doc, 'g', { 'stroke-linecap': 'round' });
  const line = { x1: g.threadStart.x, y1: g.threadStart.y, x2: p.entry.x, y2: p.entry.y };
  const halo = svg(doc, 'line', {
    ...line,
    stroke: ANSWER,
    'stroke-opacity': 0.22,
    'stroke-width': 9,
    pathLength: 1,
    'stroke-dasharray': '1 1',
    'stroke-dashoffset': 1,
  });
  const core = svg(doc, 'line', {
    ...line,
    stroke: ANSWER,
    'stroke-width': 2.2,
    pathLength: 1,
    'stroke-dasharray': '1 1',
    'stroke-dashoffset': 1,
  });
  const tip = svg(doc, 'circle', { cx: line.x1, cy: line.y1, r: 4.5, fill: ANSWER, opacity: 0 });
  thread.append(halo, core, tip);

  // Dégradés : halo de l'impact (derrière le prisme) et verre du prisme (plus clair en haut).
  const defs = svg(doc, 'defs');
  const glowGradient = svg(doc, 'radialGradient', { id: 'opening-glow' });
  glowGradient.append(
    svg(doc, 'stop', { offset: '0', 'stop-color': ANSWER, 'stop-opacity': 0.55 }),
    svg(doc, 'stop', { offset: '0.35', 'stop-color': '#FFE08A', 'stop-opacity': 0.18 }),
    svg(doc, 'stop', { offset: '1', 'stop-color': ANSWER, 'stop-opacity': 0 }),
  );
  const glassGradient = svg(doc, 'linearGradient', { id: 'opening-glass', x1: 0, y1: 0, x2: 0, y2: 1 });
  glassGradient.append(
    svg(doc, 'stop', { offset: '0', 'stop-color': ANSWER, 'stop-opacity': 0.22 }),
    svg(doc, 'stop', { offset: '1', 'stop-color': '#6FA8FF', 'stop-opacity': 0.04 }),
  );
  defs.append(glowGradient, glassGradient);
  const glow = svg(doc, 'circle', {
    cx: g.prism.cx,
    cy: g.prism.cy + g.prism.size * 0.1,
    r: g.prism.size * 1.6,
    fill: 'url(#opening-glow)',
    opacity: 0,
  });

  // Prisme : verre (éclat de l'impact) et contour.
  const triangle = `${p.apex.x},${p.apex.y} ${p.right.x},${p.right.y} ${p.left.x},${p.left.y}`;
  const prism = svg(doc, 'g', { opacity: 0 });
  const prismFill = svg(doc, 'polygon', {
    points: triangle,
    fill: 'url(#opening-glass)',
    'fill-opacity': 0.5,
  });
  const prismEdge = svg(doc, 'polygon', {
    points: triangle,
    fill: 'none',
    stroke: ANSWER,
    'stroke-width': 2,
    'stroke-linejoin': 'round',
    'stroke-opacity': 0.85,
  });
  prism.append(prismFill, prismEdge);

  // Rayons colorés : de la base du prisme au haut de chaque lettre.
  const rays = svg(doc, 'g', { 'stroke-linecap': 'round', 'stroke-width': 2.4 });
  /** @type {SVGLineElement[]} */
  const rayLines = [];
  WORD.forEach((_, i) => {
    const target = { x: g.logo.x + i * g.logo.advance + 35 * g.logo.scale, y: g.logo.y - 6 };
    const ray = svg(doc, 'line', {
      x1: p.exit.x,
      y1: p.exit.y,
      x2: target.x,
      y2: target.y,
      stroke: RAY_COLORS[i % RAY_COLORS.length],
      pathLength: 1,
      'stroke-dasharray': '1 1',
      'stroke-dashoffset': 1,
    });
    rayLines.push(/** @type {SVGLineElement} */ (ray));
    rays.append(ray);
  });

  // Logo TEKKOS : six lettres tracées.
  const logo = svg(doc, 'g', {
    fill: 'none',
    stroke: ANSWER,
    'stroke-width': 6 / g.logo.scale,
    'stroke-linecap': 'butt',
    'stroke-linejoin': 'miter',
  });
  /** Traits de chaque lettre (tracés ensemble). @type {SVGPathElement[][]} */
  const letters = [];
  WORD.forEach((letter, i) => {
    const group = svg(doc, 'g', {
      transform: `translate(${g.logo.x + i * g.logo.advance} ${g.logo.y}) scale(${g.logo.scale})`,
    });
    const strokes = LETTERS[/** @type {keyof typeof LETTERS} */ (letter)].map((d) => {
      const path = svg(doc, 'path', { d, pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });
      group.append(path);
      return /** @type {SVGPathElement} */ (path);
    });
    letters.push(strokes);
    logo.append(group);
  });

  canvas.append(defs, glow, thread, prism, rays, logo);
  art.append(grain, canvas);
  root.append(art);

  /** @type {HTMLButtonElement | null} */
  let skip = null;
  if (!lab) {
    skip = doc.createElement('button');
    skip.type = 'button';
    skip.className = 'btn opening-skip';
    skip.dataset.variant = 'secondary';
    skip.dataset.openingSkip = '';
    skip.hidden = true;
    skip.append(doc.createTextNode('Passer'));
    const hint = doc.createElement('span');
    hint.className = 'sr-only';
    hint.textContent = ' l’introduction';
    skip.append(hint);
    root.append(skip);
  }

  return {
    root,
    skip,
    geometry: g,
    points: p,
    parts: {
      art,
      grain,
      svg: canvas,
      thread,
      halo,
      core,
      tip,
      prism,
      prismFill,
      glow,
      rays: rayLines,
      raysGroup: rays,
      logo,
      letters,
    },
  };
}

/** @typedef {ReturnType<typeof createOpeningLayer>} OpeningLayer */
