/**
 * Régisseur des séquences (THE_PLAN §3.4, §6) : relie les événements tekkos:* de l'interface aux
 * séquences M2 à M10, qui pilotent le monde par ses API publiques (M1, l'ouverture, se joue avant le monde :
 * ui/opening.js).
 *
 * Palier 3 :
 * - M2 (récit de l'accueil) : sur la page d'accueil, la timeline de m02-recit.js est pilotée par le
 *   défilement (sequences/story.js) ; arrêtée à la navigation suivante ;
 * - M3 (plongée) : navigation htmx de la connexion vers le tableau de bord ; toute action de l'utilisateur
 *   (clic, touche, molette, toucher) la termine sur son état final ;
 * - étoiles d'exemple (sequences/sample.js) : jamais sur la page d'un utilisateur connecté.
 *
 * Chargé avec le monde (import dynamique par boot/world-loader.js après world-ready), jamais dans le JS de
 * l'interface ; absent en niveau repli (pas de monde) et dans fx-lab (qui joue les séquences lui-même).
 *
 * Règles :
 * - une seule chose spectaculaire à la fois : une nouvelle séquence arrête la précédente ;
 * - tout est interruptible : nouvelle question, navigation, Échap, changement de préférence de mouvement
 *   ou de largeur (gsap.matchMedia) ramènent un état stable ; aucune timeline ne survit à son arrêt ;
 * - les séquences ne retiennent jamais l'interface : l'HTML se met à jour seul, la 3D suit.
 *
 * Palier 4 :
 * - M8 (voix) sur tekkos:speak, M9 (panne) sur tekkos:incident, M10 (finale) sur tekkos:finale ; elles se
 *   posent sur l'état laissé par la question (une question en cours saute d'abord à son état final) ;
 * - carte (page « map ») : orbite libre et filtres côté monde (sequences/map-page.js) ; le mode carte est
 *   gardé tant qu'on reste sur la carte (retireObjects avec keep: ['map']).
 *
 * Liens citation et étoile (M5) : survol d'une puce [n] (tekkos:citation) : le fil n pulse et l'étoile
 * s'éclaire ; survol d'une étoile du top : la phrase citée et la source se surlignent ([data-star-hover]).
 */
import { emit, on, once } from '../bridge/events.js';
import { getQuality } from '../boot/quality.js';
import { gsap } from './gsap.js';
import { isNotFound, retireObjects } from './helpers.js';
import { SEQUENCES } from './index.js';
import { startDocumentsPreview } from './documents-preview.js';
import { chunkDocuments, startMapPage } from './map-page.js';
import { syncFinalSources } from './m05-question.js';
import { EMPTY_SAMPLE, sample } from './sample.js';
import { startStory } from './story.js';
import { chooseVariant, MOBILE_MAX_WIDTH } from './timing.js';

/** Objets à préparer (shaders compilés) en arrivant sur une page. */
const PAGE_OBJECTS = Object.freeze({
  home: ['paper', 'probe', 'threads', 'capsule'],
  chat: [
    'probe',
    'threads',
    'capsule',
    'labels',
    'thresholdRing',
    'fracture',
    'particleText',
    'particlePage',
  ],
  documents: ['particlePage'],
  map: ['logoStars', 'mapLabels'],
});
/** Séquences qui se posent sur l'état laissé par la précédente (pas de remise à zéro de la galaxie). */
const OVERLAYS = Object.freeze(['m08', 'm09', 'm10']);
/** Actions de l'utilisateur qui terminent M3 (le vol est décoratif). */
const INPUT_EVENTS = Object.freeze(['pointerdown', 'keydown', 'wheel', 'touchstart']);
/** Attente maximale de la fin de la condensation avant de passer à M7 (ms, règle des 800 ms). */
const INFO_DELAY_MS = 700;
/** Durée de la mise en avant d'une étoile après le survol d'une citation. */
const CITATION_HIGHLIGHT = 1.6;

/**
 * Contexte passé à build(ctx) d'une séquence.
 * @typedef {object} SequenceContext
 * @property {import('../world/World.js').World} world
 * @property {{on: typeof on, once: typeof once, emit: typeof emit}} bus
 * @property {import('./timing.js').Variant} variant
 * @property {string} quality
 * @property {any} data données de la séquence (événement déclencheur, ou fixtures dans fx-lab)
 * @property {boolean} lab fx-lab (temps déterministe, sauts aux étiquettes)
 * @property {HTMLElement | null} root #page
 * @property {AbortSignal} signal annulé à l'arrêt de la séquence
 * @property {boolean} started vrai une fois la timeline lancée
 * @property {Record<string, Function>} controls commandes exposées par la séquence (fail, close, abandon…)
 * @property {any} [state] état interne exposé (tests, debug)
 * @property {(fn: () => void) => void} cleanup nettoyage à l'arrêt de la séquence
 * @property {(fn: () => void) => void} keep nettoyage différé : à la séquence suivante du même genre ou à la navigation
 * @property {(name: string, handler: (detail: any) => void) => void} listen écoute du bus, retirée à l'arrêt
 * @property {(ms: number, fn: () => void) => void} timeout minuterie annulée à l'arrêt
 * @property {(animation: gsap.core.Animation) => gsap.core.Animation} track animation hors timeline, tuée à l'arrêt
 * @property {(name: string, detail: any) => void} report remontée vers le régisseur (hits)
 * @property {(name: string, options?: {volume?: number, rate?: number}) => void} sound son (tekkos:sound)
 */

/**
 * Crée le contexte d'une exécution de séquence et ses fonctions d'arrêt.
 * @param {{world: any, variant: any, data: any, lab?: boolean, root?: HTMLElement | null,
 *   report?: (name: string, detail: any) => void, silent?: () => boolean, keeps?: Array<() => void>}} options
 */
export function createRunContext({ world, variant, data, lab = false, root = null, report, silent, keeps }) {
  const controller = new AbortController();
  /** @type {Array<() => void>} */
  const cleanups = [];
  /** @type {gsap.core.Animation[]} */
  const tracked = [];
  /** @type {SequenceContext} */
  const ctx = {
    world,
    bus: { on, once, emit },
    variant,
    quality: world.quality,
    data: data ?? {},
    lab,
    root,
    signal: controller.signal,
    started: false,
    controls: {},
    cleanup: (fn) => cleanups.push(fn),
    keep: (fn) => (keeps ? keeps.push(fn) : cleanups.push(fn)),
    listen: (name, handler) => cleanups.push(on(name, handler)),
    timeout: (ms, fn) => {
      const timer = setTimeout(fn, ms);
      cleanups.push(() => clearTimeout(timer));
    },
    track: (animation) => {
      tracked.push(animation);
      return animation;
    },
    report: (name, detail) => report?.(name, detail),
    sound: (name, options = {}) => {
      if (silent?.()) return;
      emit('sound', { name, ...options });
    },
  };
  /** Arrête tout ce qui appartient à l'exécution (écouteurs, minuteries, animations hors timeline). */
  const dispose = () => {
    controller.abort();
    for (const animation of tracked.splice(0)) animation.kill();
    for (const fn of cleanups.splice(0)) {
      try {
        fn();
      } catch {
        // Un nettoyage qui échoue ne doit pas empêcher les suivants.
      }
    }
  };
  return { ctx, dispose };
}

/**
 * Lance une séquence : contexte, préparation éventuelle, timeline.
 * @param {{id: string, world: any, data: any, variant: any, lab?: boolean, root?: HTMLElement | null,
 *   report?: (name: string, detail: any) => void, silent?: () => boolean, keeps?: Array<() => void>,
 *   keep?: string[], onEnd?: (reason: 'complete' | 'finished' | 'stopped') => void}} options
 *   onEnd : fin de l'exécution (timeline terminée, état final forcé, ou arrêt) ;
 *   keep : objets laissés en place à l'arrêt (retireObjects ; 'map' sur la page carte)
 */
export function createRun({
  id,
  world,
  data,
  variant,
  lab = false,
  root = null,
  report,
  silent,
  keeps,
  keep = [],
  onEnd,
}) {
  const sequence = SEQUENCES[id];
  if (!sequence) throw new Error(`Séquence inconnue : ${id}`);
  const { ctx, dispose } = createRunContext({ world, variant, data, lab, root, report, silent, keeps });
  /** @type {gsap.core.Timeline | null} */
  let tl = null;
  let stopped = false;
  const run = {
    id,
    ctx,
    get timeline() {
      return tl;
    },
    get stopped() {
      return stopped;
    },
    /**
     * Construit la timeline (après prepare si la séquence en a un). Renvoie un objet et non la timeline :
     * une timeline GSAP est « thenable », une promesse qui la renverrait attendrait sa fin.
     * @returns {Promise<{timeline: gsap.core.Timeline | null}>}
     */
    async build() {
      if (sequence.prepare) await sequence.prepare(ctx);
      if (stopped) return { timeline: null };
      tl = sequence.build(ctx);
      return { timeline: tl };
    },
    /** Construit et joue. */
    async play() {
      const timeline = tl ?? (await run.build()).timeline;
      if (!timeline || stopped) return;
      ctx.started = true;
      if (onEnd) {
        const previous = timeline.eventCallback('onComplete');
        timeline.eventCallback('onComplete', (...args) => {
          previous?.(...args);
          onEnd('complete');
        });
      }
      timeline.play();
    },
    /**
     * Arrête la séquence. reset : 'none' (état laissé tel quel, pour une séquence qui prend le relais),
     * 'soft' (fondus courts des objets), 'hard' (remise à zéro immédiate).
     * abandon : la séquence rend ce qu'elle a emprunté (page de la source, pose de la caméra).
     * @param {{reset?: 'none' | 'soft' | 'hard', abandon?: boolean}} [options]
     */
    stop({ reset = 'soft', abandon = true } = {}) {
      if (stopped) return;
      stopped = true;
      tl?.kill();
      if (abandon) ctx.controls.abandon?.();
      dispose();
      if (reset !== 'none') retireObjects(world, { soft: reset === 'soft', keep });
      onEnd?.('stopped');
    },
    /** Saute à la fin (état stable final) sans attendre les données manquantes, puis libère la timeline. */
    finish() {
      if (stopped || !tl) return;
      if (ctx.controls.isWaiting?.()) {
        run.stop({ reset: 'soft' });
        return;
      }
      ctx.controls.close?.();
      tl.progress(1);
      ctx.controls.finishStable?.();
      stopped = true;
      tl.kill();
      dispose();
      onEnd?.('finished');
    },
  };
  return run;
}

/**
 * Régisseur de la page réelle.
 * @param {import('../world/World.js').World} world
 * @returns {{dispose: () => void, current: () => any}}
 */
export function createDirector(world) {
  const html = document.documentElement;
  const local = html.dataset.env === 'local';
  /** @type {ReturnType<typeof createRun> | null} */
  let current = null;
  /** Nettoyages différés (compteur de M4…) : à la navigation ou au dépôt suivant. */
  const keeps = [];
  /** Derniers passages connus (retrieval, done, notfound), pour M6. */
  const known = new Map();
  /** @type {any} */
  let lastRetrieval = null;
  /** Passage vers document (galaxy_data.php), pour le clic sur une étoile de la carte. */
  let chunkDocs = new Map();
  /** @type {(() => void) | null} arrêt de la carte côté monde */
  let stopMap = null;
  /** Passages à M7 en attente de la fin de la condensation (séquence M5 vers données). */
  const handoffs = new WeakMap();
  /** @type {(() => void) | null} arrêt de l'aperçu de la page Documents */
  let stopPreview = null;
  /** Point de dépôt du dernier glisser-déposer (pour placer la feuille de M4 sous le curseur). */
  let lastDrop = { x: 0, y: 0, at: -Infinity };
  /** @type {gsap.core.Tween | null} */
  let citationTimer = null;
  let hoverChunk = null;
  let pointer = null;
  const media = { reduce: false, mobile: false };

  const root = () => document.getElementById('page');
  const page = () => root()?.dataset.page ?? null;
  const canPlay = () =>
    world.ready &&
    !world.disposed &&
    !world.contextLost &&
    getQuality() !== 'repli' &&
    html.dataset.world === 'ready';
  const variant = () =>
    chooseVariant({
      reduced: world.reducedMotion || media.reduce,
      width: window.innerWidth,
      quality: world.quality,
    });

  /**
   * Séquence en cours, lisible par les tests de bout en bout (local seulement) : html[data-sequence] et
   * html[data-sequence-state] (running, complete, finished, stopped).
   * @param {string} id
   * @param {string} stateName
   */
  const mark = (id, stateName) => {
    if (!local) return;
    html.dataset.sequence = id;
    html.dataset.sequenceState = stateName;
  };

  const flushKeeps = () => {
    for (const fn of keeps.splice(0)) fn();
  };

  /** @param {string} name @param {any} detail */
  const report = (name, detail) => {
    if (name !== 'hits' || !local) return;
    // Lecture par les tests de bout en bout, en local seulement (data-env="local" posé par le gabarit).
    html.dataset.hits = detail.hits.join(',');
    html.dataset.hitsLit = detail.lit.join(',');
  };

  /**
   * @param {string} id
   * @param {any} data
   * @param {{handoff?: boolean}} [options] handoff : la séquence précédente laisse ses objets en place
   */
  function play(id, data, { handoff = false } = {}) {
    if (!canPlay()) return null;
    const previous = current;
    // Source après source : le retour ramène à la pose d'avant la première (pas d'une étoile à l'autre).
    if (id === 'm06' && previous?.id === 'm06' && !previous.stopped && previous.ctx.state) {
      data = { ...data, back: previous.ctx.state.back, bloom: previous.ctx.state.bloom };
      previous.stop({ reset: 'none', abandon: false });
    } else if (id === 'm10' && previous?.id === 'm10') {
      // Finale relancée : les étoiles repartent d'où elles sont (pas de saut).
      previous.stop({ reset: 'none', abandon: false });
    } else {
      previous?.stop({ reset: handoff ? 'none' : 'soft' });
    }
    if (id === 'm04') flushKeeps();
    const run = createRun({
      id,
      world,
      data,
      variant: variant(),
      root: root(),
      report,
      keeps,
      keep: page() === 'map' ? ['map'] : [],
      onEnd: (reason) => mark(id, reason),
    });
    current = run;
    mark(id, 'running');
    if (id === 'm05') {
      run.ctx.controls.notFound = (retrieval) => {
        if (current === run) handToNotFound(run, { retrieval, continued: true });
      };
    }
    run.play().catch(() => {
      // Échec de préparation (page PDF…) : l'HTML a déjà l'information, rien à rattraper.
      if (current === run) run.stop({ reset: 'soft' });
    });
    return run;
  }

  /**
   * « Introuvable » pendant la question : M7 prend la suite de la sonde, une fois les lettres condensées
   * (0,6 s au plus après l'envoi ; l'HTML affiche déjà le message).
   * @param {ReturnType<typeof createRun>} run séquence M5 en cours
   * @param {any} data
   */
  function handToNotFound(run, data) {
    const left = Number(run.ctx.controls.condenseLeft?.() ?? 0);
    // Données les plus complètes reçues pendant l'attente (retrieval, puis notfound).
    const pending = handoffs.get(run) ?? {};
    Object.assign(pending, data);
    const go = () => {
      handoffs.delete(run);
      if (current === run && !run.stopped) play('m07', pending, { handoff: true });
    };
    if (!(left > 0.02)) {
      go();
      return;
    }
    if (handoffs.has(run)) return;
    handoffs.set(run, pending);
    setTimeout(go, Math.min(INFO_DELAY_MS, left * 1000));
  }

  /** Termine la séquence en cours sur son état final stable. */
  function finishCurrent() {
    if (!current || current.stopped) return;
    current.finish();
  }

  /**
   * Séquence posée sur la précédente (M8, M9, M10) : une question en cours saute à son état final (une
   * seule chose spectaculaire), sa galaxie allumée reste en place.
   * @param {string} id
   * @param {any} data
   */
  function playOver(id, data) {
    if (current && !current.stopped && current.id === 'm05') finishCurrent();
    return play(id, data, { handoff: OVERLAYS.includes(id) });
  }

  const offs = [
    on('ask', ({ question } = {}) => {
      delete html.dataset.hits;
      delete html.dataset.hitsLit;
      lastRetrieval = null;
      const field = document.querySelector('[data-chat-form] textarea');
      const fieldRect = field instanceof HTMLElement ? field.getBoundingClientRect() : null;
      play('m05', {
        question: String(question ?? ''),
        field,
        fieldRect: fieldRect?.width ? fieldRect : null,
      });
    }),
    on('retrieval', (detail) => {
      lastRetrieval = detail;
      remember(detail);
      // Introuvable annoncé dès retrieval : M7 prend la suite de la sonde, sans attendre notfound.
      if (isNotFound(detail) && current?.id === 'm05' && !current.stopped) {
        handToNotFound(current, { retrieval: detail, continued: true });
      }
    }),
    on('answer-done', (detail) => {
      remember(detail);
      // Question finie avant la réponse (Échap) : la galaxie allume quand même les sources finales.
      if (current?.id === 'm05' && !current.stopped) return;
      if (world.galaxy.hits.length > 0 && !isNotFound(detail)) syncFinalSources(world, detail, { report });
    }),
    on('notfound', (detail) => {
      remember(detail);
      if (current?.id === 'm07' && !current.stopped) return;
      const continued = current?.id === 'm05' && !current.stopped;
      const data = { retrieval: lastRetrieval ?? detail, notfound: detail, continued };
      if (continued) handToNotFound(/** @type {any} */ (current), data);
      else play('m07', data);
    }),
    on('error', (detail) => {
      if (detail?.source !== 'chat' || current?.id !== 'm05' || current.stopped) return;
      current.ctx.controls.fail?.();
    }),
    on('citation', ({ n, chunk_id: chunkId } = {}) => {
      if (!world.galaxy.hits.includes(chunkId)) return;
      const created = world.lazyObjects();
      if ('threads' in created && world.threads.count > 0) {
        world.threads.pulse(n);
        world.threads.highlight(n);
      }
      world.galaxy.highlight(chunkId);
      citationTimer?.kill();
      citationTimer = gsap.delayedCall(CITATION_HIGHLIGHT, () => {
        citationTimer = null;
        if (hoverChunk === null) clearHighlight();
      });
    }),
    on('source-open', ({ chunk_id: chunkId } = {}) => {
      // Sans étoile (passages pas encore dans la galaxie), la page naît de l'orbe.
      const entry = known.get(Number(chunkId));
      if (!entry) return;
      // Une seule chose spectaculaire : la question en cours saute à son état final.
      if (current && current.id !== 'm06') finishCurrent();
      play('m06', { chunkId: Number(chunkId), entry }, { handoff: true });
    }),
    on('incident', (detail = {}) => {
      if (page() !== 'chat') return;
      playOver('m09', { incident: detail });
    }),
    on('speak', ({ text, rate } = {}) => {
      if (typeof text !== 'string' || text === '') return;
      playOver('m08', { text, rate, live: true });
    }),
    on('finale', () => {
      if (page() !== 'map' || !world.mapMode) return;
      playOver('m10', {});
    }),
    on('source-close', () => {
      if (current?.id === 'm06' && !current.stopped) current.ctx.controls.close?.();
    }),
    on('upload-start', (detail = {}) => {
      const point = performance.now() - lastDrop.at < 2000 ? { x: lastDrop.x, y: lastDrop.y } : undefined;
      // Le fichier choisi (File) : sa première page est rendue dans le navigateur, sans réseau.
      play('m04', { type: detail.type, point, file: detail.file, title: detail.title });
    }),
    on('ingested', (response) => {
      // Passages du nouveau document : l'aperçu de la page Documents part de ses étoiles.
      const docId = Number(response?.document?.id);
      if (Number.isFinite(docId) && Array.isArray(response?.chunks)) {
        for (const c of response.chunks) if (Number.isFinite(c?.chunk_id)) chunkDocs.set(c.chunk_id, docId);
      }
      if (current?.id === 'm04' && !current.stopped) return;
      // Dépôt sans séquence (monde prêt pendant l'envoi) : étoiles posées en place.
      if (canPlay() && Array.isArray(response?.chunks) && response?.document) {
        world.galaxy.addStars(response.chunks, response.document, { hidden: false });
      }
    }),
    on('navigate', ({ page: next, from } = {}) => {
      stopMap?.();
      stopMap = null;
      stopPreview?.();
      stopPreview = null;
      current?.stop({ reset: 'hard' });
      current = null;
      stopStory();
      flushKeeps();
      known.clear();
      lastRetrieval = null;
      clearHover();
      retireObjects(world, { soft: false, keep: next === 'map' ? ['map'] : [] });
      prepareFor(next);
      if (next === 'dashboard' && from === 'login') play('m03', {});
      else if (root()?.dataset.auth === '1' && sample.shown) {
        // Utilisateur connecté arrivé sans la plongée : l'exemple disparaît, les vraies étoiles suivront.
        world.galaxy.setData(EMPTY_SAMPLE);
        sample.shown = false;
      }
    }),
    on('galaxy', (data) => {
      // Données réelles (ou galaxie vide de la déconnexion) : plus aucune étoile d'exemple.
      sample.shown = false;
      chunkDocs = chunkDocuments(data);
    }),
  ];

  /** @param {any} detail */
  function remember(detail) {
    for (const list of [detail?.top, detail?.sources]) {
      if (!Array.isArray(list)) continue;
      for (const item of list)
        if (item && Number.isFinite(Number(item.chunk_id))) known.set(Number(item.chunk_id), item);
    }
  }

  /** @param {string | null | undefined} name */
  function prepareFor(name) {
    const names = PAGE_OBJECTS[/** @type {keyof typeof PAGE_OBJECTS} */ (name ?? '')];
    if (names && canPlay()) world.prepare(names).catch(() => {});
    if (name === 'home') startHome();
    if (name === 'map') startMap();
    if (name === 'documents' && canPlay()) {
      stopPreview?.();
      stopPreview = startDocumentsPreview(world, {
        busy: () => current?.id === 'm04' && !current.stopped,
        chunkDocs: () => chunkDocs,
        root,
      });
    }
  }

  // --- M10 : carte (orbite libre, filtres, centrage), la finale est une séquence (m10) ---

  function startMap() {
    stopMap?.();
    stopMap = null;
    if (!canPlay() || page() !== 'map' || root()?.dataset.auth !== '1') return;
    stopMap = startMapPage(world, { chunkDocs: () => chunkDocs });
  }

  // --- M2 : récit de l'accueil, piloté par le défilement ---

  /** @type {ReturnType<typeof createRun> | null} */
  let storyRun = null;
  /** @type {ReturnType<typeof startStory>} */
  let story = null;
  let storyToken = 0;

  function startHome() {
    stopStory();
    const pageRoot = root();
    if (!canPlay() || page() !== 'home' || !pageRoot?.querySelector('[data-home-story]')) return;
    // L'accueil des visiteurs seulement (index.php renvoie les connectés au tableau de bord).
    if (pageRoot.dataset.auth === '1') return;
    const token = ++storyToken;
    const wasSample = sample.shown;
    const run = createRun({ id: 'm02', world, data: {}, variant: variant(), root: pageRoot });
    storyRun = run;
    run
      .build()
      .then(({ timeline }) => {
        if (token !== storyToken || !timeline) return;
        // Première apparition des étoiles d'exemple : fondu (aucun saut depuis la galaxie vide).
        if (!wasSample) {
          run.ctx.track(
            gsap.fromTo(world.galaxy, { opacity: 0 }, { opacity: 1, duration: 0.8, ease: 'power1.out' }),
          );
        }
        story = startStory({ world, root: pageRoot, timeline });
        mark('m02', story ? story.mode() : 'stopped');
      })
      .catch(() => {
        if (token === storyToken) stopStory();
      });
  }

  function stopStory() {
    storyToken++;
    story?.stop();
    story = null;
    if (storyRun) {
      storyRun.stop({ reset: 'hard' });
      storyRun = null;
      world.galaxy.opacity = 1;
    }
  }

  // --- Interruptions ---

  /** @param {KeyboardEvent} event */
  const onKeydown = (event) => {
    if (event.key !== 'Escape' || !current || current.stopped) return;
    // M6 : le panneau HTML gère Échap et émet tekkos:source-close (retour de la caméra).
    if (current.id === 'm06') return;
    finishCurrent();
  };
  /** M3 : toute action de l'utilisateur termine la plongée sur son état final. */
  const onInput = () => {
    if (current?.id === 'm03' && !current.stopped) finishCurrent();
  };

  /** Bouton « Arrêter » du chat : le flux est annulé sans événement ; la sonde s'efface. */
  const onClick = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-chat-stop]') && current?.id === 'm05' && !current.stopped) {
      current.stop({ reset: 'soft' });
    }
  };
  /** @param {DragEvent} event */
  const onDrop = (event) => {
    lastDrop = { x: event.clientX, y: event.clientY, at: performance.now() };
  };

  // --- Survol d'une étoile du top : la citation et la source se surlignent ---

  /** @param {PointerEvent} event */
  const onPointerMove = (event) => {
    pointer = { x: event.clientX, y: event.clientY, target: event.target };
  };
  const offFrame = world.addFrameListener(() => {
    if (!pointer || page() !== 'chat' || world.galaxy.hits.length === 0) return;
    const { x, y, target } = pointer;
    pointer = null;
    const overContent =
      target instanceof Element &&
      Boolean(
        target.closest(
          'a, button, input, textarea, select, label, p, li, h1, h2, h3, h4, dialog, [data-dial]',
        ),
      );
    const v = world.viewport;
    const chunkId = overContent
      ? null
      : world.galaxy.pickHit(((x - v.left) / v.width) * 2 - 1, -(((y - v.top) / v.height) * 2 - 1));
    if (chunkId === hoverChunk) return;
    hoverChunk = chunkId;
    markHover(chunkId);
  });

  /** @param {number | null} chunkId */
  function markHover(chunkId) {
    for (const el of document.querySelectorAll('[data-star-hover]')) el.removeAttribute('data-star-hover');
    if (chunkId === null) {
      clearHighlight();
      return;
    }
    const n = world.galaxy.hits.indexOf(chunkId) + 1;
    for (const el of document.querySelectorAll(`[data-chunk-id="${chunkId}"]`)) {
      if (el.matches('[data-citation], [data-source]')) el.setAttribute('data-star-hover', '');
    }
    world.galaxy.highlight(chunkId);
    if ('threads' in world.lazyObjects() && n > 0) world.threads.highlight(n);
  }

  function clearHighlight() {
    world.galaxy.highlight(null);
    if ('threads' in world.lazyObjects()) world.threads.highlight(null);
  }

  function clearHover() {
    hoverChunk = null;
    pointer = null;
    citationTimer?.kill();
    citationTimer = null;
    for (const el of document.querySelectorAll('[data-star-hover]')) el.removeAttribute('data-star-hover');
  }

  // --- Préférences : mouvement réduit et largeur (gsap.matchMedia) ---

  const mm = gsap.matchMedia();
  mm.add(
    {
      reduce: '(prefers-reduced-motion: reduce)',
      motion: '(prefers-reduced-motion: no-preference)',
      mobile: `(max-width: ${MOBILE_MAX_WIDTH}px)`,
      desktop: `(min-width: ${MOBILE_MAX_WIDTH + 1}px)`,
    },
    (context) => {
      const conditions = /** @type {Record<string, boolean>} */ (context.conditions ?? {});
      const changed = conditions.reduce !== media.reduce || conditions.mobile !== media.mobile;
      media.reduce = Boolean(conditions.reduce);
      media.mobile = Boolean(conditions.mobile);
      // La variante ne correspond plus : la séquence en cours rejoint son état final, sans saut ultérieur.
      if (changed) finishCurrent();
    },
  );

  document.addEventListener('keydown', onKeydown);
  document.addEventListener('click', onClick);
  for (const type of INPUT_EVENTS) window.addEventListener(type, onInput, { capture: true, passive: true });
  window.addEventListener('drop', onDrop, { capture: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  prepareFor(page());

  return {
    current: () => current,
    dispose() {
      current?.stop({ reset: 'none' });
      current = null;
      stopMap?.();
      stopMap = null;
      stopPreview?.();
      stopPreview = null;
      if (world.mapMode && !world.disposed) world.exitMapMode();
      stopStory();
      flushKeeps();
      clearHover();
      for (const type of INPUT_EVENTS) window.removeEventListener(type, onInput, { capture: true });
      offs.forEach((off) => off());
      offFrame();
      mm.revert();
      document.removeEventListener('keydown', onKeydown);
      document.removeEventListener('click', onClick);
      window.removeEventListener('drop', onDrop, { capture: true });
      window.removeEventListener('pointermove', onPointerMove);
      delete html.dataset.hits;
      delete html.dataset.hitsLit;
      delete html.dataset.sequence;
      delete html.dataset.sequenceState;
    },
  };
}
