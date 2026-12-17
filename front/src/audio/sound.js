/**
 * Son du site (THE_PLAN §3.5) : seul point d'entrée vers l'audio pour l'interface et les séquences.
 *
 * - Désactivé par défaut ; le choix de l'utilisateur est mémorisé (localStorage, clé tekkos.sound).
 * - Ce module est léger : Howler et le sprite (audio/engine.js) sont importés dynamiquement, seulement quand
 *   le son est activé, et jamais avant une action de l'utilisateur (même si la préférence est « activé »,
 *   on attend le premier clic ou la première touche de la page).
 * - Indépendant des séquences : elles émettent tekkos:sound {name, volume?, rate?} (CONTRACTS §6), ou
 *   appellent play(). Un nom inconnu est ignoré.
 * - Interruptible : une navigation (tekkos:navigate) ou Échap arrête les sons courts en cours ;
 *   la nappe d'ambiance continue tant que le son est activé.
 * - Une demande de son servie trop tard (moteur encore en chargement) est abandonnée : un son décalé de la
 *   mise en scène gêne plus qu'il n'aide.
 */
import { on } from '../bridge/events.js';

const STORAGE_KEY = 'tekkos.sound';
/** Retard maximal toléré entre la demande d'un son et sa lecture. */
const MAX_LATENCY_MS = 400;
const AMBIENT = 'ambient';
/** Son de confirmation joué quand l'utilisateur active le son. */
const CONFIRM = 'ignite';

let initialized = false;
let enabled = false;
let activated = false;
/** @type {Promise<any> | null} */
let enginePromise = null;
/** @type {any} moteur prêt (audio/engine.js), ou null */
let engine = null;

/** Préférence mémorisée : true seulement si l'utilisateur a activé le son. */
export function readPreference() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

function writePreference(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
  } catch {
    // Stockage indisponible (navigation privée stricte) : le choix vaut pour la page en cours.
  }
}

/** Le navigateur a-t-il déjà reçu un geste de l'utilisateur sur cette page ? */
function hasUserActivation() {
  return activated || navigator.userActivation?.hasBeenActive === true;
}

/** Charge Howler et le sprite une seule fois. Résout avec le moteur, ou null si le chargement échoue. */
function loadEngine() {
  if (!enginePromise) {
    enginePromise = import('./engine.js')
      .then(async ({ createEngine }) => {
        const candidate = createEngine();
        try {
          await candidate.ready;
        } catch (error) {
          candidate.dispose();
          throw error;
        }
        engine = candidate;
        if (enabled) engine.loop(AMBIENT);
        return engine;
      })
      .catch(() => {
        // Son indisponible (fichier absent, décodage impossible) : le site reste silencieux, sans erreur.
        enginePromise = null;
        engine = null;
        return null;
      });
  }
  return enginePromise;
}

/** @returns {boolean} true si le son est activé */
export function isEnabled() {
  return enabled;
}

/**
 * Active ou coupe le son, et mémorise le choix. À appeler depuis un geste de l'utilisateur.
 * @param {boolean} value
 * @returns {Promise<void>} résout quand le moteur est prêt (activation) ou tout de suite (coupure)
 */
export async function setEnabled(value) {
  enabled = Boolean(value);
  writePreference(enabled);
  if (!enabled) {
    engine?.stop();
    return;
  }
  activated = true;
  const ready = await loadEngine();
  if (ready && enabled) {
    ready.loop(AMBIENT);
    ready.play(CONFIRM, { volume: 0.6 });
  }
}

/**
 * Joue un son court du sprite. Ignoré si le son est coupé ou si l'utilisateur n'a encore rien fait.
 * @param {string} name nom du sprite (audio/sprite.json)
 * @param {{volume?: number, rate?: number}} [options]
 */
export function play(name, options = {}) {
  if (!enabled || !hasUserActivation()) return;
  if (engine) {
    engine.play(name, options);
    return;
  }
  const askedAt = performance.now();
  loadEngine().then((ready) => {
    if (ready && enabled && performance.now() - askedAt <= MAX_LATENCY_MS) ready.play(name, options);
  });
}

/**
 * Lance un son en boucle (fondu d'entrée), une seule instance à la fois.
 * @param {string} name
 * @param {{volume?: number}} [options]
 */
export function loop(name, options = {}) {
  if (!enabled || !hasUserActivation()) return;
  if (engine) engine.loop(name, options);
  else loadEngine().then((ready) => ready && enabled && ready.loop(name, options));
}

/**
 * Arrête un son, ou tous les sons sans argument.
 * @param {string} [name]
 */
export function stop(name) {
  engine?.stop(name);
}

/** Branche le son sur le bus et la page. Idempotent. */
export function initSound() {
  if (initialized) return;
  initialized = true;
  enabled = readPreference();

  on('sound', (detail) => {
    if (detail && typeof detail.name === 'string') {
      play(detail.name, { volume: detail.volume, rate: detail.rate });
    }
  });
  on('navigate', () => engine?.stopEffects());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') engine?.stopEffects();
  });

  // Son activé lors d'une visite précédente : on attend un geste de l'utilisateur pour charger et lancer
  // la nappe (aucun contexte audio créé sans geste, aucun avertissement du navigateur).
  const onGesture = () => {
    activated = true;
    document.removeEventListener('pointerdown', onGesture, true);
    document.removeEventListener('keydown', onGesture, true);
    if (enabled) loadEngine();
  };
  document.addEventListener('pointerdown', onGesture, true);
  document.addEventListener('keydown', onGesture, true);
}
