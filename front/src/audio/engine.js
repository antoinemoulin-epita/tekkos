/**
 * Moteur sonore : Howler et le sprite de Tekkos (THE_PLAN §3.5, docs/ASSETS.md A8).
 *
 * Ce module n'est jamais chargé au démarrage : `audio/sound.js` l'importe dynamiquement quand l'utilisateur
 * a activé le son. Il forme donc un morceau séparé (howler, positions du sprite, URL des fichiers).
 *
 * - Web Audio (html5: false) : lecture précise des positions du sprite et boucle sans raccord. Le fichier
 *   est chargé par XHR depuis notre domaine (CSP connect-src 'self'). Le mode HTML5 de Howler écrirait une
 *   URL data: dans les balises audio, refusée par media-src.
 * - URL des fichiers par import `?url` d'un fichier de front/public (forme recommandée par Vite : préfixe
 *   /build/ en production, origine du serveur Vite en développement).
 * - Déverrouillage : Howler.autoUnlock (par défaut) reprend le contexte audio au premier clic ou à la première
 *   touche ; le moteur est de toute façon créé dans le geste qui active le son.
 * - Sons générés par assets/audio/build-sounds.sh (positions dans sprite.json).
 */
import { Howl, Howler } from 'howler';
import sprite from './sprite.json';
import webmUrl from '/audio/tekkos-sprite.webm?url';
import mp3Url from '/audio/tekkos-sprite.mp3?url';

/** Noms des sons du sprite (ambient, probe, shock, ignite, dissolve, shatter, recompose). */
export const SOUND_NAMES = Object.freeze(Object.keys(sprite));

/** Volume général : le son reste discret (THE_PLAN §3.5). */
export const MASTER_VOLUME = 0.6;

/** Volume propre de chaque son (multiplié par le volume demandé et par le volume général). */
const BASE_VOLUME = { ambient: 0.45, ignite: 0.5 };
const FADE_IN_MS = 1200;
const FADE_OUT_MS = 250;
/** Délai maximal de chargement : au-delà, le moteur est déclaré indisponible (jamais d'attente infinie). */
const LOAD_TIMEOUT_MS = 10000;

/**
 * Convertit les positions du sprite (JSON : [début, durée, boucle?]) au format de Howler.
 * @param {Record<string, [number, number, boolean?]>} positions
 */
export function toHowlerSprite(positions) {
  const out = {};
  for (const [name, [start, duration, loop]] of Object.entries(positions)) {
    out[name] = loop ? [start, duration, true] : [start, duration];
  }
  return out;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Crée le moteur. Résout quand le sprite est chargé et décodé ; rejette en cas d'échec ou de délai dépassé.
 * @param {{HowlClass?: typeof Howl, HowlerGlobal?: typeof Howler, doc?: Document}} [deps] doublures pour les tests
 */
export function createEngine({ HowlClass = Howl, HowlerGlobal = Howler, doc = document } = {}) {
  const howlerSprite = toHowlerSprite(sprite);
  /** @type {Map<string, Set<number>>} identifiants Howler en cours, par nom de son */
  const playing = new Map();
  let disposed = false;

  /** @type {Howl} */
  let howl;

  HowlerGlobal.volume(MASTER_VOLUME);

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Sons non chargés')), LOAD_TIMEOUT_MS);
    // Instance créée dans la promesse : ses rappels onload et onloaderror tiennent la promesse.
    howl = new HowlClass({
      src: [webmUrl, mp3Url],
      format: ['webm', 'mp3'],
      sprite: howlerSprite,
      html5: false,
      preload: true,
      onload: () => {
        clearTimeout(timer);
        resolve(api);
      },
      onloaderror: () => {
        clearTimeout(timer);
        reject(new Error('Sons non chargés'));
      },
      onplayerror: () => {},
      onend: (id) => forget(id),
      onstop: (id) => forget(id),
    });
  });

  function forget(id) {
    for (const [name, ids] of playing) {
      // Une boucle émet « end » à chaque tour : on ne l'oublie qu'à l'arrêt.
      if (ids.has(id) && !(howlerSprite[name][2] && howl.playing(id))) ids.delete(id);
    }
  }

  function track(name, id) {
    if (!playing.has(name)) playing.set(name, new Set());
    playing.get(name).add(id);
  }

  // Onglet caché : sourdine (la nappe ne joue pas dans un onglet en arrière-plan).
  const onVisibility = () => HowlerGlobal.mute(doc.hidden);
  doc.addEventListener('visibilitychange', onVisibility);

  const api = {
    ready,

    /**
     * Joue un son court. Nom inconnu : ignoré.
     * @param {string} name
     * @param {{volume?: number, rate?: number}} [options] volume 0 à 1, vitesse 0,5 à 2
     * @returns {number | null} identifiant Howler
     */
    play(name, { volume = 1, rate = 1 } = {}) {
      if (disposed || !Object.hasOwn(howlerSprite, name)) return null;
      const id = howl.play(name);
      if (typeof id !== 'number') return null;
      howl.volume(clamp(volume, 0, 1) * (BASE_VOLUME[name] ?? 1), id);
      if (rate !== 1) howl.rate(clamp(rate, 0.5, 2), id);
      track(name, id);
      return id;
    },

    /**
     * Lance un son en boucle avec un fondu d'entrée. Déjà en cours : rien de plus (une seule instance).
     * @param {string} name
     * @param {{volume?: number}} [options]
     */
    loop(name, { volume = 1 } = {}) {
      if (disposed || !Object.hasOwn(howlerSprite, name)) return null;
      const current = [...(playing.get(name) ?? [])].find((id) => howl.playing(id));
      if (current !== undefined) return current;
      const id = howl.play(name);
      if (typeof id !== 'number') return null;
      howl.loop(true, id);
      howl.fade(0, clamp(volume, 0, 1) * (BASE_VOLUME[name] ?? 1), FADE_IN_MS, id);
      track(name, id);
      return id;
    },

    /**
     * Arrête un son (toutes ses instances), ou tous les sons sans argument. Les boucles s'éteignent en fondu.
     * @param {string} [name]
     */
    stop(name) {
      const names = name === undefined ? [...playing.keys()] : [name];
      for (const n of names) {
        const ids = playing.get(n);
        if (!ids) continue;
        for (const id of ids) {
          if (howlerSprite[n]?.[2] && howl.playing(id)) {
            howl.fade(howl.volume(id), 0, FADE_OUT_MS, id);
            setTimeout(() => howl.stop(id), FADE_OUT_MS);
          } else {
            howl.stop(id);
          }
        }
        ids.clear();
      }
    },

    /** Arrête les sons courts (ceux d'une séquence), sans toucher aux boucles. */
    stopEffects() {
      for (const name of playing.keys()) {
        if (!howlerSprite[name][2]) api.stop(name);
      }
    },

    /** @param {string} name */
    isPlaying(name) {
      return [...(playing.get(name) ?? [])].some((id) => howl.playing(id));
    },

    /** Libère tout (sons, tampon décodé, écouteur). */
    dispose() {
      disposed = true;
      doc.removeEventListener('visibilitychange', onVisibility);
      howl.unload();
      playing.clear();
    },
  };

  return api;
}
