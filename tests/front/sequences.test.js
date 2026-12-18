/**
 * Séquences M4 à M10 : logique pure (variantes, horaires, rattrapage des 800 ms, ordre d'allumage, ratio des
 * particules, flashs) et timelines construites sur un monde de doublure (aucun WebGL) : étiquettes,
 * sauts aux étiquettes, annulation sans animation fantôme.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

// ScrollTrigger (enregistré par sequences/gsap.js) lit window.matchMedia, absent de jsdom.
vi.hoisted(() => {
  if (typeof window !== 'undefined' && !window.matchMedia) {
    window.matchMedia = (query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    });
  }
});
import { PerspectiveCamera, Vector3 } from 'three';
import { emit } from '../../front/src/bridge/events.js';
import { gsap } from '../../front/src/sequences/gsap.js';
import { createRun } from '../../front/src/sequences/director.js';
import { SEQUENCES } from '../../front/src/sequences/index.js';
import { isSequenceId, SEQUENCE_IDS } from '../../front/src/sequences/ids.js';
import {
  catchUpScale,
  chooseVariant,
  counterValue,
  igniteOrder,
  m04Timings,
  m05Timings,
  m06Timings,
  m07Timings,
  MAX_FLASHES_PER_SECOND,
  maxFlashesPerSecond,
  particleNote,
  rankTop,
  estimateWordTimes,
  limitBeats,
  m08Timings,
  m09Timings,
  m10Timings,
  wordSpans,
  FINALE_HOLD,
} from '../../front/src/sequences/timing.js';
import { retireObjects } from '../../front/src/sequences/helpers.js';
import { IMMERSE_ZOOM } from '../../front/src/world/camera-rig.js';
import { chunkDocuments } from '../../front/src/sequences/map-page.js';
import retrieval from '../../front/src/lab/fixtures/demo-retrieval.json';
import ingest from '../../front/src/lab/fixtures/demo-ingest.json';
import notfound from '../../front/src/lab/fixtures/demo-notfound.json';

const FULL = chooseVariant({ reduced: false, width: 1440, quality: 'haute' });
const MOBILE = chooseVariant({ reduced: false, width: 390, quality: 'basse' });
const REDUCED = chooseVariant({ reduced: true, width: 1440, quality: 'haute' });

describe('variantes', () => {
  it('choisit mouvement réduit, mobile ou complète', () => {
    expect(FULL).toMatchObject({ name: 'full', reduced: false, mobile: false, low: false });
    expect(MOBILE).toMatchObject({ name: 'mobile', mobile: true, low: true });
    expect(REDUCED.name).toBe('reduced');
    expect(chooseVariant({ reduced: true, width: 390 }).name).toBe('reduced');
    expect(chooseVariant({ width: 819 }).mobile).toBe(true);
    expect(chooseVariant({ width: 820 }).mobile).toBe(false);
  });
});

describe('règle des 800 ms', () => {
  it('accélère seulement quand l’étape est à plus de 800 ms', () => {
    expect(catchUpScale(0.5)).toBe(1);
    expect(catchUpScale(0.8)).toBe(1);
    expect(catchUpScale(1.6)).toBeCloseTo(2);
    expect(catchUpScale(-1)).toBe(1);
    expect(catchUpScale(100, 0.8, 4)).toBe(4);
  });

  it('l’onde de M5 part au plus 800 ms après retrieval, à toute heure d’arrivée', () => {
    for (const variant of [FULL, MOBILE, REDUCED]) {
      const shock = m05Timings(variant, 5).labels.shock;
      for (let arrival = 0; arrival <= shock; arrival += 0.05) {
        const scale = catchUpScale(shock - arrival);
        expect((shock - arrival) / scale).toBeLessThanOrEqual(0.8 + 1e-9);
      }
    }
  });
});

describe('allumage du top', () => {
  it('allume par distance croissante avec un décalage de 0,12 s', () => {
    const order = igniteOrder([
      { chunk_id: 3, distance: 0.48, n: 3 },
      { chunk_id: 1, distance: 0.41, n: 1 },
      { chunk_id: 2, distance: 0.44, n: 2 },
    ]);
    expect(order.map((t) => t.chunk_id)).toEqual([1, 2, 3]);
    expect(order.map((t) => t.at)).toEqual([0, 0.12, 0.24]);
  });

  it('les rangs du serveur suivent les distances (fixture)', () => {
    const { ranked, sortedByDistance } = rankTop(retrieval.top);
    expect(sortedByDistance).toBe(true);
    expect(ranked.map((t) => t.chunk_id)).toEqual(igniteOrder(retrieval.top).map((t) => t.chunk_id));
  });
});

describe('particules du dépôt', () => {
  it('annonce le ratio seulement quand une particule représente plusieurs passages', () => {
    expect(particleNote(1)).toBeNull();
    expect(particleNote(0)).toBeNull();
    expect(particleNote(3)).toBe('Chaque particule représente 3 passages.');
    expect(particleNote(1200 / 800)).toBe('Chaque particule représente environ 1,5 passages.');
  });

  it('le compteur ne dépasse jamais N et finit à N', () => {
    expect(counterValue(0, 42)).toBe(0);
    expect(counterValue(0.5, 42)).toBe(21);
    expect(counterValue(0.999, 42)).toBeLessThanOrEqual(42);
    expect(counterValue(1, 42)).toBe(42);
  });
});

describe('horaires des étiquettes', () => {
  const ordered = (labels) => {
    const values = Object.values(labels);
    return values.every((v, i) => i === 0 || v >= values[i - 1]);
  };

  it('chaque séquence a ses étiquettes dans l’ordre de meta.labels', () => {
    for (const variant of [FULL, MOBILE, REDUCED]) {
      expect(Object.keys(m04Timings(variant).labels)).toEqual(SEQUENCES.m04.meta.labels);
      expect(Object.keys(m05Timings(variant, 5).labels)).toEqual(SEQUENCES.m05.meta.labels);
      expect(Object.keys(m06Timings(variant).labels)).toEqual(SEQUENCES.m06.meta.labels);
      expect(Object.keys(m07Timings(variant).labels)).toEqual(SEQUENCES.m07.meta.labels);
      expect(ordered(m04Timings(variant).labels)).toBe(true);
      expect(ordered(m05Timings(variant, 5).labels)).toBe(true);
      expect(ordered(m07Timings(variant).labels)).toBe(true);
    }
  });

  it('pas plus de 3 flashs par seconde, quel que soit K', () => {
    for (const variant of [FULL, MOBILE, REDUCED]) {
      for (let k = 0; k <= 16; k++) {
        expect(maxFlashesPerSecond(m05Timings(variant, k).flashes)).toBeLessThanOrEqual(
          MAX_FLASHES_PER_SECOND,
        );
      }
    }
    expect(maxFlashesPerSecond([0, 0.2, 0.4, 0.6])).toBe(4);
  });

  it('mouvement réduit : séquences courtes, fondus de 0,2 s au plus', () => {
    expect(m05Timings(REDUCED, 5).end).toBeLessThanOrEqual(1.2);
    expect(m07Timings(REDUCED).end).toBeLessThanOrEqual(1);
    expect(m06Timings(REDUCED).durations.back).toBeLessThanOrEqual(0.2);
    expect(m06Timings(REDUCED).labels.surlignage).toBeLessThanOrEqual(0.2);
    expect(m04Timings(REDUCED).durations.form).toBeLessThanOrEqual(0.2);
  });

  it('identifiants acceptés par fx-lab', () => {
    expect(SEQUENCE_IDS).toEqual(Object.keys(SEQUENCES));
    expect(isSequenceId('m05')).toBe(true);
    expect(isSequenceId('m10')).toBe(true);
    expect(isSequenceId('m11')).toBe(false);
  });
});

// --- Timelines sur un monde de doublure ---

/** Doublure d'une ParticleImage (pages et lettres en particules). */
function fakeParticles() {
  return {
    active: false,
    paused: false,
    count: 1200,
    columns: 40,
    rows: 30,
    aspect: 1.414,
    opacity: 1,
    morph: 0,
    alert: 0,
    highlight: 0,
    turbulence: 1,
    reset: vi.fn(function reset() {
      this.active = false;
      this.paused = false;
      this.alert = 0;
      this.opacity = 1;
    }),
    setSource: vi.fn(function setSource() {
      this.active = true;
      return { count: this.count, columns: this.columns, rows: this.rows };
    }),
    placeOnScreen: vi.fn(),
    placeInWorld: vi.fn(),
    setTargets: vi.fn(),
    setWave: vi.fn(),
    formImage: vi.fn(() => Promise.resolve(true)),
    formTargets: vi.fn(() => Promise.resolve(true)),
    showCrisp: vi.fn(),
    highlightRect: vi.fn(() => Promise.resolve()),
    advance: vi.fn(),
  };
}

function fakeWorld() {
  const galaxyObject = {
    updateWorldMatrix() {},
    matrixWorld: null,
    getWorldPosition: (v) => v.set(0, 0, 0),
  };
  const galaxy = {
    object3d: galaxyObject,
    hits: [],
    field: 0,
    shockRadius: 0,
    shockGlow: 0,
    shockWidth: 1,
    shockLight: 0,
    brightness: 1,
    ignite: 99,
    birth: 1,
    threshold: 0.5,
    clearHits: vi.fn(),
    setRetrieval: vi.fn(function setRetrieval(r) {
      this.hits = r.top.map((t) => t.chunk_id);
      return { colored: 500, hits: r.top.length, missing: [] };
    }),
    setHits: vi.fn(function setHits(ids) {
      this.hits = ids;
    }),
    getStarLocalPosition: (id) => new Vector3(id % 7, 1, 2),
    getDocumentCenter: () => new Vector3(1, 0, 0),
    opacity: 1,
    morph: 0,
    morphAssigned: 0,
    morphCapacity: 1200,
    focusedDocument: null,
    documents: [],
    setMorphTargets: vi.fn(function setMorphTargets(targets) {
      this.morphAssigned = targets ? targets.length / 3 : 0;
      return this.morphAssigned;
    }),
    setTypeFilter: vi.fn(),
    focusDocument: vi.fn(),
    getStarPosition: (id) => new Vector3(id % 7, 1, 2),
    setShockOrigin: vi.fn(),
    shockExtent: () => 20,
    highlight: vi.fn(),
    addStars: vi.fn((chunks) => ({
      count: chunks.length,
      chunkIds: chunks.map((c) => c.chunk_id),
      positions: new Float32Array(chunks.length * 3),
      space: galaxyObject,
    })),
  };
  const probe = {
    center: new Vector3(),
    active: true,
    condense: 0,
    opacity: 0,
    coldness: 0,
    reset: vi.fn(),
    showAt(v) {
      this.center.copy(v);
    },
    condenseFrom: vi.fn(),
    setWaiting: vi.fn(),
    fadeOut: vi.fn(),
  };
  const paper = {
    opacity: 0,
    progress: 0,
    scan: 0,
    dissolve: 0,
    crumpled: 0,
    arrived: 0,
    reset: vi.fn(),
    setType: vi.fn(),
    placeAtScreen: vi.fn(),
    setProgress: vi.fn(),
    setProcessing: vi.fn(),
    hide: vi.fn(),
    crumple: vi.fn(() => Promise.resolve()),
    prepareDissolve: vi.fn(() => ({ particles: 800, ratio: 2 })),
  };
  const objects = {
    probe,
    paper,
    particlePage: fakeParticles(),
    particleText: fakeParticles(),
    threads: {
      count: 0,
      opacity: 0,
      retract: 0,
      clear: vi.fn(),
      setStrands: vi.fn((from, targets) => targets.length),
      setProgress: vi.fn(),
      fadeOut: vi.fn(),
      pulse: vi.fn(),
      highlight: vi.fn(),
    },
    labels: {
      reveal: 99,
      opacity: 0,
      clear: vi.fn(),
      setLabels: vi.fn(() => 5),
      fadeOut: vi.fn(),
      whenReady: () => Promise.resolve(),
    },
    capsule: {
      position: new Vector3(),
      opacity: 0,
      glow: 0,
      scale: 1,
      travel: 0,
      reset: vi.fn(),
      show: vi.fn(),
      setPath: vi.fn(),
    },
    thresholdRing: {
      opacity: 0,
      echoProgress: 0,
      ringGlow: 0,
      reset: vi.fn(),
      follow: vi.fn(),
      setThreshold: vi.fn(),
      setEchoes: vi.fn(),
      fadeOut: vi.fn(),
    },
    pdfPage: {
      isOpen: true,
      unfold: 0,
      offsetX: 0,
      highlight: 1,
      open: vi.fn(() => Promise.resolve()),
      close: vi.fn(),
      reset: vi.fn(),
    },
  };
  const camera = new PerspectiveCamera(40, 1440 / 900, 0.1, 100);
  camera.position.set(0, 0.6, 9);
  return {
    ready: true,
    quality: 'haute',
    reducedMotion: false,
    camera,
    viewport: { left: 0, top: 0, width: 1440, height: 900 },
    galaxy,
    prism: {
      glow: 0,
      state: 'idle',
      setState: vi.fn(function setState(s) {
        this.state = s;
      }),
      pulse: vi.fn(),
      shatter: 0,
      alertGlow: 0,
      blinkRate: 1.5,
      resetFracture: vi.fn(function resetFracture() {
        this.shatter = 0;
        this.alertGlow = 0;
      }),
      object3d: { getWorldPosition: (v) => v.set(0, 0, 0) },
    },
    logoStars: { getTargets: vi.fn((count) => new Float32Array(Math.min(count, 8000) * 3)) },
    mapMode: false,
    mapControls: null,
    exitMapMode: vi.fn(),
    prepare: vi.fn(() => Promise.resolve()),
    cameraRig: {
      station: 'chat',
      position: new Vector3(0, 0.6, 9),
      target: new Vector3(0, 0.1, 0),
      frameX: 0,
      immersion: 0,
      // Page « side » sur grand écran : la scène est centrée à droite.
      stage: { x: 0.6, y: 0, veil: 1, edge: 0.21 },
      stageTarget: { x: 0.6, y: 0, veil: 1, edge: 0.21 },
      focusOn: vi.fn(),
      pose: vi.fn(),
      release: vi.fn(),
      stop: vi.fn(),
      immerse: vi.fn(function immerse(on) {
        this.immersion = on ? 1 : 0;
      }),
      zoomFor(level = this.immersion) {
        return 1 + IMMERSE_ZOOM * level;
      },
    },
    postfx: {
      bloom: 1,
      composer: {},
      glitch: 0,
      setGlitch(v) {
        this.glitch = v;
      },
    },
    lazyObjects: () => Object.fromEntries(Object.keys(objects).map((k) => [k, true])),
    ...objects,
  };
}

/** @param {string} id @param {any} data @param {any} [variant] */
async function buildRun(id, data, variant = FULL, world = fakeWorld()) {
  const run = createRun({ id, world, data, variant, lab: true, silent: () => true });
  const { timeline: tl } = await run.build();
  return { run, tl, world };
}

/** Laisse passer les promesses (bus.once résout dans une microtâche). */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('timelines des séquences', () => {
  it('chaque séquence renvoie une timeline en pause portant toutes ses étiquettes', async () => {
    const cases = {
      m04: { type: 'pdf', ingest },
      m05: {
        question: retrieval.question,
        retrieval,
        fieldRect: { left: 10, top: 600, width: 400, height: 56 },
      },
      m06: { chunkId: retrieval.top[0].chunk_id, entry: retrieval.top[0], hold: 1.5 },
      m07: { retrieval: notfound.retrieval, notfound: notfound.notfound },
      m08: { text: 'Le technicien intervient sous quatre heures [1], puis une imprimante de prêt.' },
      m09: { incident: { from: 'cohere', to: 'mistral' }, hold: 1.5 },
      m10: {},
    };
    for (const [id, data] of Object.entries(cases)) {
      for (const variant of [FULL, MOBILE, REDUCED]) {
        const { run, tl } = await buildRun(id, data, variant);
        expect(tl.paused()).toBe(true);
        for (const label of SEQUENCES[id].meta.labels)
          expect(tl.labels[label], `${id} ${label}`).toBeTypeOf('number');
        // Saut à chaque étiquette, dans le désordre : aucun état incohérent ni exception.
        for (const label of [...SEQUENCES[id].meta.labels].reverse()) tl.seek(label, false);
        tl.seek(tl.duration(), false);
        run.stop({ reset: 'hard' });
      }
    }
  });

  it('M5 allume exactement le top, rang par rang ; les lettres en particules se condensent puis se retirent', async () => {
    const data = {
      question: 'Quel délai ?',
      retrieval,
      fieldRect: { left: 10, top: 600, width: 400, height: 56 },
    };
    const { run, tl, world } = await buildRun('m05', data);
    tl.seek(0.05, false);
    expect(world.particleText.setSource).toHaveBeenCalled();
    expect(world.particleText.formTargets).toHaveBeenCalled();
    tl.seek('ignite', false);
    expect(world.galaxy.setRetrieval).toHaveBeenCalledWith(retrieval);
    expect(world.galaxy.ignite).toBe(0);
    tl.seek(tl.labels.ignite + 0.12 * 2.5, false);
    expect(world.galaxy.ignite).toBeCloseTo(2.5, 5);
    tl.seek('threads', false);
    expect(world.galaxy.ignite).toBe(5);
    expect(world.labels.reveal).toBe(5);
    expect(world.particleText.reset).toHaveBeenCalled();
    tl.seek(tl.duration(), false);
    expect(world.prism.state).toBe('answer');
    run.stop({ reset: 'none' });
  });

  it('M5 attend retrieval (porte), puis rattrape le temps perdu', async () => {
    const { run, tl, world } = await buildRun('m05', { question: '', fieldRect: null });
    expect(tl.labels.shock).toBeUndefined();
    tl.seek(m05Timings(FULL, 5).labels.shock + 0.01, false);
    expect(tl.paused()).toBe(true);
    expect(world.probe.setWaiting).toHaveBeenCalledWith(true);
    emit('retrieval', retrieval);
    await flush();
    expect(tl.labels.shock).toBeTypeOf('number');
    expect(tl.paused()).toBe(false);
    run.stop({ reset: 'none' });
  });

  it('M5 « introuvable » : pas d’allumage, la main passe à M7', async () => {
    const world = fakeWorld();
    const run = createRun({
      id: 'm05',
      world,
      data: { question: '' },
      variant: FULL,
      lab: true,
      silent: () => true,
    });
    const handoff = vi.fn();
    run.ctx.controls.notFound = handoff;
    const { timeline: tl } = await run.build();
    emit('retrieval', notfound.retrieval);
    await flush();
    expect(handoff).toHaveBeenCalledWith(notfound.retrieval);
    expect(tl.labels.ignite).toBeUndefined();
    run.stop({ reset: 'none' });
  });

  it('une nouvelle question tue la timeline précédente : aucune animation fantôme', async () => {
    const world = fakeWorld();
    const first = createRun({
      id: 'm05',
      world,
      data: { question: '' },
      variant: FULL,
      lab: true,
      silent: () => true,
    });
    await first.play();
    const firstTl = first.timeline;
    first.stop({ reset: 'soft' });
    expect(gsap.globalTimeline.getChildren(false, true, true).includes(firstTl)).toBe(false);
    expect(firstTl.isActive()).toBe(false);
    // Le retrieval de la question annulée n'atteint plus la première séquence.
    world.galaxy.setRetrieval.mockClear();
    const second = createRun({
      id: 'm05',
      world,
      data: { question: '' },
      variant: FULL,
      lab: true,
      silent: () => true,
    });
    const { timeline: secondTl } = await second.build();
    emit('retrieval', retrieval);
    await flush();
    expect(firstTl.labels.shock).toBeUndefined();
    expect(secondTl.labels.shock).toBeTypeOf('number');
    secondTl.seek('ignite', false);
    expect(world.galaxy.setRetrieval).toHaveBeenCalledTimes(1);
    second.stop({ reset: 'hard' });
    expect(world.probe.reset).toHaveBeenCalled();
  });

  it('M5 sources finales : la galaxie allume exactement les sources listées', async () => {
    const { run, tl, world } = await buildRun('m05', { question: '', retrieval });
    tl.seek(tl.duration(), false);
    const sources = retrieval.top.slice(0, 2);
    emit('answer-done', { status: 'answered', answer: 'x', sources });
    expect(world.galaxy.setHits).toHaveBeenLastCalledWith(sources.map((s) => s.chunk_id));
    run.stop({ reset: 'none' });
  });

  it('M4 : la vraie page coule vers ses étoiles (une par passage), compteur jusqu’à N, segment allumé', async () => {
    document.body.innerHTML = '<div id="page"><p data-lab-status></p></div>';
    const world = fakeWorld();
    const page = world.particlePage;
    const run = createRun({
      id: 'm04',
      world,
      data: {
        type: 'pdf',
        ingest,
        source: { canvas: document.createElement('canvas') },
        deterministic: true,
      },
      variant: FULL,
      lab: true,
      root: document.getElementById('page'),
      silent: () => true,
    });
    const { timeline: tl } = await run.build();
    // Horloge de la timeline (fx-lab) : la page est en pause, avancée par la timeline.
    expect(page.paused).toBe(true);
    tl.seek(0.3, false);
    expect(page.setSource).toHaveBeenCalled();
    expect(page.formImage).toHaveBeenCalled();
    expect(page.advance).toHaveBeenCalled();
    tl.seek(tl.labels.dissolution + 0.01, false);
    expect(world.galaxy.addStars).toHaveBeenCalledWith(ingest.chunks, ingest.document, { hidden: true });
    const [, options] = page.setTargets.mock.calls.at(-1);
    expect(options).toMatchObject({ assign: 'reading', arrival: 'fade' });
    expect(page.formTargets).toHaveBeenCalled();
    tl.seek('compteur', false);
    expect(document.querySelector('[data-upload-counter] p')?.textContent).toBe(
      `${ingest.chunk_count} passages ajoutés`,
    );
    expect(world.galaxy.birth).toBe(1);
    expect(world.galaxy.focusDocument).toHaveBeenCalledWith(ingest.document.id, { duration: 0.35 });
    tl.seek(tl.duration(), false);
    expect(world.galaxy.shockLight).toBe(0);
    expect(page.reset).toHaveBeenCalled();
    run.stop({ reset: 'hard' });
  });

  it('M4 sans chunk_count : aucune étoile, la page se fond dans l’orbe, aucun nombre affiché', async () => {
    document.body.innerHTML = '<div id="page"><p data-lab-status></p></div>';
    const world = fakeWorld();
    const run = createRun({
      id: 'm04',
      world,
      data: {
        type: 'txt',
        ingest: { document: ingest.document, chunk_count: null, chunks: [] },
        source: { canvas: document.createElement('canvas') },
        deterministic: true,
      },
      variant: FULL,
      lab: true,
      root: document.getElementById('page'),
      silent: () => true,
    });
    const { timeline: tl } = await run.build();
    tl.seek(tl.duration(), false);
    expect(world.galaxy.addStars).not.toHaveBeenCalled();
    const [, options] = world.particlePage.setTargets.mock.calls.at(-1);
    expect(options).toMatchObject({ space: world.galaxy.object3d, light: true, arrival: 'fade' });
    expect(document.querySelector('[data-upload-counter]')?.hidden ?? true).toBe(true);
    run.stop({ reset: 'none' });
  });

  it('M4 erreur : étiquette froissement, la page rougit puis tombe en poussière', async () => {
    const { run, tl, world } = await buildRun('m04', {
      type: 'pdf',
      error: { code: 'format_non_supporte' },
      source: { canvas: document.createElement('canvas') },
      deterministic: true,
    });
    expect(tl.labels.froissement).toBeTypeOf('number');
    tl.seek(tl.labels.froissement + 0.55, false);
    expect(world.particlePage.alert).toBeGreaterThan(0.5);
    tl.seek(tl.labels.froissement + 1.2, false);
    expect(world.particlePage.formTargets).toHaveBeenCalled();
    tl.seek(tl.duration(), false);
    expect(world.particlePage.reset).toHaveBeenCalled();
    run.stop({ reset: 'none' });
  });

  it('M6 attend la fermeture du panneau, puis la page retourne à son étoile (caméra inchangée)', async () => {
    const world = fakeWorld();
    const before = world.cameraRig.position.clone();
    const run = createRun({
      id: 'm06',
      world,
      data: { chunkId: retrieval.top[0].chunk_id, entry: retrieval.top[0], deterministic: true },
      variant: FULL,
      lab: true,
      silent: () => true,
    });
    const { timeline: tl } = await run.build();
    tl.seek('retour', false);
    expect(tl.paused()).toBe(true);
    run.ctx.controls.close();
    tl.seek(tl.duration(), false);
    expect(world.particlePage.formTargets).toHaveBeenCalled();
    expect(world.particlePage.reset).toHaveBeenCalled();
    expect(world.galaxy.highlight).toHaveBeenLastCalledWith(null);
    expect(world.cameraRig.position.distanceTo(before)).toBeLessThan(1e-6);
    run.stop({ reset: 'none' });
  });

  it('M6 : la page naît de l’étoile du passage, se pose, puis le passage s’allume', async () => {
    const world = fakeWorld();
    const page = world.particlePage;
    const run = createRun({
      id: 'm06',
      world,
      data: { chunkId: retrieval.top[0].chunk_id, entry: retrieval.top[0], hold: 1.5, deterministic: true },
      variant: FULL,
      lab: true,
      silent: () => true,
    });
    const { timeline: tl } = await run.build();
    tl.seek(tl.labels.depliage, false);
    expect(world.galaxy.highlight).toHaveBeenCalledWith(retrieval.top[0].chunk_id);
    const [targets, options] = page.setTargets.mock.calls[0];
    expect(targets).toHaveLength(3);
    expect(options).toMatchObject({ space: world.galaxy.object3d, arrival: 'fade' });
    expect(page.formImage).toHaveBeenCalled();
    expect(page.showCrisp).toHaveBeenCalledWith(true);
    tl.seek(tl.labels.surlignage + 0.01, false);
    expect(page.highlightRect).toHaveBeenCalled();
    run.stop({ reset: 'none' });
  });

  it('immersion des temps forts (M4, M5, M7, M9) : la caméra se rapproche puis revient ; rien en mouvement réduit', async () => {
    const cases = {
      m04: [{ type: 'pdf', ingest }, 'arrivee'],
      m05: [
        { question: 'Quel délai ?', retrieval, fieldRect: { left: 10, top: 600, width: 400, height: 56 } },
        'threads',
      ],
      m07: [{ retrieval: notfound.retrieval, notfound: notfound.notfound }, 'echos'],
      m09: [{ incident: {}, hold: 1.5 }, 'alerte'],
    };
    for (const [id, [data, peak]] of Object.entries(cases)) {
      const { run, tl, world } = await buildRun(id, data);
      tl.seek(tl.labels[peak] + 0.5, false);
      expect(world.cameraRig.immersion, `${id} au plus fort`).toBeGreaterThan(0.95);
      tl.seek(tl.duration(), false);
      expect(world.cameraRig.immersion, `${id} à la fin`).toBeCloseTo(0, 5);
      // La fin de la séquence ne bouge pas : l'immersion revient avant.
      run.stop({ reset: 'none' });

      const reduced = await buildRun(id, data, REDUCED);
      for (const label of SEQUENCES[id].meta.labels) {
        reduced.tl.seek(label, false);
        expect(reduced.world.cameraRig.immersion, `${id} réduit ${label}`).toBe(0);
      }
      reduced.run.stop({ reset: 'none' });
    }
  });

  it('M7 : échos posés, sonde froide puis éteinte, prisme sans réponse', async () => {
    const { run, tl, world } = await buildRun('m07', {
      retrieval: notfound.retrieval,
      notfound: notfound.notfound,
    });
    tl.seek(tl.duration(), false);
    expect(world.thresholdRing.setEchoes).toHaveBeenCalledWith(notfound.notfound.top.map((t) => t.distance));
    expect(world.thresholdRing.echoProgress).toBe(1);
    expect(world.probe.coldness).toBe(1);
    expect(world.probe.opacity).toBe(0);
    expect(world.galaxy.ignite).toBe(0);
    expect(world.prism.state).not.toBe('answer');
    run.stop({ reset: 'none' });
  });
});

// --- Palier 4 : voix (M8), panne (M9), finale (M10) ---

describe('palier 4 : logique pure', () => {
  it('M8 : mots, cadence estimée (pauses aux virgules et fins de phrase), débit', () => {
    const text = "D'après le contrat, le technicien vient. Ensuite tout va bien";
    const spans = wordSpans(text);
    expect(spans.map((w) => w.word)).toEqual([
      "D'après",
      'le',
      'contrat',
      'le',
      'technicien',
      'vient',
      'Ensuite',
      'tout',
      'va',
      'bien',
    ]);
    const { times, duration } = estimateWordTimes(text);
    expect(times).toHaveLength(spans.length);
    expect(times[0]).toBe(0);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeGreaterThan(times[i - 1]);
    // Pause après la virgule (avant le 4e mot) et après le point (avant le 7e).
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    expect(gaps[2]).toBeGreaterThan(gaps[1]);
    expect(gaps[5]).toBeGreaterThan(gaps[2]);
    expect(duration).toBeGreaterThan(times.at(-1));
    // Débit double : deux fois plus court (aux pauses près).
    expect(estimateWordTimes(text, { rate: 2 }).duration).toBeLessThan(duration * 0.75);
    // Reprise après un mot déjà lu.
    expect(estimateWordTimes(text, { from: spans[6].index }).times).toHaveLength(4);
  });

  it('M8 : jamais plus de 3 battements par seconde', () => {
    const many = Array.from({ length: 40 }, (_, i) => i * 0.1);
    const kept = limitBeats(many);
    expect(maxFlashesPerSecond(kept)).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
    expect(kept[0]).toBe(0);
    const { times } = estimateWordTimes('un deux trois quatre cinq six sept huit neuf dix onze douze');
    expect(maxFlashesPerSecond(limitBeats(times))).toBeLessThanOrEqual(3);
    expect(m08Timings(REDUCED, 4).durations.fade).toBeLessThanOrEqual(0.2);
  });

  it('M9 : lueur rouge sous 3 battements par seconde, recomposition en 1,2 s', () => {
    const T = m09Timings(FULL, { hold: 3 });
    expect(maxFlashesPerSecond(T.flashes)).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
    expect(T.labels.secours - T.labels.recomposition).toBeCloseTo(1.2, 5);
    expect(T.labels.alerte).toBeCloseTo(1.1, 5);
    const R = m09Timings(REDUCED);
    expect(R.flashes).toEqual([]);
    expect(R.durations.shatter).toBeLessThanOrEqual(0.2);
    expect(R.durations.recompose).toBeLessThanOrEqual(0.2);
  });

  it('M10 : le logo tient 2 s ; mouvement réduit en fondus de 0,2 s', () => {
    for (const variant of [FULL, MOBILE, REDUCED]) {
      const T = m10Timings(variant);
      expect(T.labels.retour - T.labels.logo).toBeCloseTo(FINALE_HOLD, 5);
    }
    expect(m10Timings(REDUCED).durations.fade).toBeLessThanOrEqual(0.2);
    expect(m10Timings(MOBILE).labels.logo).toBeLessThan(m10Timings(FULL).labels.logo);
  });

  it('carte : table passage vers document', () => {
    const map = chunkDocuments({ stars: [{ chunk_id: 4, document_id: 2 }, { chunk_id: 'x' }] });
    expect(map.get(4)).toBe(2);
    expect(map.size).toBe(1);
  });
});

describe('palier 4 : timelines', () => {
  it('M8 (fx-lab) : battements à cadence estimée écrits dans la timeline', async () => {
    const text = 'Le technicien intervient dans un délai de quatre heures ouvrées après l’appel.';
    const { run, tl, world } = await buildRun('m08', { text });
    expect(run.ctx.state.beats).toBeGreaterThan(3);
    tl.seek('mots', false);
    expect(world.thresholdRing.follow).toHaveBeenCalled();
    tl.seek(tl.labels.mots + 0.05, false);
    expect(world.prism.glow).toBeGreaterThan(0.22);
    tl.seek(tl.duration(), false);
    expect(world.prism.glow).toBe(0);
    expect(world.thresholdRing.opacity).toBe(0);
    run.stop({ reset: 'none' });
  });

  it('M8 en direct : un battement par mot (3 par seconde au plus), attente de la fin de la voix', async () => {
    const { run, tl } = await buildRun('m08', { text: 'Un deux trois quatre.', live: true });
    tl.play();
    tl.seek(tl.labels.silence + 0.01, false);
    expect(run.ctx.controls.isWaiting()).toBe(true);
    emit('speak-word', { charIndex: 0 });
    emit('speak-word', { charIndex: 3 });
    expect(run.ctx.state.gotWord).toBe(true);
    // Deux mots dans la même fraction de seconde : un seul battement.
    expect(run.ctx.state.beats).toBe(1);
    emit('speak-end', { reason: 'end' });
    expect(run.ctx.controls.isWaiting()).toBe(false);
    expect(tl.paused()).toBe(false);
    run.stop({ reset: 'none' });
  });

  it('M9 : fracture, alerte rouge et brouillage, puis recomposition et prisme intact', async () => {
    const { run, tl, world } = await buildRun('m09', {
      incident: { from: 'cohere', to: 'mistral' },
      hold: 1.5,
    });
    tl.seek('alerte', false);
    expect(world.prism.shatter).toBe(1);
    expect(world.prism.alertGlow).toBe(1);
    expect(world.prism.state).toBe('alert');
    expect(world.prism.blinkRate).toBeLessThanOrEqual(3);
    expect(world.postfx.glitch).toBeCloseTo(0.7, 5);
    tl.seek('secours', false);
    expect(world.prism.shatter).toBe(0);
    expect(world.postfx.glitch).toBe(0);
    expect(world.prism.resetFracture).toHaveBeenCalled();
    expect(world.prism.state).toBe('answer');
    expect(world.prism.blinkRate).toBe(1.5);
    run.stop({ reset: 'none' });
  });

  it('M9 en direct : attend les tokens du secours, puis se recompose', async () => {
    const { run, tl, world } = await buildRun('m09', { incident: { from: 'cohere', to: 'mistral' } });
    tl.play();
    tl.seek(tl.labels.recomposition + 0.01, false);
    expect(run.ctx.controls.isWaiting()).toBe(true);
    expect(world.prism.shatter).toBe(1);
    emit('token', { t: 'Bonjour' });
    expect(run.ctx.state.reason).toBe('answer');
    expect(tl.paused()).toBe(false);
    tl.seek(tl.duration(), false);
    expect(world.prism.shatter).toBe(0);
    run.stop({ reset: 'none' });
  });

  it('M9 mouvement réduit : fissures sans envol, mêmes étapes', async () => {
    const { run, tl, world } = await buildRun('m09', { incident: {}, hold: 1 }, REDUCED);
    tl.seek('alerte', false);
    expect(world.prism.shatter).toBeLessThanOrEqual(0.08);
    expect(world.prism.blinkRate).toBe(0);
    run.stop({ reset: 'none' });
  });

  it('M10 : les étoiles rejoignent le logo (8 000 points au plus), tiennent, puis reviennent', async () => {
    const world = fakeWorld();
    world.galaxy.morphCapacity = 20000;
    const { run, tl } = await buildRun('m10', {}, FULL, world);
    // Le logo arrive caméra rapprochée : posé plus petit d'autant (taille et place prévues à l'arrivée).
    const [count, options] = world.logoStars.getTargets.mock.calls[0];
    expect(count).toBe(8000);
    expect(options.offsetY).toBeCloseTo(0.2 / (1 + IMMERSE_ZOOM), 9);
    expect(options.fill).toBeCloseTo(0.62 / (1 + IMMERSE_ZOOM), 9);
    tl.seek('logo', false);
    expect(world.galaxy.morph).toBe(1);
    expect(world.cameraRig.immersion).toBe(1);
    expect(world.galaxy.setMorphTargets).toHaveBeenCalledTimes(1);
    tl.seek(tl.labels.retour - 0.01, false);
    expect(world.galaxy.morph).toBe(1);
    tl.seek(tl.duration(), false);
    expect(world.galaxy.morph).toBe(0);
    expect(world.cameraRig.immersion).toBe(0);
    expect(world.galaxy.setMorphTargets).toHaveBeenLastCalledWith(null);
    run.stop({ reset: 'none' });
  });

  it('M10 mouvement réduit : fondus, pas de migration', async () => {
    const { run, tl, world } = await buildRun('m10', {}, REDUCED);
    expect(world.logoStars.getTargets.mock.calls[0][1].offsetY).toBe(0.2);
    tl.seek(0.1, false);
    expect(world.galaxy.morph).toBe(0);
    expect(world.galaxy.opacity).toBeLessThan(1);
    tl.seek('logo', false);
    expect(world.galaxy.morph).toBe(1);
    expect(world.galaxy.opacity).toBe(1);
    run.stop({ reset: 'none' });
  });

  it('remise à zéro : prisme intact, sans brouillage, finale oubliée, mode carte quitté sauf sur la carte', () => {
    const world = fakeWorld();
    world.prism.shatter = 1;
    world.postfx.glitch = 0.7;
    world.galaxy.morph = 0.5;
    world.galaxy.morphAssigned = 300;
    world.mapMode = true;
    world.cameraRig.immersion = 0.7;
    retireObjects(world, { soft: false, keep: ['map'] });
    expect(world.cameraRig.immerse).toHaveBeenCalledWith(false, { duration: 0 });
    expect(world.cameraRig.immersion).toBe(0);
    expect(world.prism.shatter).toBe(0);
    expect(world.postfx.glitch).toBe(0);
    expect(world.galaxy.morph).toBe(0);
    expect(world.galaxy.setMorphTargets).toHaveBeenCalledWith(null);
    expect(world.exitMapMode).not.toHaveBeenCalled();
    retireObjects(world, { soft: true });
    expect(world.exitMapMode).toHaveBeenCalledTimes(1);
  });
});
