/**
 * Niveaux de qualité du monde 3D (THE_PLAN §4.5) : détection, préférence mémorisée, gouverneur
 * d'images par seconde, mouvement réduit.
 *
 * Niveaux, du plus bas au plus haut : repli (pas de monde), basse, haute, ultra.
 * Ce module est dans le paquet de l'interface : il n'importe ni three ni gsap.
 *
 * Ordre de décision (pickLevel, fonction pure testée) :
 * 1. ?quality= dans l'URL, sinon le choix mémorisé (menu « Effets ») ; repli forcé si WebGL2 manque ;
 * 2. pas de WebGL2, ou rendu logiciel (SwiftShader, llvmpipe…) : repli ;
 * 3. écran tactile et largeur < 900 px, ou ≤ 4 cœurs, ou ≤ 4 Go annoncés : basse ;
 * 4. puce Apple Pro, Max, Ultra, ou GPU dédié : ultra ; sinon haute ;
 * 5. plafond posé par le gouverneur pendant la session (jamais de remontée automatique).
 */
import { emit } from '../bridge/events.js';
import { readFlags } from './flags.js';

/** @typedef {'repli' | 'basse' | 'haute' | 'ultra'} QualityLevel */

/** @type {readonly QualityLevel[]} */
export const LEVELS = Object.freeze(['repli', 'basse', 'haute', 'ultra']);

/** Plafond du rapport de pixels par niveau (THE_PLAN §4.8). */
export const DPR_CAP = Object.freeze({ ultra: 2, haute: 1.5, basse: 1, repli: 1 });

const PREF_KEY = 'tekkos.quality';
const CAP_KEY = 'tekkos.quality.cap';
const DOWNGRADES_KEY = 'tekkos.quality.downgrades';
const GPU_KEY = 'tekkos.gpu';

const SOFTWARE_RE = /swiftshader|llvmpipe|softpipe|software|basic render driver|microsoft basic/i;
const APPLE_PRO_RE = /apple m\d+\s*(pro|max|ultra)/i;
const DEDICATED_RE = /nvidia|geforce|quadro|rtx|gtx|radeon\s*(rx|pro|r9|vii)|arc\(tm\)\s*a\d|arc a\d/i;

/**
 * @param {unknown} value
 * @returns {value is QualityLevel}
 */
export function isLevel(value) {
  return typeof value === 'string' && LEVELS.includes(/** @type {QualityLevel} */ (value));
}

/**
 * Niveau juste en dessous (ou null pour repli).
 * @param {QualityLevel} level
 * @returns {QualityLevel | null}
 */
export function lowerLevel(level) {
  const i = LEVELS.indexOf(level);
  return i > 0 ? LEVELS[i - 1] : null;
}

/**
 * @typedef {object} QualityProfile
 * @property {{level: string, source: 'url' | 'stored'} | null} [forced] niveau demandé explicitement
 * @property {boolean} [webgl2] WebGL2 disponible
 * @property {string} [renderer] nom du GPU (WEBGL_debug_renderer_info ou RENDERER)
 * @property {boolean} [touch] écran tactile principal
 * @property {number} [width] largeur de la fenêtre en px CSS
 * @property {number} [cores] navigator.hardwareConcurrency
 * @property {number} [memory] navigator.deviceMemory (Go, Chrome seulement)
 * @property {string | null} [cap] plafond de session posé par le gouverneur
 */

/**
 * Fonction pure : profil de l'appareil vers niveau de qualité.
 * @param {QualityProfile} profile
 * @returns {{level: QualityLevel, reason: string}}
 */
export function pickLevel(profile) {
  const { forced = null, webgl2 = true, renderer = '', touch = false, width = 1440 } = profile;
  const { cores, memory, cap = null } = profile;

  if (forced && isLevel(forced.level)) {
    if (forced.level !== 'repli' && webgl2 === false) return { level: 'repli', reason: 'no-webgl2' };
    return { level: forced.level, reason: forced.source };
  }
  if (webgl2 === false) return { level: 'repli', reason: 'no-webgl2' };
  if (SOFTWARE_RE.test(renderer)) return { level: 'repli', reason: 'software' };

  /** @type {{level: QualityLevel, reason: string}} */
  let result;
  if (touch && width < 900) result = { level: 'basse', reason: 'small-touch' };
  else if (cores !== undefined && cores > 0 && cores <= 4) result = { level: 'basse', reason: 'few-cores' };
  else if (memory !== undefined && memory > 0 && memory <= 4)
    result = { level: 'basse', reason: 'low-memory' };
  else if (APPLE_PRO_RE.test(renderer)) result = { level: 'ultra', reason: 'apple-pro' };
  else if (DEDICATED_RE.test(renderer)) result = { level: 'ultra', reason: 'dedicated-gpu' };
  else result = { level: 'haute', reason: 'default' };

  if (isLevel(cap) && cap !== 'repli' && LEVELS.indexOf(cap) < LEVELS.indexOf(result.level)) {
    return { level: cap, reason: 'governor' };
  }
  return result;
}

// --- Stockage (tout accès peut échouer : navigation privée, stockage bloqué) ---

function storageGet(storage, key) {
  try {
    return globalThis[storage]?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function storageSet(storage, key, value) {
  try {
    if (value === null) globalThis[storage]?.removeItem(key);
    else globalThis[storage]?.setItem(key, value);
  } catch {
    // Stockage indisponible : la préférence ne sera pas mémorisée, rien d'autre.
  }
}

/** @returns {QualityLevel | null} choix mémorisé du menu « Effets » */
export function getQualityPreference() {
  const value = storageGet('localStorage', PREF_KEY);
  return isLevel(value) ? value : null;
}

/** Efface le choix mémorisé (option « Automatique » du menu). */
export function clearQualityPreference() {
  storageSet('localStorage', PREF_KEY, null);
}

// --- Profil de l'appareil ---

/**
 * Sonde WebGL2 et nom du GPU, mémorisés pour la session (créer un contexte coûte quelques ms).
 * RENDERER d'abord : Firefox le donne déjà et avertit en console si on demande l'extension.
 * @returns {{webgl2: boolean, renderer: string}}
 */
export function readGpuProfile() {
  const cached = storageGet('sessionStorage', GPU_KEY);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (typeof parsed?.webgl2 === 'boolean')
        return { webgl2: parsed.webgl2, renderer: String(parsed.renderer ?? '') };
    } catch {
      // Valeur illisible : nouvelle sonde.
    }
  }
  let profile = { webgl2: false, renderer: '' };
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) {
      let renderer = String(gl.getParameter(gl.RENDERER) ?? '');
      if (!renderer || /^webkit webgl$/i.test(renderer)) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (ext) renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? renderer);
      }
      profile = { webgl2: true, renderer };
    }
  } catch {
    profile = { webgl2: false, renderer: '' };
  }
  storageSet('sessionStorage', GPU_KEY, JSON.stringify(profile));
  return profile;
}

/** @returns {{touch: boolean, width: number, cores: number | undefined, memory: number | undefined}} */
export function readDeviceProfile() {
  const nav = globalThis.navigator ?? {};
  const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  return {
    touch: coarse || (nav.maxTouchPoints ?? 0) > 0,
    width: globalThis.innerWidth ?? 1440,
    cores: nav.hardwareConcurrency,
    memory: /** @type {any} */ (nav).deviceMemory,
  };
}

// --- État courant ---

/** @type {QualityLevel | null} */
let current = null;
let currentReason = '';

/**
 * Détecte le niveau (URL, préférence, appareil, plafond de session).
 * @param {{search?: string, commit?: boolean}} [options] commit : retenir le résultat comme niveau courant
 *   (vrai par défaut ; faux pour seulement calculer, puis passer par setQuality qui émet le changement)
 * @returns {{level: QualityLevel, reason: string}}
 */
export function detectQuality({ search, commit = true } = {}) {
  const flags = readFlags(search);
  const urlLevel = isLevel(flags.quality) ? flags.quality : null;
  const stored = getQualityPreference();
  const forced = urlLevel
    ? { level: urlLevel, source: 'url' }
    : stored
      ? { level: stored, source: 'stored' }
      : null;

  // Repli demandé : inutile de créer un contexte WebGL pour le savoir.
  const gpu = forced?.level === 'repli' ? { webgl2: true, renderer: '' } : readGpuProfile();
  const result = pickLevel({
    forced,
    ...gpu,
    ...readDeviceProfile(),
    cap: storageGet('sessionStorage', CAP_KEY),
  });
  if (commit) {
    current = result.level;
    currentReason = result.reason;
  }
  return result;
}

/** @returns {QualityLevel | null} niveau courant (null avant la détection) */
export function getQuality() {
  return current;
}

/** @returns {string} raison du niveau courant (url, stored, software, default, governor, user…) */
export function getQualityReason() {
  return currentReason;
}

/**
 * Change le niveau courant et prévient le monde (tekkos:quality).
 * - reason « user » : choix du menu, mémorisé dans localStorage ;
 * - reason « governor » : plafond mémorisé pour la session ;
 * - autres raisons (debug, auto) : rien n'est mémorisé.
 * @param {QualityLevel} level
 * @param {string} [reason]
 * @returns {boolean} faux si le niveau est invalide ou inchangé
 */
export function setQuality(level, reason = 'user') {
  if (!isLevel(level)) return false;
  if (reason === 'user') storageSet('localStorage', PREF_KEY, level);
  if (reason === 'governor') {
    storageSet('sessionStorage', CAP_KEY, level);
    const count = Number.parseInt(storageGet('sessionStorage', DOWNGRADES_KEY) ?? '0', 10) || 0;
    storageSet('sessionStorage', DOWNGRADES_KEY, String(count + 1));
  }
  if (level === current) return false;
  current = level;
  currentReason = reason;
  emit('quality', { quality: level, reason });
  return true;
}

/** @returns {number} nombre de baisses faites par le gouverneur dans cette session */
export function getSessionDowngrades() {
  return Number.parseInt(storageGet('sessionStorage', DOWNGRADES_KEY) ?? '0', 10) || 0;
}

// --- Mouvement réduit (indépendant du niveau) ---

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

/** @returns {boolean} */
export function prefersReducedMotion() {
  return globalThis.matchMedia?.(REDUCED_QUERY).matches ?? false;
}

/**
 * @param {(reduced: boolean) => void} handler
 * @returns {() => void} désabonnement
 */
export function onReducedMotionChange(handler) {
  const query = globalThis.matchMedia?.(REDUCED_QUERY);
  if (!query) return () => {};
  const listener = (event) => handler(event.matches);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

// --- Gouverneur ---

/**
 * Gouverneur d'images par seconde (fonction pure, sans minuterie) : on lui donne la durée de chaque image ;
 * quand la médiane d'une fenêtre de 2 s dépasse 22 ms, il demande une baisse. 2 baisses au plus par session.
 * @param {{windowMs?: number, thresholdMs?: number, maxDowngrades?: number, warmupMs?: number,
 *   downgradesSoFar?: number}} [options]
 */
export function createGovernor({
  windowMs = 2000,
  thresholdMs = 22,
  maxDowngrades = 2,
  warmupMs = 1500,
  downgradesSoFar = 0,
} = {}) {
  const samples = new Float32Array(1024);
  let n = 0;
  let sum = 0;
  let warmup = warmupMs;
  let downgrades = downgradesSoFar;

  return {
    /**
     * @param {number} frameMs durée de l'image en ms
     * @returns {boolean} vrai si une baisse de niveau est demandée
     */
    sample(frameMs) {
      if (downgrades >= maxDowngrades) return false;
      // Valeurs aberrantes (onglet caché, compilation de shaders) : ignorées.
      if (!(frameMs > 0) || frameMs > 1000) return false;
      if (warmup > 0) {
        warmup -= frameMs;
        return false;
      }
      if (n < samples.length) samples[n++] = frameMs;
      sum += frameMs;
      if (sum < windowMs) return false;
      const median = medianOf(samples, n);
      n = 0;
      sum = 0;
      if (median > thresholdMs) {
        downgrades++;
        warmup = warmupMs;
        return true;
      }
      return false;
    },
    /** Repart de zéro (après un changement de niveau ou une reprise). */
    reset() {
      n = 0;
      sum = 0;
      warmup = warmupMs;
    },
    get downgrades() {
      return downgrades;
    },
  };
}

function medianOf(values, count) {
  const sorted = Array.from(values.subarray(0, count)).sort((a, b) => a - b);
  const mid = count >> 1;
  return count % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
