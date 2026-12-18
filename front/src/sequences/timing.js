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
 * M4 : dépôt. La page du fichier se forme en particules (ressort), se remplit de lumière au rythme réel de
 * l'envoi, respire pendant le traitement, puis coule en vague vers l'orbe et se pose sur ses étoiles.
 * En direct, « envoi » et « traitement » suivent les événements de l'XHR ; dans fx-lab, une progression
 * simulée de 1,2 s et un traitement de 1,2 s les remplissent.
 * Instants après la réponse (ressort « flow » de matter.js : premières arrivées vers 0,55 s, dernières vers
 * 1,35 s avec la vague) : ondulation de l'orbe au premier impact, compteur et segment allumé quand la
 * page est posée, segment apaisé à la fin.
 * @param {Variant} variant
 */
export function m04Timings(variant) {
  const reduced = variant.reduced;
  const form = reduced ? 0.2 : 0.9;
  const upload = reduced ? 0.6 : 1.2;
  const processing = reduced ? 0.4 : 1.2;
  const apparition = 0;
  const envoi = reduced ? 0.2 : 0.55;
  const traitement = envoi + upload;
  const dissolution = traitement + processing;
  const arrivee = dissolution + (reduced ? 0.2 : 0.55);
  const compteur = dissolution + (reduced ? 0.2 : 1.4);
  return {
    labels: { apparition, envoi, traitement, dissolution, arrivee, compteur },
    durations: {
      form,
      upload,
      processing,
      /** Période de la respiration et du balayage pendant le traitement. */
      breath: 1.6,
      /** Apparition des étoiles, de la première à la dernière arrivée. */
      birth: reduced ? 0 : 0.85,
      /** Ondulation : du point d'impact à l'autre bout de l'orbe. */
      ripple: reduced ? 0 : 1.7,
      /** Segment du document allumé, puis apaisé. */
      glow: reduced ? 0.2 : 1.1,
      count: reduced ? 0.2 : 0.6,
    },
    end: dissolution + (reduced ? 0.6 : 3.2),
    froissement: {
      crumple: reduced ? 0 : 0.5,
      hold: reduced ? 1.2 : 0.45,
      fall: reduced ? 0.2 : 1.7,
    },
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
    condense: mobile ? 0.5 : 0.6,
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
 * M6 : source. La page qui contient le passage naît de l'étoile du passage : ses particules en sortent et
 * se posent en page (ressort « form » de matter.js : la plupart posées vers 0,45 s, repos vers 1,1 s), la
 * page nette apparaît et le passage s'allume ; à la fermeture, la page se redissout dans son étoile.
 * @param {Variant} variant
 * @param {{hold?: number}} [options] hold : temps de lecture simulé (fx-lab) avant « retour »
 */
export function m06Timings(variant, { hold = 1.5 } = {}) {
  const reduced = variant.reduced;
  const vol = 0;
  /** Départ des particules (après l'éclat de l'étoile). */
  const launch = reduced ? 0 : 0.15;
  const depliage = reduced ? 0.05 : launch + 0.45;
  const surlignage = reduced ? 0.2 : launch + 1.15;
  const retour = surlignage + hold;
  const back = reduced ? 0.2 : 1.35;
  return {
    labels: { vol, depliage, surlignage, retour },
    durations: { launch, flare: reduced ? 0 : 0.3, highlight: reduced ? 0.15 : 0.45, back },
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

// --- Palier 3 : ouverture (M1), récit de l'accueil (M2), plongée après connexion (M3) ---

/** M1 : durée maximale de l'ouverture, attente du chargement comprise (THE_PLAN §6 M1). */
export const OPENING_MAX = 4.5;
/** M1 : le bouton « Passer » apparaît après 1 s. */
export const OPENING_SKIP_DELAY = 1;
/** M1 : clé de sessionStorage (une ouverture par session). */
export const OPENING_KEY = 'tekkos.opening';

/**
 * M1 : faut-il jouer l'ouverture ? Une fois par session, jamais dans fx-lab (qui la joue lui-même), jamais
 * sous un navigateur piloté (Playwright : les tests de l'interface ne doivent pas attendre 4,5 s), sauf si
 * elle est demandée par ?opening=1 (tests de l'ouverture, démonstration).
 * @param {{seen?: boolean, page?: string | null, webdriver?: boolean, forced?: boolean}} input
 */
export function shouldPlayOpening({ seen = false, page = null, webdriver = false, forced = false } = {}) {
  if (page === 'fx-lab') return false;
  if (forced) return true;
  return !seen && !webdriver;
}

/**
 * M1 : horaires. Le fil pousse de « fil » à « impact » ; à « impact », si le monde n'est pas chargé, la
 * timeline attend au plus `maxWait` secondes (fin + attente ≤ 4,5 s). Mouvement réduit et niveau repli :
 * logo fixe, puis fondu de 300 ms.
 * @param {{reduced: boolean, mobile?: boolean}} variant
 */
export function m01Timings(variant) {
  if (variant.reduced) {
    const labels = { noir: 0, fil: 0, impact: 0, logo: 0, interface: 0.6 };
    return { labels, durations: { fade: 0.3 }, end: 0.9, maxWait: 0 };
  }
  const labels = { noir: 0, fil: 0.5, impact: 1.9, logo: 2.35, interface: 3.3 };
  const durations = {
    grain: 0.5,
    thread: 1.4,
    flash: 0.35,
    ray: 0.4,
    rayStagger: 0.06,
    letter: 0.6,
    letterStagger: 0.08,
    fade: 0.55,
  };
  const end = labels.interface + durations.fade;
  return { labels, durations, end, maxWait: Math.max(0, Math.round((OPENING_MAX - end - 0.05) * 100) / 100) };
}

/**
 * M1 : longueur visible du fil (0 à 1). Elle suit la vraie progression du chargement, sans dépasser
 * l'enveloppe de la timeline (le fil « entre » dans le cadre) ; une amorce de 8 % reste visible au départ.
 * @param {number} envelope 0 à 1, avancée de la timeline entre « fil » et « impact »
 * @param {number} progress 0 à 1, progression réelle du chargement du monde
 */
export function threadLength(envelope, progress) {
  const e = clamp01(envelope);
  const p = clamp01(progress);
  return Math.min(e, 0.08 + 0.92 * p);
}

/**
 * M1 dans fx-lab : progression simulée, fonction du temps de la timeline (captures reproductibles).
 * Atteint 1 à 1,7 s, avant l'impact.
 * @param {number} time
 */
export function labLoadProgress(time) {
  return clamp01((time - 0.3) / 1.4);
}

/** M2 : chapitres de la page d'accueil, dans l'ordre (valeurs de data-chapter-name). */
export const STORY_CHAPTERS = Object.freeze(['documents', 'passages', 'etoiles', 'sonde', 'reponse']);
/** M2 : durée de timeline d'un chapitre (le défilement la parcourt ; dans fx-lab, t la parcourt). */
export const STORY_SEGMENT = 2;

/** M2 : étiquettes (une par chapitre) et fin. */
export function m02Timings() {
  /** @type {Record<string, number>} */
  const labels = {};
  STORY_CHAPTERS.forEach((name, i) => {
    labels[name] = i * STORY_SEGMENT;
  });
  return { labels, segment: STORY_SEGMENT, end: STORY_CHAPTERS.length * STORY_SEGMENT };
}

/**
 * M2 : longueur de l'épingle d'un chapitre, en % de la hauteur de la fenêtre (plus courte sur mobile).
 * @param {{mobile: boolean}} variant
 */
export function storyPinLength({ mobile }) {
  return mobile ? 35 : 70;
}

/**
 * M2 : instant de la timeline pour un défilement donné. `progresses[i]` est la progression (0 à 1) de
 * l'épingle du chapitre i ; le dernier chapitre entamé donne l'instant.
 * @param {number[]} progresses
 * @param {number} [segment]
 */
export function storyTime(progresses, segment = STORY_SEGMENT) {
  for (let i = progresses.length - 1; i >= 0; i--) {
    const p = Number(progresses[i]);
    if (p > 0) return (i + clamp01(p)) * segment;
  }
  return 0;
}

/**
 * M2 en mouvement réduit : pas de scrub ; le monde saute à la fin du chapitre où l'on entre.
 * @param {number} index chapitre (0 à 4), -1 avant le premier
 * @param {number} [segment]
 */
export function storyChapterEnd(index, segment = STORY_SEGMENT) {
  return index < 0 ? 0 : (index + 1) * segment;
}

/** M3 : attente maximale des étoiles réelles (galaxy_data.php) avant de vider la galaxie d'exemple. */
export const REAL_STARS_TIMEOUT_MS = 2500;
/** M3 : durée maximale (THE_PLAN §6 M3). */
export const PLUNGE_MAX = 1.8;

/**
 * M3 : horaires. Mouvement réduit : pas de vol (la caméra saute en fondu, World s'en charge), galaxie en
 * fondu de 0,2 s, cartes laissées telles quelles.
 * @param {{reduced: boolean, mobile: boolean}} variant
 */
export function m03Timings(variant) {
  if (variant.reduced) {
    return {
      labels: { dispersion: 0, cartes: 0, vol: 0, apparition: 0.2 },
      durations: { out: 0.2, cards: 0, cardStagger: 0, fly: 0, in: 0.2 },
      end: 0.4,
    };
  }
  const fly = variant.mobile ? 1.2 : 1.5;
  const labels = { dispersion: 0, cartes: 0.1, vol: 0.2, apparition: variant.mobile ? 0.8 : 1 };
  const durations = { out: 0.45, cards: 0.35, cardStagger: 0.06, fly, in: variant.mobile ? 0.6 : 0.7 };
  const end = Math.max(labels.vol + fly, labels.apparition + durations.in);
  return { labels, durations, end };
}

// --- Palier 4 : voix du prisme (M8), panne et bascule (M9), carte et finale (M10) ---

/** M8 : débit de la synthèse vocale à rate = 1 (caractères par seconde, voix française). */
export const SPEECH_CHARS_PER_SECOND = 16;
/** M8 : pause estimée après une virgule (s), et après une fin de phrase. */
const SPEECH_COMMA_PAUSE = 0.18;
const SPEECH_STOP_PAUSE = 0.38;
/** M8 : délai sans événement de mot (boundary) au-delà duquel la cadence estimée prend le relais (ms). */
export const BOUNDARY_GRACE_MS = 900;

/**
 * M8 : débuts des mots d'un texte (indices de caractère) et leur longueur.
 * @param {string} text
 * @returns {Array<{index: number, length: number, word: string}>}
 */
export function wordSpans(text) {
  const out = [];
  for (const match of String(text ?? '').matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)) {
    out.push({ index: match.index ?? 0, length: match[0].length, word: match[0] });
  }
  return out;
}

/**
 * M8 : instants estimés de chaque mot quand la voix n'émet pas d'événement boundary (cadence estimée).
 * Le temps d'un mot est proportionnel à sa longueur (espace compris) ; virgules et fins de phrase
 * ajoutent une pause.
 * @param {string} text texte lu (sans marqueurs [n])
 * @param {{rate?: number, from?: number}} [options] rate : débit de l'énoncé (0,5 à 2) ; from : premier
 *   caractère lu (reprise après un événement de mot)
 * @returns {{times: number[], duration: number}} instants (s, à partir du début) et durée totale estimée
 */
export function estimateWordTimes(text, { rate = 1, from = 0 } = {}) {
  const source = String(text ?? '');
  const speed = SPEECH_CHARS_PER_SECOND * Math.min(2, Math.max(0.5, Number(rate) || 1));
  const times = [];
  let t = 0;
  let cursor = from;
  for (const span of wordSpans(source)) {
    if (span.index < from) continue;
    const gap = source.slice(cursor, span.index);
    if (/[.!?…]/.test(gap)) t += SPEECH_STOP_PAUSE;
    else if (/[,;:]/.test(gap)) t += SPEECH_COMMA_PAUSE;
    t += Math.max(0, gap.length - 1) / speed;
    times.push(Math.round(t * 1000) / 1000);
    t += (span.length + 1) / speed;
    cursor = span.index + span.length;
  }
  return { times, duration: Math.round(t * 1000) / 1000 };
}

/**
 * Battements gardés pour qu'il n'y en ait jamais plus de `max` par seconde (WCAG 2.3.1) : un battement
 * trop proche du précédent gardé est fondu dans celui-ci.
 * @param {number[]} times instants (s), dans l'ordre
 * @param {number} [max]
 * @returns {number[]}
 */
export function limitBeats(times, max = MAX_FLASHES_PER_SECOND) {
  const gap = 1 / max;
  const out = [];
  for (const t of times) {
    if (!Number.isFinite(t)) continue;
    if (out.length === 0 || t - out[out.length - 1] >= gap - 1e-9) out.push(t);
  }
  return out;
}

/**
 * M8 : horaires. « ecoute » : le prisme s'éclaire et l'anneau apparaît ; « mots » : premier mot ;
 * « silence » : fin de la lecture ; « repos » : prisme et anneau revenus au calme.
 * @param {Variant} variant
 * @param {number} speech durée de la lecture (s) ; estimée dans fx-lab, attendue en direct
 */
export function m08Timings(variant, speech) {
  const intro = variant.reduced ? 0.2 : 0.4;
  const fade = variant.reduced ? 0.2 : 0.6;
  const ecoute = 0;
  const mots = intro;
  const silence = mots + Math.max(0, Number(speech) || 0);
  const repos = silence + fade;
  return {
    labels: { ecoute, mots, silence, repos },
    durations: { intro, fade, wave: 0.42 },
    end: repos + 0.001,
  };
}

/** M9 : attente maximale des tokens du secours après un incident (ms), puis retour au calme. */
export const INCIDENT_TIMEOUT_MS = 30_000;
/** M9 : battement de la lueur rouge (Hz), sous la limite de 3 flashs par seconde. */
export const ALERT_BLINK_HZ = 2.5;
/** M9 : éclatement en mouvement réduit (fissures visibles, sans envol). */
export const REDUCED_SHATTER = 0.08;

/**
 * M9 : horaires. « fracture » : les éclats s'écartent (1,1 s) ; « alerte » : lueur rouge et brouillage,
 * attente des tokens du secours ; « recomposition » (1,2 s) ; « secours » : prisme intact, réponse.
 * @param {Variant} variant
 * @param {{hold?: number}} [options] hold : tenue minimale de l'alerte (s)
 */
export function m09Timings(variant, { hold = 1.5 } = {}) {
  const fracture = 0;
  const shatter = variant.reduced ? 0.2 : 1.1;
  const recompose = variant.reduced ? 0.2 : 1.2;
  const alerte = fracture + shatter;
  const recomposition = alerte + Math.max(0, hold);
  const secours = recomposition + recompose;
  const flashes = [];
  if (!variant.reduced) {
    // Battements de la lueur rouge pendant la fracture et l'alerte (le garde-fou du prisme les borne aussi).
    for (let t = 0; t < recomposition; t += 1 / ALERT_BLINK_HZ) flashes.push(Math.round(t * 1000) / 1000);
  }
  return {
    labels: { fracture, alerte, recomposition, secours },
    durations: { shatter, recompose, glitchIn: variant.reduced ? 0.2 : 0.5, alertIn: 0.3 },
    end: secours + 0.3,
    flashes,
  };
}

/** M10 : tenue du logo (THE_PLAN §6 M10 : les étoiles tiennent 2 s). */
export const FINALE_HOLD = 2;

/**
 * M10 : horaires de la finale. « envol » : les étoiles migrent vers le logo ; « logo » : arrivée, tenue
 * de 2 s ; « retour » : chaque étoile revient à sa place ; « repos » : carte rendue.
 * Mouvement réduit : pas de migration, fondus de 0,2 s (même logo, même tenue).
 * @param {Variant} variant
 */
export function m10Timings(variant) {
  if (variant.reduced) {
    const labels = { envol: 0, logo: 0.4, retour: 0.4 + FINALE_HOLD, repos: 0.8 + FINALE_HOLD };
    return { labels, durations: { fade: 0.2, morphIn: 0, morphOut: 0 }, end: labels.repos + 0.001 };
  }
  const morphIn = variant.mobile ? 2 : 2.4;
  const morphOut = variant.mobile ? 1.6 : 2;
  const envol = 0;
  const logo = envol + morphIn;
  const retour = logo + FINALE_HOLD;
  const repos = retour + morphOut;
  return {
    labels: { envol, logo, retour, repos },
    durations: { fade: 0.3, morphIn, morphOut },
    end: repos + 0.001,
  };
}

/** @param {number} value */
function clamp01(value) {
  const v = Number(value);
  if (!(v > 0)) return 0;
  return v > 1 ? 1 : v;
}
