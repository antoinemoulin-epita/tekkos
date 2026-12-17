/**
 * Séquences M4 à M7 : logique pure (variantes, horaires, rattrapage des 800 ms, ordre d'allumage, ratio des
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
import { Vector3 } from 'three';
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
} from '../../front/src/sequences/timing.js';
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
    expect(m06Timings(REDUCED).durations.fly).toBeLessThanOrEqual(0.2);
  });

  it('identifiants acceptés par fx-lab', () => {
    expect(SEQUENCE_IDS).toEqual(Object.keys(SEQUENCES));
    expect(isSequenceId('m05')).toBe(true);
    expect(isSequenceId('m10')).toBe(false);
  });
});

// --- Timelines sur un monde de doublure ---

function fakeWorld() {
  const galaxyObject = { updateWorldMatrix() {}, matrixWorld: null };
  const galaxy = {
    object3d: galaxyObject,
    hits: [],
    field: 0,
    shockRadius: 0,
    shockGlow: 0,
    shockWidth: 1,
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
    capsule: { position: new Vector3(), opacity: 0, glow: 0, scale: 1, reset: vi.fn(), show: vi.fn() },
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
      open: vi.fn(() => Promise.resolve()),
      close: vi.fn(),
      reset: vi.fn(),
    },
  };
  return {
    ready: true,
    quality: 'haute',
    reducedMotion: false,
    viewport: { left: 0, top: 0, width: 1440, height: 900 },
    galaxy,
    prism: {
      glow: 0,
      state: 'idle',
      setState: vi.fn(function setState(s) {
        this.state = s;
      }),
      pulse: vi.fn(),
      object3d: { getWorldPosition: (v) => v.set(0, 0, 0) },
    },
    cameraRig: {
      station: 'chat',
      position: new Vector3(0, 0.6, 9),
      target: new Vector3(0, 0.1, 0),
      frameX: 0.5,
      focusOn: vi.fn(),
      release: vi.fn(),
    },
    postfx: { bloom: 1, composer: {} },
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

  it('M5 allume exactement le top, rang par rang, et relie la copie des lettres puis la retire', async () => {
    const data = {
      question: 'Quel délai ?',
      retrieval,
      fieldRect: { left: 10, top: 600, width: 400, height: 56 },
    };
    const { run, tl, world } = await buildRun('m05', data);
    expect(document.querySelector('.sequence-letters')).not.toBeNull();
    tl.seek('ignite', false);
    expect(world.galaxy.setRetrieval).toHaveBeenCalledWith(retrieval);
    expect(world.galaxy.ignite).toBe(0);
    tl.seek(tl.labels.ignite + 0.12 * 2.5, false);
    expect(world.galaxy.ignite).toBeCloseTo(2.5, 5);
    tl.seek('threads', false);
    expect(world.galaxy.ignite).toBe(5);
    expect(world.labels.reveal).toBe(5);
    expect(document.querySelector('.sequence-letters')).toBeNull();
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

  it('M4 : N particules = chunk_count, ratio annoncé en basse, compteur jusqu’à N', async () => {
    document.body.innerHTML = '<div id="page"><p data-lab-status></p></div>';
    const world = fakeWorld();
    const run = createRun({
      id: 'm04',
      world,
      data: { type: 'pdf', ingest },
      variant: MOBILE,
      lab: true,
      root: document.getElementById('page'),
      silent: () => true,
    });
    const { timeline: tl } = await run.build();
    tl.seek('dissolution', false);
    expect(world.galaxy.addStars).toHaveBeenCalledWith(ingest.chunks, ingest.document, { hidden: true });
    expect(document.querySelector('[data-upload-counter]')?.textContent).toContain(
      'Chaque particule représente 2 passages.',
    );
    tl.seek('compteur', false);
    expect(document.querySelector('[data-upload-counter] p')?.textContent).toBe(
      `${ingest.chunk_count} passages ajoutés`,
    );
    expect(world.galaxy.birth).toBe(1);
    run.stop({ reset: 'hard' });
  });

  it('M4 sans chunk_count : aucune étoile ajoutée, la feuille se résorbe', async () => {
    const { run, tl, world } = await buildRun('m04', {
      type: 'txt',
      ingest: { document: ingest.document, chunk_count: null, chunks: [] },
    });
    tl.seek(tl.duration(), false);
    expect(world.galaxy.addStars).not.toHaveBeenCalled();
    expect(world.paper.opacity).toBe(0);
    run.stop({ reset: 'none' });
  });

  it('M4 erreur : étiquette froissement, la feuille se froisse puis part', async () => {
    const { run, tl, world } = await buildRun('m04', { type: 'pdf', error: { code: 'format_non_supporte' } });
    expect(tl.labels.froissement).toBeTypeOf('number');
    tl.seek(tl.labels.froissement + 0.95, false);
    expect(world.paper.crumpled).toBe(1);
    tl.seek(tl.duration(), false);
    expect(world.paper.opacity).toBe(0);
    run.stop({ reset: 'none' });
  });

  it('M6 attend la fermeture du panneau, puis revient à la même pose de caméra', async () => {
    const world = fakeWorld();
    const before = world.cameraRig.position.clone();
    const run = createRun({
      id: 'm06',
      world,
      data: { chunkId: retrieval.top[0].chunk_id, entry: retrieval.top[0] },
      variant: FULL,
      lab: true,
      silent: () => true,
    });
    const { timeline: tl } = await run.build();
    tl.seek('retour', false);
    expect(tl.paused()).toBe(true);
    expect(world.cameraRig.position.distanceTo(before)).toBeGreaterThan(1);
    run.ctx.controls.close();
    tl.seek(tl.duration(), false);
    expect(world.pdfPage.close).toHaveBeenCalled();
    expect(world.cameraRig.position.distanceTo(before)).toBeLessThan(1e-6);
    run.stop({ reset: 'none' });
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
