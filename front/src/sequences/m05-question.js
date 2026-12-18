/**
 * M5 : la question (palier 2, le cœur). THE_PLAN §6 M5.
 *
 * Étiquettes : condense, travel, shock, ignite, threads, capsule, answer.
 * 1. condense : une copie visuelle de la question (lettres rendues dans un canvas avec la police du site,
 *    jamais le champ lui-même) devient matière : chaque lettre est faite de particules (world.particleText)
 *    posées sur le texte du champ ; elles se condensent en ressort (vague de gauche à droite, élan,
 *    léger dépassement) en un petit globe, qui passe le relais à la sonde ;
 * 2. travel : la sonde file vers la galaxie sur un ressort (élan, arrivée qui se pose), la caméra recule ;
 *    sans `retrieval`, la sonde pulse en attente (porte d'attente, 15 s au plus, puis état d'erreur) ;
 * 3. shock : une onde part de la sonde et colore chaque étoile selon sa distance réelle ;
 * 4. ignite : les K étoiles du top s'allument une à une par distance croissante (0,12 s), étiquettes ;
 * 5. threads : fils de la sonde aux K étoiles (tracés en ressort) ;
 * 6. capsule : les fils refluent en une capsule (le prompt) qui éclot en ressort et rejoint le prisme ;
 * 7. answer : le prisme s'illumine ; les fils restent en filigrane pour relier les citations aux étoiles.
 *
 * Règle des 800 ms : la réponse HTML ne dépend jamais de la séquence (ui/chat.js écrit seul). Quand
 * `retrieval` arrive alors que la sonde vole encore, la timeline accélère pour que l'onde parte au plus
 * 800 ms après (catchUpScale) ; le premier morceau de réponse accélère de même la fin de la séquence.
 * Immersion (cameraRig.immersion) : de « shock » à « threads », la caméra se rapproche (l'onde, l'allumage
 * et les fils remplissent la zone de la scène), puis revient pendant la capsule.
 * Ressorts : courbes de matter.js (springEase) pour la sonde, les fils et la capsule ; ressort propre de
 * ParticleImage pour les lettres (horloge de la timeline dans fx-lab : createMatterClock).
 * Variantes : mouvement réduit (pas de lettres en particules, de vol de caméra ni de trajet, couleurs
 * posées en 0,2 s, mêmes informations) ; mobile (≤ 819 px : plus courte, caméra plus reculée, sonde au-dessus du prisme) ; basse (pas d'étiquettes 3D,
 * fils simplifiés : géré par les objets).
 *
 * Critères d'acceptation (THE_PLAN §6 M5) :
 * - distances affichées = valeurs du serveur (le HTML et les étiquettes 3D lisent `retrieval`) ;
 * - les K étoiles allumées sont exactement les sources listées en HTML (setHits sur les sources finales) ;
 * - aria-live par phrase : affaire de ui/chat.js, la séquence ne touche pas à la réponse ;
 * - nouvelle question pendant une réponse : timeline tuée par le régisseur, aucune animation fantôme ;
 * - question multi-documents : les étoiles du top sont prises dans toutes les constellations.
 */
import { Vector3 } from 'three';
import { fibonacciSphere } from '../objects/particle-grid.js';
import { letterRect, typesetQuestion } from '../objects/page-source.js';
import { SPRING_PRESETS } from '../world/spring.js';
import { screenToWorld } from '../world/screen.js';
import { EASES, gsap } from './gsap.js';
import {
  addGate,
  applyPose,
  arcControl,
  bezierPoint,
  cameraTween,
  capturePose,
  immerseTween,
  isNotFound,
  probeRestPoint,
  questionPose,
  stationPose,
  topTargets,
} from './helpers.js';
import { createMatterClock, springEase, SPRINGS } from './matter.js';
import { catchUpScale, INFO_BUDGET, m05Timings, rankTop, RETRIEVAL_TIMEOUT_MS } from './timing.js';

export const meta = Object.freeze({
  id: 'm05',
  titre: 'Question',
  palier: 2,
  labels: ['condense', 'travel', 'shock', 'ignite', 'threads', 'capsule', 'answer'],
  station: 'chat',
  fixtures: ['retrieval'],
});

/** Profondeur (devant la caméra) du plan où naissent les particules de la sonde. */
const CONDENSE_DEPTH = 4.5;
/** Rattrapage de la fin de séquence quand la réponse commence à s'écrire. */
const ANSWER_BUDGET = 1.6;
/** Opacité des fils et de la sonde une fois la réponse partie (liens citation et étoile). */
const RESIDUAL = 0.35;
/** Taille des lettres dans le canvas de la question (finesse des particules). */
const LETTER_FONT = 72;
/** Particules par pixel CSS de largeur de texte (environ 1,5 px par particule). */
const LETTER_PITCH = 1.5;
/** Rayon du globe où les lettres se condensent (unités du monde, à la profondeur du plan). */
const LETTER_GLOBE = 0.15;
/** Délai maximal de la mise en lettres (police déjà chargée : quelques millisecondes). */
const LETTERS_TIMEOUT_MS = 250;
const GLOBE_TILT = /** @type {[number, number]} */ ([0.32, 0.38]);
const TRAVEL = springEase(SPRINGS.travel);
const POP = springEase(SPRINGS.pop);

/**
 * Lettres de la question rendues avant la timeline (police du site), 250 ms au plus ; `retrieval` reçu
 * pendant ce temps est gardé pour build().
 * @param {SequenceContext} ctx
 */
export async function prepare(ctx) {
  const early = { retrieval: null };
  ctx.state = { ...(ctx.state ?? {}), early, letters: null };
  // Avant la timeline : la condensation n'a pas commencé (M7 attendra qu'elle soit finie).
  const condense = m05Timings(ctx.variant, 0).durations.condense;
  const askedAt = performance.now();
  ctx.controls.condenseLeft = () => Math.max(0, condense + 0.05 - (performance.now() - askedAt) / 1000);
  if (!ctx.data.retrieval) {
    ctx.listen('retrieval', (detail) => {
      early.retrieval ??= detail;
    });
  }
  const text = cleanQuestion(ctx.data.question);
  if (ctx.variant.reduced || !text || typeof document === 'undefined') return;
  const box = textBox(ctx);
  const scale = box.fontSize / LETTER_FONT;
  const job = typesetQuestion(text, {
    fontSize: LETTER_FONT,
    maxWidth: Math.max(200, box.width / scale),
    maxLines: 3,
  }).catch(() => null);
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), LETTERS_TIMEOUT_MS));
  const canvas = await Promise.race([job, timeout]);
  if (canvas) ctx.state.letters = { canvas, box };
}

/**
 * @typedef {import('./director.js').SequenceContext} SequenceContext
 */

/**
 * @param {SequenceContext} ctx data : {question, fieldRect?, retrieval?}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant, data } = ctx;
  const { galaxy, prism, cameraRig: rig } = world;
  const probe = world.probe;
  const threads = world.threads;
  const labels = world.labels;
  const capsule = world.capsule;
  const tl = gsap.timeline({ paused: true });
  const T0 = m05Timings(variant, 0);
  const t0 = T0.labels;
  const d = T0.durations;

  // État initial : rien ne reste de la question précédente.
  threads.clear();
  labels.clear();
  capsule.reset();
  if ('thresholdRing' in world.lazyObjects()) world.thresholdRing.reset();
  probe.reset();
  galaxy.clearHits();
  const letters = world.particleText;
  gsap.killTweensOf(letters);
  letters.reset();
  const clock = createMatterClock(tl, [letters], { deterministic: Boolean(data.deterministic) });
  const prepared = ctx.state?.letters ?? null;
  const early = ctx.state?.early ?? { retrieval: null };

  const state = {
    /** @type {any} */
    retrieval: null,
    appended: false,
    finished: false,
    firstAnswer: false,
    /** @type {number[]} rangs (chunk_id) donnés à la galaxie */
    hits: [],
    extent: 20,
    /** @type {Vector3} point de condensation (centre de la copie de la question) */
    start: new Vector3(),
  };

  const startPose = capturePose(rig);
  const home = stationPose(rig);
  // Recul de la caméra pendant le vol de la sonde (plus fort sur écran étroit) ; en mouvement réduit, la
  // pose est prise d'un coup, sans trajet. Elle reste jusqu'à la navigation suivante : les étoiles du top
  // restent visibles pour le survol des citations.
  const wide = questionPose(home, variant.mobile ? 1.7 : 1.35);
  const camera = !variant.reduced;
  const snapCamera = variant.reduced;
  const rest = probeRestPoint(home, { mobile: variant.mobile });
  const rect = data.fieldRect ?? defaultFieldRect(world.viewport);
  const ctrl = new Vector3();

  // --- condense ---
  tl.addLabel('condense', t0.condense);
  tl.call(
    () => {
      prism.setState('thinking');
      if (camera || snapCamera) rig.stop();
      if (snapCamera) applyPose(rig, startPose, wide, 1);
      if (variant.reduced) {
        probe.showAt(rest);
        probe.opacity = 0;
        state.start.copy(rest);
      } else if (prepared) {
        // Relais : les lettres se condensent en globe au centre du texte, la sonde y naîtra.
        probe.showAt(state.start);
        probe.opacity = 0;
      } else {
        probe.condenseFrom(rect, { depth: CONDENSE_DEPTH, duration: 0 });
        probe.condense = 0;
        state.start.copy(probe.center);
      }
    },
    undefined,
    t0.condense,
  );
  if (variant.reduced) {
    tl.fromTo(
      probe,
      { opacity: 0 },
      { opacity: 1, duration: d.condense, ease: 'none', immediateRender: false },
      0,
    );
  } else if (prepared) {
    condenseLetters(tl, ctx, { clock, letters, prepared, state, duration: d.condense });
  } else {
    tl.fromTo(
      probe,
      { condense: 0 },
      { condense: 1, duration: d.condense, ease: EASES.prismOut, immediateRender: false },
      t0.condense,
    );
  }

  // --- travel ---
  tl.addLabel('travel', t0.travel);
  if (!variant.reduced) tl.call(() => ctx.sound('probe'), undefined, t0.travel);
  if (!variant.reduced) {
    const travel = { k: 0 };
    tl.fromTo(
      travel,
      { k: 0 },
      {
        k: 1,
        duration: d.travel,
        ease: TRAVEL.ease,
        immediateRender: false,
        onStart: () => arcControl(state.start, rest, 0.25, ctrl),
        onUpdate: () => bezierPoint(probe.center, state.start, ctrl, rest, travel.k),
      },
      t0.travel,
    );
  }
  if (camera)
    cameraTween(tl, rig, startPose, wide, { at: t0.condense, duration: d.condense + d.travel + 0.4 });

  // --- attente de retrieval ---
  const gate = addGate(tl, t0.shock, {
    isOpen: () => state.appended,
    onWait: () => probe.setWaiting(true),
  });
  // Marge après la porte : la timeline n'est jamais « terminée » avant l'arrivée des données.
  tl.to({}, { duration: 1 }, t0.shock);

  /** Ajoute les étapes qui dépendent de retrieval (au moment où il arrive, ou tout de suite dans fx-lab). */
  function append(retrieval) {
    if (state.appended || state.finished) return;
    state.retrieval = retrieval;
    // « Introuvable » : le régisseur passe la main à M7 (pas d'allumage, pas de fils).
    if (isNotFound(retrieval)) {
      ctx.controls.notFound?.(retrieval);
      return;
    }
    state.appended = true;
    const { ranked } = rankTop(retrieval?.top);
    const items = topTargets(galaxy, ranked);
    const T = m05Timings(variant, items.length);
    appendPhase2(tl, ctx, { T, ranked, items, retrieval, state, rest });
    // Règle des 800 ms : l'onde part au plus 800 ms après l'arrivée de retrieval.
    const now = tl.time();
    if (!gate.waiting && now < T.labels.shock) tl.timeScale(catchUpScale(T.labels.shock - now, INFO_BUDGET));
    gate.open();
  }

  /** Premier morceau de réponse (ou réponse complète) : la fin de séquence rattrape la réponse HTML. */
  function onAnswer() {
    if (state.firstAnswer || !state.appended) return;
    state.firstAnswer = true;
    const answerAt = tl.labels.answer;
    const now = tl.time();
    if (Number.isFinite(answerAt) && now < answerAt && !tl.paused()) {
      tl.timeScale(Math.max(tl.timeScale(), catchUpScale(answerAt - now, ANSWER_BUDGET, 3)));
    }
  }

  /** Sources finales (done) : la galaxie allume exactement celles listées en HTML. */
  function onDone(detail) {
    onAnswer();
    if (!state.appended) return;
    const ids = syncFinalSources(world, detail, {
      report: ctx.report,
      threshold: Number(state.retrieval?.threshold),
      current: state.hits,
    });
    if (ids) state.hits = ids;
  }

  ctx.controls.fail = () => {
    state.finished = true;
    tl.pause();
    probe.setWaiting(false);
    probe.fadeOut(0.5);
    letters.reset();
    threads.fadeOut(0.3);
    labels.fadeOut(0.3);
    capsule.reset();
    prism.setState('idle');
    prism.glow = 0;
  };
  ctx.controls.isWaiting = () => gate.waiting;
  // Introuvable : le régisseur passe à M7 quand les lettres ont fini de se condenser en sonde.
  ctx.controls.condenseLeft = () =>
    prepared && !variant.reduced ? Math.max(0, t0.travel + 0.05 - tl.time()) : 0;

  if (data.retrieval) {
    append(data.retrieval);
  } else if (early.retrieval) {
    append(early.retrieval);
  } else {
    ctx.bus
      .once('retrieval', { timeout: RETRIEVAL_TIMEOUT_MS, signal: ctx.signal })
      .then(append)
      .catch((error) => {
        if (error?.name !== 'AbortError') ctx.controls.fail?.();
      });
  }
  clock.finalize(Math.max(tl.duration(), d.condense + 0.2));
  ctx.listen('token', onAnswer);
  ctx.listen('answer-done', onDone);
  ctx.state = state;
  return tl;
}

/**
 * Étapes après retrieval : onde, allumage, fils, capsule, réponse.
 * @param {gsap.core.Timeline} tl
 * @param {SequenceContext} ctx
 * @param {any} p
 */
function appendPhase2(tl, ctx, { T, ranked, items, retrieval, state, rest }) {
  const { world, variant } = ctx;
  const { galaxy, prism } = world;
  const { probe, threads, labels, capsule } = world;
  const L = T.labels;
  const d = T.durations;
  const k = items.length;
  const threshold = Number(retrieval?.threshold);
  const rig = world.cameraRig;

  // --- shock ---
  tl.addLabel('shock', L.shock);
  tl.call(
    () => {
      tl.timeScale(1);
      probe.setWaiting(false);
      if (variant.reduced) probe.center.copy(rest);
      const result = galaxy.setRetrieval(retrieval);
      state.hits = ranked.map((t) => t.chunk_id);
      ctx.report('hits', {
        hits: state.hits,
        lit: state.hits.filter((id) => !result.missing.includes(id)),
      });
      galaxy.ignite = 0;
      galaxy.setShockOrigin(probe.center);
      state.extent = galaxy.shockExtent(probe.center);
      galaxy.shockWidth = 1.6;
      if (variant.reduced) {
        galaxy.shockRadius = state.extent;
        galaxy.shockGlow = 0;
      } else {
        galaxy.field = 1;
        galaxy.shockRadius = 0;
      }
      labels.setLabels(
        items.map((t) => ({ position: t.local, distance: t.distance, chunkId: t.chunkId })),
        { space: galaxy.object3d, threshold },
      );
      labels.reveal = 0;
      if (!variant.reduced) ctx.sound('shock');
    },
    undefined,
    L.shock,
  );
  // Temps fort (immersion) : de l'onde jusqu'aux fils ; retour pendant la capsule.
  const reduced = variant.reduced;
  immerseTween(tl, rig, true, { at: L.shock, duration: clamp(L.threads - L.shock, 0.6, 1.4), reduced });
  immerseTween(tl, rig, false, {
    at: L.capsule,
    duration: clamp(L.answer - L.capsule + d.settle * 0.5, 0.6, 1.2),
    reduced,
  });
  if (variant.reduced) {
    tl.fromTo(
      galaxy,
      { field: 0 },
      { field: 1, duration: d.shock, ease: 'none', immediateRender: false },
      L.shock,
    );
  } else {
    tl.fromTo(
      galaxy,
      { shockRadius: 0 },
      { shockRadius: () => state.extent, duration: d.shock, ease: 'power1.out', immediateRender: false },
      L.shock,
    );
    tl.fromTo(
      galaxy,
      { shockGlow: 1 },
      { shockGlow: 0, duration: d.shock, ease: 'power2.in', immediateRender: false },
      L.shock,
    );
  }

  // --- ignite ---
  tl.addLabel('ignite', L.ignite);
  if (k > 0) {
    const span = variant.reduced ? d.igniteEach : d.stagger * k;
    const ease = 'none';
    tl.fromTo(galaxy, { ignite: 0 }, { ignite: k, duration: span, ease, immediateRender: false }, L.ignite);
    tl.fromTo(labels, { reveal: 0 }, { reveal: k, duration: span, ease, immediateRender: false }, L.ignite);
    // Un cliquetis par étoile (une seule fois si le top est grand ou en mouvement réduit).
    const chimes = variant.reduced || k > 8 ? 1 : k;
    for (let i = 0; i < chimes; i++) {
      tl.call(
        () => ctx.sound('ignite', { rate: 0.9 + 0.05 * i, volume: 0.6 }),
        undefined,
        L.ignite + i * d.stagger,
      );
    }
  }

  // --- threads ---
  tl.addLabel('threads', L.threads);
  if (k > 0) {
    tl.call(
      () => {
        threads.setStrands(
          probe.center,
          items.map((t) => t.local),
          { space: galaxy.object3d, types: items.map((t) => t.type) },
        );
        if (variant.reduced) for (let i = 0; i < k; i++) threads.setProgress(i, 1);
      },
      undefined,
      L.threads,
    );
    if (variant.reduced) {
      tl.fromTo(
        threads,
        { opacity: 0 },
        { opacity: 1, duration: d.draw, ease: 'none', immediateRender: false },
        L.threads,
      );
    } else {
      items.forEach((_, i) => {
        const strand = { p: 0 };
        tl.fromTo(
          strand,
          { p: 0 },
          {
            p: 1,
            duration: d.draw,
            ease: POP.ease,
            immediateRender: false,
            // Le ressort dépasse un peu : le fil s'arrête à l'étoile (pas au-delà).
            onUpdate: () => threads.setProgress(i, Math.min(1, strand.p)),
          },
          L.threads + i * d.drawStagger,
        );
      });
    }
  }

  // --- capsule ---
  tl.addLabel('capsule', L.capsule);
  if (!variant.reduced) {
    const prismPoint = new Vector3();
    const from = new Vector3();
    if (k > 0) {
      tl.fromTo(
        threads,
        { retract: 0 },
        { retract: 1, duration: d.retract, ease: 'power2.in', immediateRender: false },
        L.capsule,
      );
    }
    const showAt = L.capsule + d.retract * 0.5;
    tl.call(
      () => {
        world.prism.object3d.getWorldPosition(prismPoint);
        from.copy(probe.center);
        capsule.show(from, 0);
        // Trajet porté par la capsule : `travel` la place sur l'arc et l'oriente selon la tangente.
        capsule.setPath(from, prismPoint, { arc: 0.2 });
        capsule.scale = 0.2;
        capsule.opacity = 0;
        capsule.glow = 1;
      },
      undefined,
      showAt,
    );
    tl.fromTo(
      capsule,
      { opacity: 0, scale: 0.2 },
      { opacity: 1, scale: 1, duration: d.capsuleShow + 0.1, ease: POP.ease, immediateRender: false },
      showAt,
    );
    tl.to(capsule, { glow: 0.6, duration: d.capsuleShow + 0.2, ease: 'power1.out' }, showAt);
    tl.fromTo(
      capsule,
      { travel: 0 },
      { travel: 1, duration: d.capsuleMove, ease: TRAVEL.ease, immediateRender: false },
      showAt + d.capsuleShow * 0.5,
    );
    // Absorption : un seul éclat (≤ 3 flashs par seconde avec l'impulsion du prisme qui suit).
    tl.to(capsule, { glow: 1.8, duration: d.absorb * 0.4, ease: 'power2.out' }, T.absorbAt);
    tl.to(capsule, { scale: 0.05, opacity: 0, duration: d.absorb, ease: 'power2.in' }, T.absorbAt);
    tl.call(() => prism.pulse(0.5), undefined, T.absorbAt + d.absorb * 0.6);
  }

  // --- answer ---
  tl.addLabel('answer', L.answer);
  tl.call(
    () => {
      tl.timeScale(1);
      prism.setState('answer');
      prism.pulse(variant.reduced ? 0.3 : 0.6);
      ctx.sound('recompose', { volume: variant.reduced ? 0.5 : 0.8 });
    },
    undefined,
    L.answer,
  );
  tl.to(prism, { glow: 0.25, duration: d.settle, ease: 'power1.out' }, L.answer);
  if (k > 0) {
    if (!variant.reduced) {
      tl.to(threads, { retract: 0, duration: d.settle, ease: 'power1.out' }, L.answer);
    }
    tl.to(threads, { opacity: RESIDUAL, duration: d.settle, ease: 'power1.out' }, L.answer);
  }
  tl.to(probe, { opacity: RESIDUAL, duration: d.settle, ease: 'power1.out' }, L.answer);
  if (Number.isFinite(T.end)) tl.to({}, { duration: 0.001 }, T.end);
}

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** @param {unknown} question */
function cleanQuestion(question) {
  return String(question ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

/**
 * Boîte du texte du champ (pixels CSS) et taille de sa police : rembourrage et bordure retirés du
 * rectangle du champ ; sans champ (fx-lab), rectangle par défaut.
 * @param {SequenceContext} ctx
 * @returns {{left: number, top: number, width: number, height: number, fontSize: number}}
 */
function textBox(ctx) {
  const rect = ctx.data.fieldRect ?? defaultFieldRect(ctx.world.viewport);
  const field = ctx.data.field;
  let fontSize = 16;
  let padX = 12;
  let padY = 10;
  if (field instanceof HTMLElement) {
    const cs = getComputedStyle(field);
    fontSize = parseFloat(cs.fontSize) || fontSize;
    padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0);
    padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0);
  } else {
    fontSize = Math.max(16, Math.min(22, rect.height * 0.36));
  }
  return {
    left: rect.left + padX,
    top: rect.top + padY,
    width: Math.max(40, rect.width - padX * 2),
    height: Math.max(fontSize, rect.height - padY * 2),
    fontSize,
  };
}

/**
 * Condensation des lettres : la question en particules (une lettre = des dizaines de grains) posée sur le
 * texte du champ, qui se condense en ressort en un petit globe ; la sonde naît dans le globe et prend le
 * relais (fondu croisé) avant de partir.
 * @param {gsap.core.Timeline} tl
 * @param {SequenceContext} ctx
 * @param {{clock: import('./matter.js').MatterClock, letters: any, prepared: {canvas: HTMLCanvasElement,
 *   box: ReturnType<typeof textBox>}, state: any, duration: number}} options
 */
function condenseLetters(tl, ctx, { clock, letters, prepared, state, duration }) {
  const { world } = ctx;
  const { canvas, box } = prepared;
  const scale = box.fontSize / LETTER_FONT;
  const rect = letterRect(
    { left: box.left, top: box.top, width: canvas.width * scale, height: canvas.height * scale },
    box.fontSize,
  );
  // letterRect ajoute la marge du canvas : le canvas mesure déjà texte + marge, on la retire d'abord.
  const pad = box.fontSize * 0.35;
  rect.width -= pad * 2;
  rect.height -= pad * 2;
  screenToWorld(
    world.camera,
    world.viewport,
    rect.left + rect.width / 2,
    rect.top + rect.height / 2,
    CONDENSE_DEPTH,
    state.start,
  );
  const probe = world.probe;
  clock.at(0, () => {
    letters.setSource(canvas, { columns: Math.round(rect.width / LETTER_PITCH), skipBlank: true });
    letters.placeOnScreen(rect, CONDENSE_DEPTH);
    letters.setTargets(
      fibonacciSphere(letters.count, {
        radius: LETTER_GLOBE,
        center: state.start.toArray(),
        tilt: GLOBE_TILT,
      }),
      { size: 1.1, glow: 1, gain: 0.3, wobble: 0.014 },
    );
    letters.setWave({ origin: [0, 0.5], spread: 0.32, jitter: 0.3 });
    letters.opacity = 1;
  });
  clock.at(0.04, () => void letters.formTargets(SPRING_PRESETS.snappy));
  // Relais : la sonde s'allume dans le globe pendant que les lettres s'y éteignent.
  const relay = duration * 0.62;
  tl.fromTo(
    probe,
    { opacity: 0 },
    { opacity: 1, duration: duration - relay, ease: 'power1.out', immediateRender: false },
    relay,
  );
  tl.to(letters, { opacity: 0, duration: duration - relay, ease: 'power1.in' }, relay);
  clock.at(duration + 0.02, () => letters.reset());
}

/**
 * Rectangle du champ par défaut (fx-lab) : bas de l'écran, au centre.
 * @param {{left: number, top: number, width: number, height: number}} v
 */
export function defaultFieldRect(v) {
  const width = Math.min(640, v.width * 0.6);
  return { left: v.left + (v.width - width) / 2, top: v.top + v.height * 0.8, width, height: 56 };
}

/**
 * Sources finales (événement done) : si elles diffèrent du top de retrieval, la galaxie allume exactement
 * celles listées en HTML (ui/chat.js affiche `sources` quand il y en a), avec leurs étiquettes.
 * @param {import('../world/World.js').World} world
 * @param {any} detail
 * @param {{report?: (name: string, detail: any) => void, threshold?: number, current?: number[]}} [options]
 * @returns {number[] | null} rangs posés, ou null si rien n'a changé
 */
export function syncFinalSources(world, detail, { report, threshold, current = world.galaxy.hits } = {}) {
  const sources = Array.isArray(detail?.sources) ? detail.sources : [];
  if (sources.length === 0) return null;
  const { ranked } = rankTop(sources);
  const ids = ranked.map((s) => s.chunk_id);
  if (ids.join(',') === current.join(',')) return null;
  const { galaxy } = world;
  galaxy.setHits(ids);
  galaxy.ignite = ranked.length;
  const items = topTargets(galaxy, ranked);
  world.labels.setLabels(
    items.map((t) => ({ position: t.local, distance: t.distance, chunkId: t.chunkId })),
    { space: galaxy.object3d, threshold: Number.isFinite(threshold) ? threshold : galaxy.threshold },
  );
  report?.('hits', { hits: ids, lit: items.map((t) => t.chunkId) });
  return ids;
}
