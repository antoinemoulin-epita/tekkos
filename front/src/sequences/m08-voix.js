/**
 * M8 : la voix du prisme (palier 4). THE_PLAN §6 M8.
 *
 * Étiquettes : ecoute, mots, silence, repos.
 * 1. ecoute : le prisme s'éclaire doucement, un anneau apparaît autour de lui ;
 * 2. mots : à chaque mot lu (événement boundary de speechSynthesis, relayé par ui/voice.js en
 *    tekkos:speak-word), le prisme pulse et l'anneau s'étend puis s'efface ; si la voix n'émet aucun
 *    événement de mot, pulsation à cadence estimée (timing.js : estimateWordTimes) ;
 * 3. silence : la lecture est finie (tekkos:speak-end) ; l'anneau s'éteint ;
 * 4. repos : prisme et anneau revenus au calme.
 *
 * Déclencheur : tekkos:speak {text, rate} émis par ui/voice.js quand la voix commence (jamais de lecture
 * automatique : seulement le bouton « Écouter la réponse »). Aucun serveur : la synthèse est celle du
 * navigateur. L'information (la réponse) est déjà écrite en HTML : la séquence ne fait que l'accompagner.
 *
 * Objets réutilisés (aucun nouvel objet 3D) : prism.glow et l'anneau du seuil (ThresholdRing), centré sur
 * le prisme, dont le rayon (setThreshold) sert d'onde. Aucun son d'accompagnement : la voix suffit, et la
 * sourdine du site n'a pas à la couper (action explicite de l'utilisateur).
 *
 * Règles : 3 battements par seconde au plus (limitBeats, WCAG 2.3.1) ; mouvement réduit : pas d'onde ni
 * de pulsation, lueur fixe tant que la voix parle (fondus de 0,2 s). Dans fx-lab (data.live absent) :
 * phrase d'exemple, battements à cadence estimée écrits dans la timeline (sauts aux étiquettes exacts).
 */
import { Vector3 } from 'three';
import { gsap } from './gsap.js';
import { addGate } from './helpers.js';
import { BOUNDARY_GRACE_MS, estimateWordTimes, limitBeats, m08Timings } from './timing.js';

export const meta = Object.freeze({
  id: 'm08',
  titre: 'Voix du prisme',
  palier: 4,
  labels: ['ecoute', 'mots', 'silence', 'repos'],
  station: 'chat',
  fixtures: [],
});

/** Phrase d'exemple de fx-lab (inventée, liée aux fixtures de la question). */
export const SAMPLE_SPEECH =
  "D'après le contrat de maintenance, le technicien intervient dans un délai de quatre heures ouvrées.";

/** Rayon de l'anneau (en distance du seuil : rayon monde = valeur × 2,2) au repos et au bout de l'onde. */
const RING_REST = 0.18;
const RING_SPREAD = 0.55;
/** Opacité de l'anneau pendant la lecture. */
const RING_OPACITY = 0.6;
/** Lueur du prisme pendant la lecture, et supplément d'un battement. */
const LISTEN_GLOW = 0.22;
const BEAT_GLOW = 0.32;
/** Marge de sécurité après la durée estimée de la lecture avant de rendre la main (s). */
const SPEECH_MARGIN = 10;

/**
 * @param {import('./director.js').SequenceContext} ctx data : {text, rate?, live?}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { prism } = world;
  const ring = world.thresholdRing;
  const text = String(data.text ?? '');
  const rate = Number(data.rate) || 1;
  const live = Boolean(data.live);
  const estimate = estimateWordTimes(text, { rate });
  const T = m08Timings(variant, live ? 0.001 : estimate.duration);
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  const state = { ended: !live, gotWord: false, lastBeat: -Infinity, beats: 0 };
  /** Intensité générale (0 à 1) et onde du battement en cours (0 : départ, 1 : effacée). */
  const look = { on: 0 };
  const wave = { k: 1 };
  const center = new Vector3();

  const apply = () => {
    const pulse = variant.reduced ? 0 : 1 - wave.k;
    prism.glow = look.on * (LISTEN_GLOW + BEAT_GLOW * pulse);
    ring.opacity = look.on * RING_OPACITY * (variant.reduced ? 1 : 0.55 + 0.45 * pulse);
    ring.setThreshold(RING_REST + RING_SPREAD * (variant.reduced ? 0.4 : wave.k));
    ring.ringGlow = pulse * look.on;
  };

  // --- ecoute ---
  tl.addLabel('ecoute', L.ecoute);
  tl.call(
    () => {
      prism.object3d.getWorldPosition(center);
      ring.reset();
      ring.follow(center);
      ring.setEchoes([]);
      wave.k = 1;
      apply();
    },
    undefined,
    L.ecoute,
  );
  tl.fromTo(
    look,
    { on: 0 },
    { on: 1, duration: d.intro, ease: 'power1.out', immediateRender: false, onUpdate: apply },
    L.ecoute,
  );

  // --- mots ---
  tl.addLabel('mots', L.mots);
  if (!live && !variant.reduced) {
    const beats = limitBeats(estimate.times);
    state.beats = beats.length;
    beats.forEach((at, i) => {
      const next = beats[i + 1] ?? at + d.wave;
      addWave(tl, wave, at + L.mots, Math.min(d.wave, next - at), apply);
    });
  }

  // --- silence ---
  tl.addLabel('silence', L.silence);
  // En direct, la timeline attend la fin de la lecture à « silence ».
  const gate = addGate(tl, L.silence, { isOpen: () => state.ended });
  tl.to(look, { on: 0, duration: d.fade, ease: 'power1.in', onUpdate: apply }, L.silence);

  // --- repos ---
  tl.addLabel('repos', L.repos);
  tl.call(() => ring.reset(), undefined, L.repos);
  tl.to({}, { duration: 0.001 }, T.end);

  if (live) {
    /** @type {gsap.core.Tween[]} battements estimés en attente */
    let estimated = [];
    const beat = () => {
      if (variant.reduced || state.ended) return;
      const now = performance.now() / 1000;
      // Jamais plus de 3 battements par seconde : un mot trop proche du précédent est fondu dans son onde.
      if (now - state.lastBeat < 1 / 3) return;
      state.lastBeat = now;
      state.beats++;
      ctx.track(gsap.fromTo(wave, { k: 0 }, { k: 1, duration: d.wave, ease: 'power2.out', onUpdate: apply }));
    };
    const end = () => {
      if (state.ended) return;
      state.ended = true;
      estimated.forEach((call) => call.kill());
      estimated = [];
      gate.open();
    };
    ctx.listen('speak-word', () => {
      if (!state.gotWord) {
        state.gotWord = true;
        estimated.forEach((call) => call.kill());
        estimated = [];
      }
      beat();
    });
    ctx.listen('speak-end', end);
    // Voix sans événement de mot (certaines voix de système) : cadence estimée.
    ctx.timeout(BOUNDARY_GRACE_MS, () => {
      if (state.gotWord || state.ended) return;
      const elapsed = BOUNDARY_GRACE_MS / 1000;
      for (const at of limitBeats(estimate.times)) {
        if (at < elapsed) continue;
        estimated.push(ctx.track(gsap.delayedCall(at - elapsed, beat)));
      }
    });
    // Jamais d'attente infinie : une voix qui ne signale pas sa fin rend la main après la durée estimée.
    ctx.timeout((estimate.duration / Math.max(0.5, rate) + SPEECH_MARGIN) * 1000, end);
    ctx.controls.end = end;
  }

  ctx.controls.isWaiting = () => gate.waiting;
  ctx.controls.finishStable = () => {
    look.on = 0;
    wave.k = 1;
    ring.reset();
    prism.glow = 0;
  };
  ctx.controls.abandon = ctx.controls.finishStable;
  ctx.state = state;
  return tl;
}

/**
 * Une onde de l'anneau et un battement du prisme, écrits dans la timeline (fx-lab, cadence estimée).
 * @param {gsap.core.Timeline} tl
 * @param {{k: number}} wave
 * @param {number} at
 * @param {number} duration
 * @param {() => void} apply
 */
function addWave(tl, wave, at, duration, apply) {
  tl.fromTo(
    wave,
    { k: 0 },
    { k: 1, duration: Math.max(0.1, duration), ease: 'power2.out', immediateRender: false, onUpdate: apply },
    at,
  );
}
