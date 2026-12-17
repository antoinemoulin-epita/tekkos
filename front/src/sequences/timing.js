/**
 * Logique pure des séquences (sans GSAP, sans three, sans DOM) : variantes, horaires des étiquettes,
 * rattrapage de la règle des 800 ms, ordre d'allumage, texte du ratio des particules, contrôle des flashs.
 * Testée par Vitest (tests/front/sequences.test.js).
 */

/** Largeur sous laquelle la composition passe en variante mobile (THE_PLAN : vérification à 820 px). */
export const MOBILE_MAX_WIDTH = 819;
/** Règle des 800 ms (THE_PLAN §3.4) : délai maximal entre l'arrivée d'une information et sa mise en scène. */
export const INFO_BUDGET = 0.8;
/** Attente maximale de `retrieval` après la question (THE_PLAN §6 M5). */
export const RETRIEVAL_TIMEOUT_MS = 15_000;
/** Attente maximale de la réponse de upload.php (même délai que l'XHR de ui/upload.js). */
export const INGEST_TIMEOUT_MS = 180_000;
/** Décalage d'allumage entre deux étoiles du top (THE_PLAN §6 M5). */
export const IGNITE_STAGGER = 0.12;
/** WCAG 2.3.1 : pas plus de 3 flashs par seconde. */
export const MAX_FLASHES_PER_SECOND = 3;

/**
 * @typedef {{reduced: boolean, mobile: boolean, low: boolean, name: 'full' | 'mobile' | 'reduced'}} Variant
 */

/**
 * Variante d'une séquence. Le mouvement réduit l'emporte (pas de vol, fondus courts) ; la variante mobile
 * raccourcit la séquence quand la composition ne tient pas ; « low » (niveau basse) simplifie les objets.
 * @param {{reduced?: boolean, width?: number, quality?: string | null}} input
 * @returns {Variant}
 */
export function chooseVariant({ reduced = false, width = 1440, quality = 'haute' } = {}) {
  const mobile = Number.isFinite(width) && width <= MOBILE_MAX_WIDTH;
  const low = quality === 'basse';
  const name = reduced ? 'reduced' : mobile ? 'mobile' : 'full';
  return { reduced: Boolean(reduced), mobile, low, name };
}

/**
 * Facteur de vitesse pour qu'une étape attendue `remaining` secondes plus loin soit atteinte en `budget`
 * secondes au plus (règle des 800 ms). 1 si l'étape est déjà assez proche.
 * @param {number} remaining secondes de timeline avant l'étape
 * @param {number} [budget] secondes réelles accordées
 * @param {number} [max] facteur maximal
 * @returns {number}
 */
export function catchUpScale(remaining, budget = INFO_BUDGET, max = 12) {
  if (!(remaining > 0) || !(budget > 0)) return 1;
  if (remaining <= budget) return 1;
  return Math.min(max, remaining / budget);
}

/**
 * Ordre d'allumage du top : distance croissante (à égalité, rang n), avec l'instant de chaque étoile.
 * @template {{chunk_id: number, distance: number, n?: number}} T
 * @param {T[]} top
 * @param {number} [stagger]
 * @returns {Array<T & {at: number, order: number}>}
 */
export function igniteOrder(top, stagger = IGNITE_STAGGER) {
  return (Array.isArray(top) ? top : [])
    .filter((t) => t && Number.isFinite(t.chunk_id) && Number.isFinite(Number(t.distance)))
    .map((t, i) => ({ t, i }))
    .sort((a, b) => Number(a.t.distance) - Number(b.t.distance) || (a.t.n ?? a.i + 1) - (b.t.n ?? b.i + 1))
    .map(({ t }, order) => ({ ...t, order, at: order * stagger }));
}

/**
 * Top classé pour la galaxie : rang = n (numéro de la citation). Le serveur classe par distance ; si ce
 * n'était pas le cas, l'ordre d'allumage par distance resterait garanti en renumérotant les rangs.
 * @template {{chunk_id: number, distance: number, n?: number}} T
 * @param {T[]} top
 * @returns {{ranked: Array<T & {n: number}>, sortedByDistance: boolean}}
 */
export function rankTop(top) {
  const list = (Array.isArray(top) ? top : []).filter((t) => t && Number.isFinite(t.chunk_id));
  const byN = [...list]
    .map((t, i) => ({ ...t, n: Number.isInteger(t.n) ? /** @type {number} */ (t.n) : i + 1 }))
    .sort((a, b) => a.n - b.n);
  const sortedByDistance = byN.every((t, i) => i === 0 || Number(byN[i - 1].distance) <= Number(t.distance));
  return { ranked: byN, sortedByDistance };
}

/**
 * Texte du ratio des particules (niveau basse : 800 particules au plus pour N passages).
 * @param {number} ratio passages par particule (renvoyé par paper.dissolveTo / prepareDissolve)
 * @returns {string | null} null quand chaque particule est un passage
 */
export function particleNote(ratio) {
  if (!(ratio > 1.0001)) return null;
  const rounded = Math.round(ratio * 10) / 10;
  const value = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(rounded);
  const approx = Number.isInteger(rounded) && Math.abs(ratio - rounded) < 1e-6 ? '' : 'environ ';
  return `Chaque particule représente ${approx}${value} passages.`;
}

/**
 * Nombre affiché par le compteur pendant l'arrivée des particules : jamais plus que N, N à la fin.
 * @param {number} arrived fraction arrivée (0 à 1)
 * @param {number} total N = chunk_count
 */
export function counterValue(arrived, total) {
  const n = Math.max(0, Math.floor(total) || 0);
  if (!(arrived > 0)) return 0;
  if (arrived >= 1) return n;
  return Math.min(n, Math.floor(arrived * n));
}

/**
 * Texte du compteur décoratif de M4.
 * @param {number} value
 */
export function counterText(value) {
  const n = new Intl.NumberFormat('fr-FR').format(value);
  return `${n} passage${value > 1 ? 's' : ''} ajouté${value > 1 ? 's' : ''}`;
}

/**
 * Nombre maximal de flashs dans une fenêtre glissante d'une seconde.
 * @param {number[]} times instants des flashs (s)
 */
export function maxFlashesPerSecond(times) {
  const sorted = [...times].filter(Number.isFinite).sort((a, b) => a - b);
  let best = 0;
  let start = 0;
  for (let end = 0; end < sorted.length; end++) {
    while (sorted[end] - sorted[start] >= 1) start++;
    best = Math.max(best, end - start + 1);
  }
  return best;
}

// --- Horaires des séquences (secondes de timeline, une entrée par étiquette) ---

/**
 * M4 : dépôt. En direct, « envoi » et « traitement » suivent les événements de l'XHR (porte d'attente) ;
 * dans fx-lab, une progression simulée de 1,2 s et un traitement de 1 s les remplissent.
 * @param {Variant} variant
 */
export function m04Timings(variant) {
  const appear = variant.reduced ? 0.2 : 0.35;
  const upload = variant.reduced ? 0.6 : 1.2;
  const processing = variant.reduced ? 0.4 : 1;
  const dissolve = variant.reduced ? 0.2 : variant.mobile ? 1.6 : 2.4;
  const apparition = 0;
  const envoi = appear;
  const traitement = envoi + upload;
  const dissolution = traitement + processing;
  // Les particules commencent à arriver quand la première a fini son trajet (PaperSheet : 55 % du temps).
  const arrivee = dissolution + (variant.reduced ? 0 : dissolve * 0.55);
  const compteur = dissolution + dissolve;
  return {
    labels: { apparition, envoi, traitement, dissolution, arrivee, compteur },
    durations: { appear, upload, processing, dissolve, count: variant.reduced ? 0.2 : 0.6 },
    end: compteur + (variant.reduced ? 0.2 : 0.6),
    froissement: { crumple: variant.reduced ? 0 : 0.9, hold: 1.2, hide: 0.4 },
  };
}

/**
 * M5 : question. `k` = nombre d'étoiles du top trouvées dans la galaxie.
 * @param {Variant} variant
 * @param {number} k
 */
export function m05Timings(variant, k) {
  const n = Math.max(0, Math.floor(k));
  if (variant.reduced) {
    // Couleurs appliquées directement, fondus de 0,2 s, pas de vol ni de capsule en mouvement.
    const labels = {
      condense: 0,
      travel: 0.2,
      shock: 0.2,
      ignite: 0.4,
      threads: 0.6,
      capsule: 0.8,
      answer: 0.8,
    };
    return {
      labels,
      durations: {
        condense: 0.2,
        travel: 0,
        shock: 0.2,
        igniteEach: 0.2,
        stagger: 0,
        draw: 0.2,
        drawStagger: 0,
        retract: 0,
        capsuleShow: 0,
        capsuleMove: 0,
        absorb: 0,
        settle: 0.2,
        camera: 0,
      },
      end: labels.answer + 0.2,
      flashes: [labels.answer],
    };
  }
  const mobile = variant.mobile;
  const d = {
    condense: mobile ? 0.4 : 0.5,
    travel: mobile ? 0.5 : 0.8,
    shock: mobile ? 0.8 : 1,
    stagger: mobile ? 0.1 : IGNITE_STAGGER,
    draw: mobile ? 0.35 : 0.5,
    drawStagger: mobile ? 0.08 : IGNITE_STAGGER,
    retract: mobile ? 0.25 : 0.35,
    capsuleShow: 0.25,
    capsuleMove: mobile ? 0.5 : 0.7,
    absorb: 0.35,
    settle: mobile ? 0.5 : 0.8,
    camera: mobile ? 0 : 0.8,
  };
  const condense = 0;
  const travel = condense + d.condense;
  const shock = travel + d.travel;
  const ignite = shock + d.shock;
  // galaxy.ignite est un seul nombre : le rang r est allumé quand il atteint r. Avec ignite = t / stagger,
  // chaque étoile s'allume en `stagger` secondes, l'une après l'autre (décalage de 0,12 s).
  const igniteSpan = d.stagger * n;
  const threads = ignite + igniteSpan + 0.1;
  const drawSpan = n > 0 ? d.draw + d.drawStagger * (n - 1) : 0;
  const capsule = threads + drawSpan + (n > 0 ? 0.1 : 0);
  const absorbAt = capsule + d.retract * 0.5 + d.capsuleShow * 0.5 + d.capsuleMove;
  const answer = absorbAt + d.absorb;
  return {
    labels: { condense, travel, shock, ignite, threads, capsule, answer },
    durations: d,
    absorbAt,
    end: answer + Math.max(d.settle, d.camera),
    // Éclats francs : absorption de la capsule, impulsion du prisme (les étoiles du top sont des points
    // minuscules, sous le seuil de surface de WCAG 2.3.1 ; le front de l'onde est un balayage, pas un flash).
    flashes: [absorbAt, answer],
  };
}

/**
 * M6 : source. Vol vers l'étoile (1 s), dépliage (0,7 s), surlignage (tenu), retour à la fermeture.
 * @param {Variant} variant
 * @param {{hold?: number}} [options] hold : durée tenue avant le retour (fx-lab ; en direct, attente de la fermeture)
 */
export function m06Timings(variant, { hold = 1.5 } = {}) {
  const fly = variant.reduced ? 0.2 : variant.mobile ? 0.7 : 1;
  const unfold = variant.reduced ? 0.15 : 0.7;
  const back = variant.reduced ? 0.2 : variant.mobile ? 0.6 : 0.9;
  const vol = 0;
  const depliage = fly;
  const surlignage = depliage + unfold;
  const retour = surlignage + hold;
  return {
    labels: { vol, depliage, surlignage, retour },
    durations: { fly, unfold, back },
    end: retour + back,
  };
}

/**
 * M7 : introuvable. L'onde passe, les échos tombent hors de l'anneau, la sonde vire au froid et s'éteint.
 * @param {Variant} variant
 */
export function m07Timings(variant) {
  if (variant.reduced) {
    const labels = { onde: 0, echos: 0.2, froid: 0.2, extinction: 0.4 };
    return { labels, durations: { shock: 0.2, ring: 0.2, fall: 0, cold: 0.15, fade: 0.2 }, end: 0.6 };
  }
  const mobile = variant.mobile;
  const d = { shock: mobile ? 0.8 : 1.2, ring: 0.4, fall: mobile ? 0.8 : 1.1, cold: 0.6, fade: 0.8 };
  const onde = 0;
  const echos = onde + d.shock * 0.5;
  const froid = echos + d.fall;
  const extinction = froid + d.cold;
  return { labels: { onde, echos, froid, extinction }, durations: d, end: extinction + d.fade };
}
