/**
 * Ressort amorti (masse, raideur, amortissement) intégré sur une grille de temps fixe : le même mouvement à
 * 30, 60 ou 144 images par seconde, avec élan et léger dépassement. Sert au morph des particules (ParticleImage) et,
 * par World.createSpring(), à toute valeur qu'une séquence veut animer « en matière » plutôt qu'en courbe.
 *
 * Équation : m·x'' = -k·(x - cible) - c·x'. Intégration d'Euler semi-implicite (vitesse puis position),
 * stable pour des pas petits devant la période, par sous-pas fixes de SUBSTEP (1/240 s) : le temps reçu par
 * step(dt) s'accumule, seuls des sous-pas entiers font avancer l'état de référence, et la valeur affichée
 * est l'aperçu du sous-pas en cours (même formule, pas partiel). Aux instants de la grille, la trajectoire
 * est donc exactement la même quelle que soit la cadence ; entre deux, l'écart est de l'ordre d'un sous-pas.
 *
 * Réglages usuels (masse 1) : raideur 120 à 260, amortissement 14 à 26. Rapport d'amortissement
 * ζ = c / (2·√(k·m)) : 1 sans dépassement, 0,5 à 0,7 pour un léger dépassement (environ 5 à 15 %).
 *
 * Pas de GSAP ni de requestAnimationFrame : le ressort avance quand son propriétaire appelle step(dt)
 * (boucle unique du monde). Aucune allocation dans step().
 */

/** Sous-pas fixe (s) : précision et stabilité jusqu'à une raideur de quelques milliers. */
export const SUBSTEP = 1 / 240;
/** Ancien nom (compatibilité). */
export const MAX_SUBSTEP = SUBSTEP;
/** Au-delà de cet écart (s), step() pose le ressort au repos sur sa cible (image figée, longue pause). */
export const JUMP_DT = 1;

/** Réglages nommés (masse 1). */
export const SPRING_PRESETS = Object.freeze({
  /** Matière : élan, dépassement d'environ 8 %, repos en 1,2 s environ. */
  matter: Object.freeze({ stiffness: 140, damping: 15, mass: 1 }),
  /** Plus vif : dépassement d'environ 12 %, repos en 0,9 s environ. */
  snappy: Object.freeze({ stiffness: 260, damping: 19, mass: 1 }),
  /** Long trajet (une page qui rejoint l'orbe) : élan ample, dépassement d'environ 4 %, repos en 1,8 s. */
  flow: Object.freeze({ stiffness: 34, damping: 8.2, mass: 1 }),
  /** Lent et lourd, sans presque de dépassement. */
  heavy: Object.freeze({ stiffness: 70, damping: 15, mass: 1 }),
});

/**
 * @typedef {object} SpringOptions
 * @property {number} [stiffness] raideur k (défaut 140)
 * @property {number} [damping] amortissement c (défaut 15)
 * @property {number} [mass] masse m (défaut 1)
 * @property {number} [value] valeur de départ (défaut 0)
 * @property {number} [target] cible de départ (défaut : value)
 * @property {number} [velocity] vitesse de départ (défaut 0)
 * @property {number} [restDelta] écart à la cible sous lequel le ressort peut se poser (défaut 0,0005)
 * @property {number} [restSpeed] vitesse sous laquelle il peut se poser (défaut 0,005 par seconde)
 */

/**
 * @typedef {object} Spring
 * @property {number} value valeur courante
 * @property {number} velocity vitesse courante (unités par seconde)
 * @property {number} target cible courante
 * @property {boolean} settled vrai au repos sur la cible
 * @property {number} stiffness
 * @property {number} damping
 * @property {number} mass
 * @property {(target: number, options?: {velocity?: number}) => Spring} set vise une nouvelle cible, en
 *   gardant l'élan (ou en imposant une vitesse)
 * @property {(value: number) => Spring} jump pose la valeur et la cible, sans mouvement
 * @property {(dt: number) => number} step avance de dt secondes ; renvoie la valeur
 * @property {() => Promise<boolean>} settle promesse résolue au repos : true si la cible visée à l'appel est
 *   atteinte, false si la cible a changé entre-temps (interruption) ou si le ressort est libéré
 * @property {(options: {stiffness?: number, damping?: number, mass?: number}) => Spring} configure change
 *   les réglages (le mouvement en cours continue avec les nouveaux)
 * @property {() => void} cancel résout les promesses en attente par false (libération du propriétaire)
 */

/**
 * Crée un ressort.
 * @param {SpringOptions} [options]
 * @returns {Spring}
 */
export function createSpring({
  stiffness = SPRING_PRESETS.matter.stiffness,
  damping = SPRING_PRESETS.matter.damping,
  mass = SPRING_PRESETS.matter.mass,
  value = 0,
  target = value,
  velocity = 0,
  restDelta = 0.0005,
  restSpeed = 0.005,
} = {}) {
  /** @type {Array<{target: number, resolve: (reached: boolean) => void}>} */
  let waiting = [];
  // État de référence, sur la grille des sous-pas, et temps accumulé depuis le dernier sous-pas entier.
  let gridX = finite(value, 0);
  let gridV = finite(velocity, 0);
  let carry = 0;

  const flush = () => {
    if (waiting.length === 0) return;
    const pending = waiting;
    waiting = [];
    for (const w of pending) w.resolve(w.target === spring.target);
  };

  /** @type {Spring} */
  const spring = {
    value: finite(value, 0),
    velocity: finite(velocity, 0),
    target: finite(target, finite(value, 0)),
    settled: false,
    stiffness: positive(stiffness, SPRING_PRESETS.matter.stiffness),
    damping: Math.max(0, finite(damping, SPRING_PRESETS.matter.damping)),
    mass: positive(mass, 1),

    set(next, { velocity: v } = {}) {
      const goal = finite(next, spring.target);
      // Cible changée : les attentes de l'ancienne cible sont interrompues (résolues par false).
      if (goal !== spring.target && waiting.length) {
        const pending = waiting;
        waiting = [];
        for (const w of pending) w.resolve(false);
      }
      spring.target = goal;
      if (Number.isFinite(v)) {
        spring.velocity = /** @type {number} */ (v);
        gridV = spring.velocity;
      }
      spring.settled = isAtRest(spring, restDelta, restSpeed);
      if (spring.settled) rest();
      return spring;
    },

    jump(next) {
      const v = finite(next, spring.value);
      if (v !== spring.target && waiting.length) {
        const pending = waiting;
        waiting = [];
        for (const w of pending) w.resolve(false);
      }
      spring.target = v;
      rest();
      return spring;
    },

    step(dt) {
      if (spring.settled || !(dt > 0)) return spring.value;
      if (dt >= JUMP_DT) {
        // Image figée (World.freezeAt passe un grand dt) : la transition atteint sa valeur d'arrivée.
        rest();
        return spring.value;
      }
      const k = spring.stiffness / spring.mass;
      const c = spring.damping / spring.mass;
      const goal = spring.target;
      let x = gridX;
      let v = gridV;
      let left = carry + dt;
      // Sous-pas entiers (tolérance d'arrondi : 1/30 s vaut bien 8 sous-pas).
      while (left >= SUBSTEP - 1e-12) {
        v += (-k * (x - goal) - c * v) * SUBSTEP;
        x += v * SUBSTEP;
        left -= SUBSTEP;
      }
      gridX = x;
      gridV = v;
      carry = Math.max(0, left);
      if (Math.abs(goal - x) <= restDelta && Math.abs(v) <= restSpeed) {
        rest();
        return spring.value;
      }
      // Aperçu du sous-pas en cours : continu, et égal au sous-pas suivant quand il est complet.
      const pv = v + (-k * (x - goal) - c * v) * carry;
      spring.value = x + pv * carry;
      spring.velocity = pv;
      return spring.value;
    },

    settle() {
      if (spring.settled) return Promise.resolve(true);
      return new Promise((resolve) => waiting.push({ target: spring.target, resolve }));
    },

    configure({ stiffness: k, damping: c, mass: m } = {}) {
      if (Number.isFinite(k) && /** @type {number} */ (k) > 0) spring.stiffness = /** @type {number} */ (k);
      if (Number.isFinite(c) && /** @type {number} */ (c) >= 0) spring.damping = /** @type {number} */ (c);
      if (Number.isFinite(m) && /** @type {number} */ (m) > 0) spring.mass = /** @type {number} */ (m);
      return spring;
    },

    cancel() {
      const pending = waiting;
      waiting = [];
      for (const w of pending) w.resolve(false);
    },
  };
  /** Repos sur la cible : état de référence et valeur affichée confondus, attentes résolues. */
  function rest() {
    spring.value = spring.target;
    spring.velocity = 0;
    spring.settled = true;
    gridX = spring.target;
    gridV = 0;
    carry = 0;
    flush();
  }

  spring.settled = isAtRest(spring, restDelta, restSpeed);
  if (spring.settled) rest();
  return spring;
}

/**
 * Rapport d'amortissement ζ (1 : critique, sans dépassement ; < 1 : dépassement).
 * @param {{stiffness: number, damping: number, mass?: number}} options
 */
export function dampingRatio({ stiffness, damping, mass = 1 }) {
  return damping / (2 * Math.sqrt(stiffness * mass));
}

/**
 * @param {Spring} s
 * @param {number} restDelta
 * @param {number} restSpeed
 */
function isAtRest(s, restDelta, restSpeed) {
  return Math.abs(s.target - s.value) <= restDelta && Math.abs(s.velocity) <= restSpeed;
}

/** @param {unknown} v @param {number} fallback */
function finite(v, fallback) {
  return Number.isFinite(v) ? /** @type {number} */ (v) : fallback;
}

/** @param {unknown} v @param {number} fallback */
function positive(v, fallback) {
  return Number.isFinite(v) && /** @type {number} */ (v) > 0 ? /** @type {number} */ (v) : fallback;
}
