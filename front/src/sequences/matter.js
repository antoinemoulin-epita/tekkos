/**
 * Matière des séquences : ressorts dans une timeline GSAP, horloge des images en particules, placement d'une
 * page à l'écran et cibles calculées (poussière d'une page refusée, étoiles d'un document).
 *
 * Deux façons d'animer « en matière » :
 * - springEase() : courbe d'un ressort amorti (solution exacte de m·x'' = -k·(x - 1) - c·x'), donnée à
 *   GSAP comme une courbe d'accélération : élan, léger dépassement, repos. Le saut à une étiquette (seek) est
 *   exact : la valeur ne dépend que du temps de la timeline ;
 * - les images en particules (ParticleImage) ont leur propre ressort (formImage, formTargets) avancé par le
 *   monde. createMatterClock() les rend déterministes dans fx-lab : la timeline devient leur horloge (objets
 *   en pause, avancés par pas fixes jusqu'à l'instant de la timeline), et les étapes (formTargets…) partent
 *   à leur instant exact, même après un saut. En vrai, les étapes sont de simples rappels de la timeline et
 *   le monde avance les objets avec le temps réel.
 *
 * Aucune lecture du DOM ici (placePage reçoit un rectangle déjà mesuré).
 */
import { Object3D, Vector3 } from 'three';
import { screenToWorld, visibleHeight } from '../world/screen.js';
import { mulberry32 } from '../world/rng.js';

/**
 * @typedef {{stiffness?: number, damping?: number, mass?: number, velocity?: number}} SpringShape
 */

/**
 * Position d'un ressort lâché de 0 vers 1 (vitesse de départ `velocity`, en unités par seconde).
 * @param {SpringShape} shape
 * @returns {(t: number) => number}
 */
export function springPosition({ stiffness = 140, damping = 15, mass = 1, velocity = 0 } = {}) {
  const w0 = Math.sqrt(Math.max(1e-6, stiffness) / Math.max(1e-6, mass));
  const zeta = Math.max(0, damping) / (2 * Math.sqrt(Math.max(1e-6, stiffness) * Math.max(1e-6, mass)));
  const v0 = Number.isFinite(velocity) ? velocity : 0;
  if (zeta < 0.999) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const b = (zeta * w0 - v0) / wd;
    return (t) => 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + b * Math.sin(wd * t));
  }
  if (zeta <= 1.001) return (t) => 1 - Math.exp(-w0 * t) * (1 + (w0 - v0) * t);
  const s = Math.sqrt(zeta * zeta - 1);
  const r1 = -w0 * (zeta - s);
  const r2 = -w0 * (zeta + s);
  const c1 = (-v0 - r2) / (r1 - r2);
  const c2 = 1 - c1;
  return (t) => 1 - (c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t));
}

/**
 * Durée de repos d'un ressort : dernier instant où il s'écarte de la cible de plus de `precision`.
 * @param {SpringShape} shape
 * @param {{precision?: number, max?: number}} [options]
 */
export function springDuration(shape, { precision = 0.002, max = 6 } = {}) {
  const x = springPosition(shape);
  const step = 1 / 240;
  let last = 0;
  for (let t = step; t <= max; t += step) if (Math.abs(1 - x(t)) > precision) last = t;
  return Math.min(max, last + step);
}

/**
 * Courbe d'accélération GSAP d'un ressort (dépasse 1 pendant l'élan, vaut exactement 1 à la fin) et la
 * durée naturelle du ressort. Une durée imposée plus courte coupe la fin du repos (sans saut visible : le
 * dernier écart est sous `precision`).
 * @param {SpringShape} shape
 * @returns {{ease: (p: number) => number, duration: number}}
 */
export function springEase(shape) {
  const x = springPosition(shape);
  const duration = springDuration(shape);
  return {
    duration,
    ease: (p) => (p >= 1 ? 1 : p <= 0 ? 0 : x(p * duration)),
  };
}

/** Ressorts nommés des séquences (masse 1). */
export const SPRINGS = Object.freeze({
  /** Trajet vivant (sonde, capsule) : élan, dépassement d'environ 6 %. */
  travel: Object.freeze({ stiffness: 60, damping: 10.5 }),
  /** Apparition (fils, étiquettes) : vif, dépassement d'environ 10 %. */
  pop: Object.freeze({ stiffness: 220, damping: 18 }),
  /** Page qui se forme près du lecteur : rapide, avec élan. */
  form: Object.freeze({ stiffness: 90, damping: 12.5 }),
  /** Page qui rejoint l'orbe : long trajet, ample. */
  flow: Object.freeze({ stiffness: 34, damping: 8.2 }),
  /** Poussière qui tombe : lourde, sans rebond. */
  fall: Object.freeze({ stiffness: 22, damping: 9.5 }),
});

/**
 * @typedef {object} MatterClock
 * @property {boolean} deterministic vrai dans fx-lab (timeline = horloge des objets)
 * @property {(time: number, fn: () => void) => void} at étape à un instant de la timeline
 * @property {(end: number) => void} finalize pose l'horloge (fx-lab) jusqu'à `end` ; à appeler une fois,
 *   après toutes les étapes
 */

/**
 * Horloge des images en particules d'une séquence.
 * @param {gsap.core.Timeline} tl
 * @param {Array<{advance: (s: number) => void, paused: boolean}>} objects
 * @param {{deterministic: boolean}} options
 * @returns {MatterClock}
 */
export function createMatterClock(tl, objects, { deterministic }) {
  /** @type {Array<{at: number, fn: () => void}>} */
  const steps = [];
  let clock = 0;
  let next = 0;
  if (deterministic) for (const object of objects) object.paused = true;

  /** @param {number} to */
  const advance = (to) => {
    const dt = to - clock;
    if (dt <= 1e-9) return;
    for (const object of objects) object.advance(dt);
    clock = to;
  };
  /** @param {number} t */
  const run = (t) => {
    while (next < steps.length && steps[next].at <= t + 1e-9) {
      advance(steps[next].at);
      steps[next].fn();
      next++;
    }
    advance(t);
  };

  return {
    deterministic,
    at(time, fn) {
      if (!deterministic) {
        tl.call(fn, undefined, time);
        return;
      }
      // Ordre des instants, puis ordre d'ajout (deux étapes au même instant gardent leur ordre).
      let i = steps.length;
      while (i > 0 && steps[i - 1].at > time) i--;
      steps.splice(i, 0, { at: time, fn });
    },
    finalize(end) {
      if (!deterministic) return;
      const proxy = { t: 0 };
      const total = Math.max(end, steps.at(-1)?.at ?? 0, 0.001);
      tl.fromTo(
        proxy,
        { t: 0 },
        { t: total, duration: total, ease: 'none', immediateRender: false, onUpdate: () => run(proxy.t) },
        0,
      );
    },
  };
}

/**
 * @typedef {object} Placement
 * @property {Vector3} center centre de la page (monde)
 * @property {number} width largeur de la page (monde)
 * @property {import('three').Quaternion} quaternion orientation (face à la caméra au moment du placement)
 * @property {Object3D} space repère de la page (largeur 1, comme les positions de la grille) : cibles
 *   calculées dans le plan de l'image (poussière)
 */

/**
 * Pose une image dans un rectangle de l'écran (proportions gardées, centrée), à `depth` devant la caméra,
 * et renvoie son repère : même calcul que ParticleImage.placeOnScreen, mais connu de la séquence.
 * @param {{camera: import('three').PerspectiveCamera, viewport: import('../world/screen.js').Viewport}} world
 * @param {{aspect: number, placeInWorld: (c: Vector3, w: number, o?: {quaternion?: import('three').Quaternion}) => void}} image
 * @param {{left: number, top: number, width: number, height: number}} rect pixels CSS
 * @param {number} depth
 * @returns {Placement}
 */
export function placePage(world, image, rect, depth) {
  const { camera, viewport } = world;
  const fit = Math.min(rect.width, rect.height / Math.max(1e-3, image.aspect));
  const center = screenToWorld(
    camera,
    viewport,
    rect.left + rect.width / 2,
    rect.top + rect.height / 2,
    depth,
    new Vector3(),
  );
  const width = (fit * visibleHeight(camera, depth)) / Math.max(1, viewport.height);
  const quaternion = camera.quaternion.clone();
  image.placeInWorld(center, width, { quaternion });
  const space = new Object3D();
  space.position.copy(center);
  space.quaternion.copy(quaternion);
  space.scale.setScalar(Math.max(1e-4, width));
  space.updateMatrixWorld(true);
  return { center, width, quaternion, space };
}

/**
 * Poussière d'une page refusée (M4) : chaque particule tombe sous sa case, un peu dispersée, dans le plan
 * de l'image (repère de placePage : largeur 1). Grille pleine attendue (page : une particule par case).
 * @param {{count: number, columns: number, rows: number, aspect: number}} grid
 * @param {{seed?: number, fall?: number}} [options] fall : chute moyenne, en hauteurs de page
 * @returns {Float32Array}
 */
export function dustTargets({ count, columns, rows, aspect }, { seed = 5, fall = 0.75 } = {}) {
  const out = new Float32Array(count * 3);
  const random = mulberry32(seed ^ count);
  const full = columns * rows === count && columns > 0;
  for (let i = 0; i < count; i++) {
    const row = full ? Math.floor(i / columns) : random() * rows;
    const col = full ? i - row * columns : random() * columns;
    const x = (col + 0.5) / Math.max(1, columns) - 0.5;
    const y = aspect * (0.5 - (row + 0.5) / Math.max(1, rows));
    const r = random();
    // Le bas de la page tombe moins loin que le haut : la page s'affaisse sur elle-même.
    out[i * 3] = x * (1 + 0.35 * r) + (random() - 0.5) * 0.18;
    out[i * 3 + 1] = y - aspect * fall * (0.55 + 0.45 * r) - aspect * 0.35 * (1 - (row + 0.5) / rows);
    out[i * 3 + 2] = (random() - 0.5) * 0.35;
  }
  return out;
}

/**
 * Positions (repère de la galaxie) des étoiles d'un document, dans l'ordre du texte ; à défaut, le milieu
 * de son segment répété (une seule source de lumière). null si le document est inconnu.
 * @param {{getStarLocalPosition: (id: number, v?: Vector3) => Vector3 | null, documents: any[]}} galaxy
 * @param {number} documentId
 * @param {number[]} chunkIds passages du document (ordre du texte), s'ils sont connus
 * @returns {Float32Array | null}
 */
export function documentTargets(galaxy, documentId, chunkIds = []) {
  const v = new Vector3();
  const points = [];
  for (const id of chunkIds) {
    if (galaxy.getStarLocalPosition(id, v)) points.push(v.x, v.y, v.z);
  }
  if (points.length > 0) return new Float32Array(points);
  const doc = galaxy.documents?.find?.((d) => d.id === documentId);
  if (!doc?.center) return null;
  return new Float32Array(doc.center);
}
