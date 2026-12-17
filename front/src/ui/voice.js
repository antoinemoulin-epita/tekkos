/**
 * Voix du prisme (M8, côté interface) : bouton « Écouter la réponse » sous une réponse rédigée.
 *
 * - le bouton n'existe qu'avec JS, quand le navigateur a la synthèse vocale (speechSynthesis) et qu'une
 *   réponse rédigée est affichée (ui/chat.js appelle attach() à la fin de la réponse) ; jamais de lecture
 *   automatique ;
 * - voix française (fr-FR de préférence) ; texte lu sans les marqueurs [n] des citations ; le texte est
 *   découpé par phrases (moins de 220 caractères par énoncé : certains navigateurs coupent les longs) ;
 * - le bouton devient « Arrêter la lecture » ; la lecture s'arrête à la navigation, à une nouvelle
 *   question, à Échap (sans dialogue ouvert) et quand la page est quittée ;
 * - événements pour la 3D (m08-voix.js) : tekkos:speak {text, rate} au lancement, tekkos:speak-word
 *   {charIndex} à chaque mot (événement boundary), tekkos:speak-end {reason} à la fin.
 * Sourdine : la voix est une action explicite de l'utilisateur, elle reste permise quand le son du site
 * est coupé ; la séquence 3D n'ajoute aucun son d'accompagnement.
 * Aucun service payant : seulement la synthèse du navigateur.
 */
import { emit, on } from '../bridge/events.js';
import { el } from './dom.js';

export const LISTEN_LABEL = 'Écouter la réponse';
export const STOP_LABEL = 'Arrêter la lecture';
/** Longueur maximale d'un énoncé (caractères). */
export const UTTERANCE_MAX = 220;
/** Débit de lecture (1 : normal). */
const RATE = 1;

/**
 * Texte lu : la réponse sans les marqueurs de citation ([1], [2, 3], [1-2]), espaces normalisés.
 * @param {unknown} answer
 * @returns {string}
 */
export function speechText(answer) {
  return String(answer ?? '')
    .replace(/\s*\[\s*\d+(?:\s*[,;–-]\s*\d+)*\s*\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?…])/g, '$1')
    .trim();
}

/**
 * Découpe le texte en énoncés de `max` caractères au plus, aux fins de phrase (puis aux espaces).
 * @param {string} text
 * @param {number} [max]
 * @returns {Array<{text: string, offset: number}>} offset : position du morceau dans le texte
 */
export function splitForSpeech(text, max = UTTERANCE_MAX) {
  const parts = [];
  const sentences = [...String(text).matchAll(/[^.!?…]+(?:[.!?…]+|$)\s*/g)];
  let chunk = '';
  let offset = 0;
  const flush = () => {
    if (chunk.trim() !== '') parts.push({ text: chunk.trim(), offset });
    chunk = '';
  };
  for (const match of sentences) {
    const sentence = match[0];
    const start = match.index ?? 0;
    if (chunk !== '' && chunk.length + sentence.length > max) flush();
    if (chunk === '') offset = start;
    if (sentence.length <= max) {
      chunk += sentence;
      continue;
    }
    // Phrase trop longue : coupée aux espaces.
    flush();
    let rest = sentence;
    let restStart = start;
    while (rest.length > max) {
      const cut = rest.lastIndexOf(' ', max);
      const at = cut > max / 2 ? cut : max;
      parts.push({ text: rest.slice(0, at).trim(), offset: restStart });
      rest = rest.slice(at);
      restStart += at;
    }
    chunk = rest;
    offset = restStart;
  }
  flush();
  return parts;
}

/**
 * Voix française du navigateur (fr-FR, puis toute voix fr), ou null.
 * @param {Array<{lang: string, localService?: boolean, default?: boolean}>} voices
 */
export function pickVoice(voices) {
  const list = Array.isArray(voices) ? voices : [];
  const norm = (lang) =>
    String(lang ?? '')
      .replace('_', '-')
      .toLowerCase();
  // Seulement une voix du système : une voix « en ligne » enverrait le texte (tiré de documents
  // confidentiels) à un service tiers (relecture sécurité, constat S14). Sans voix locale, pas de bouton.
  const local = list.filter((v) => v.localService === true);
  return (
    local.find((v) => norm(v.lang) === 'fr-fr') ?? local.find((v) => norm(v.lang).startsWith('fr')) ?? null
  );
}

/**
 * Le navigateur sait-il lire à voix haute ?
 * @param {any} [win]
 */
export function speechSupported(win = globalThis) {
  return Boolean(win?.speechSynthesis && typeof win.SpeechSynthesisUtterance === 'function');
}

/**
 * Lecteur : une lecture à la fois.
 * @param {{synth?: SpeechSynthesis, Utterance?: typeof SpeechSynthesisUtterance,
 *   onChange?: (speaking: boolean) => void}} [deps]
 */
export function createSpeaker({
  synth = globalThis.speechSynthesis,
  Utterance = globalThis.SpeechSynthesisUtterance,
  onChange,
} = {}) {
  let session = 0;
  let speaking = false;

  /** @param {'end' | 'stopped' | 'error'} reason */
  function finish(reason) {
    if (!speaking) return;
    speaking = false;
    emit('speak-end', { reason });
    onChange?.(false);
  }

  return {
    get speaking() {
      return speaking;
    },
    /**
     * Lit un texte (la lecture en cours est arrêtée).
     * @param {string} text texte déjà nettoyé (speechText)
     * @returns {boolean} faux si rien à lire
     */
    speak(text) {
      this.stop();
      const parts = splitForSpeech(text);
      if (!parts.length || !synth || !Utterance) return false;
      const id = ++session;
      speaking = true;
      const voice = pickVoice(synth.getVoices?.() ?? []);
      emit('speak', { text, rate: RATE });
      onChange?.(true);
      parts.forEach((part, i) => {
        const utterance = new Utterance(part.text);
        utterance.lang = voice?.lang ?? 'fr-FR';
        if (voice) utterance.voice = /** @type {SpeechSynthesisVoice} */ (voice);
        utterance.rate = RATE;
        utterance.onboundary = (event) => {
          if (id !== session || (event.name && event.name !== 'word')) return;
          emit('speak-word', { charIndex: part.offset + (event.charIndex ?? 0) });
        };
        utterance.onerror = (event) => {
          if (id !== session) return;
          const interrupted = event?.error === 'interrupted' || event?.error === 'canceled';
          finish(interrupted ? 'stopped' : 'error');
        };
        if (i === parts.length - 1) {
          utterance.onend = () => {
            if (id === session) finish('end');
          };
        }
        synth.speak(utterance);
      });
      return true;
    },
    /** Arrête la lecture en cours. */
    stop() {
      if (!speaking) return;
      session++;
      synth?.cancel();
      finish('stopped');
    },
  };
}

/**
 * Monte la voix sur la page du chat.
 * @param {HTMLElement} root #page
 * @param {{win?: any}} [deps]
 * @returns {{attach: (input: {card: HTMLElement | null, text: string}) => void, unmount: () => void}}
 */
export function mountVoice(root, { win = globalThis } = {}) {
  if (!speechSupported(win)) return { attach: () => {}, unmount: () => {} };
  /** @type {HTMLButtonElement | null} */
  let button = null;
  const speaker = createSpeaker({
    synth: win.speechSynthesis,
    Utterance: win.SpeechSynthesisUtterance,
    onChange: (speaking) => {
      if (!button) return;
      button.textContent = speaking ? STOP_LABEL : LISTEN_LABEL;
      button.dataset.speaking = speaking ? '1' : '0';
    },
  });
  // Certains navigateurs chargent la liste des voix à la première demande.
  win.speechSynthesis.getVoices?.();

  /** @param {{card: HTMLElement | null, text: string}} input */
  function attach({ card, text }) {
    speaker.stop();
    button?.closest('[data-voice]')?.remove();
    button = null;
    const spoken = speechText(text);
    if (!card?.isConnected || spoken === '') return;
    const bar = el('div', { className: 'mt-4 flex flex-wrap gap-2', attrs: { 'data-voice': '' } });
    const current = el('button', {
      className: 'btn min-h-11',
      text: LISTEN_LABEL,
      attrs: { type: 'button', 'data-variant': 'outline', 'data-size': 'sm', 'data-voice-toggle': '' },
    });
    current.addEventListener('click', () => {
      if (speaker.speaking) speaker.stop();
      else speaker.speak(spoken);
    });
    bar.append(current);
    card.append(bar);
    button = current;
  }

  /** @param {KeyboardEvent} event */
  const onKeydown = (event) => {
    if (event.key !== 'Escape' || !speaker.speaking) return;
    // Échap ferme d'abord un dialogue ouvert (panneau de source).
    if (root.querySelector('dialog[open]')) return;
    speaker.stop();
  };
  const onPageHide = () => speaker.stop();
  const offs = [on('ask', () => speaker.stop())];
  document.addEventListener('keydown', onKeydown);
  win.addEventListener?.('pagehide', onPageHide);

  return {
    attach,
    unmount() {
      speaker.stop();
      offs.forEach((off) => off());
      document.removeEventListener('keydown', onKeydown);
      win.removeEventListener?.('pagehide', onPageHide);
      button?.closest('[data-voice]')?.remove();
      button = null;
    },
  };
}
