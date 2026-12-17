/**
 * Palier 3 : logique pure de l'ouverture (M1), du récit de l'accueil (M2) et de la plongée (M3), couche
 * de l'ouverture construite en DOM, timeline de M1 (étiquettes, sauts, variante réduite).
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  chooseVariant,
  labLoadProgress,
  m01Timings,
  m02Timings,
  m03Timings,
  OPENING_MAX,
  PLUNGE_MAX,
  shouldPlayOpening,
  STORY_CHAPTERS,
  storyChapterEnd,
  storyPinLength,
  storyTime,
  threadLength,
} from '../../front/src/sequences/timing.js';
import { createOpeningLayer, openingGeometry, prismPoints } from '../../front/src/ui/opening-layer.js';
import { build as buildOpening, meta as openingMeta } from '../../front/src/sequences/m01-ouverture.js';

const FULL = chooseVariant({ reduced: false, width: 1440 });
const MOBILE = chooseVariant({ reduced: false, width: 390 });
const REDUCED = chooseVariant({ reduced: true, width: 1440 });

describe('M1 : une fois par session', () => {
  it('joue la première fois, jamais une seconde fois dans la session', () => {
    expect(shouldPlayOpening({ seen: false })).toBe(true);
    expect(shouldPlayOpening({ seen: true })).toBe(false);
  });
  it('jamais dans fx-lab, jamais sous un navigateur piloté sauf demande explicite', () => {
    expect(shouldPlayOpening({ seen: false, page: 'fx-lab', forced: true })).toBe(false);
    expect(shouldPlayOpening({ seen: false, webdriver: true })).toBe(false);
    expect(shouldPlayOpening({ seen: true, webdriver: true, forced: true })).toBe(true);
  });
});

describe('M1 : fil et horaires', () => {
  it('la longueur du fil suit la progression réelle, sans dépasser l’enveloppe', () => {
    expect(threadLength(0, 1)).toBe(0);
    expect(threadLength(1, 0)).toBeCloseTo(0.08);
    expect(threadLength(1, 0.5)).toBeCloseTo(0.54);
    expect(threadLength(0.3, 1)).toBeCloseTo(0.3);
    expect(threadLength(1, 1)).toBe(1);
    // Valeurs hors bornes ou invalides ramenées entre 0 et 1.
    expect(threadLength(2, 3)).toBe(1);
    expect(threadLength(Number.NaN, 1)).toBe(0);
  });
  it('la progression simulée de fx-lab atteint 1 avant l’impact', () => {
    const { labels } = m01Timings(FULL);
    expect(labLoadProgress(0)).toBe(0);
    expect(labLoadProgress(labels.impact)).toBe(1);
  });
  it('fin et attente maximale tiennent dans 4,5 s ; Passer avant la fin', () => {
    for (const variant of [FULL, MOBILE, REDUCED]) {
      const T = m01Timings(variant);
      expect(T.end + T.maxWait).toBeLessThanOrEqual(OPENING_MAX);
      expect(Object.keys(T.labels)).toEqual(openingMeta.labels);
    }
    const reduced = m01Timings(REDUCED);
    expect(reduced.durations.fade).toBeCloseTo(0.3);
    expect(reduced.end).toBeLessThan(1);
  });
});

describe('M2 : défilement', () => {
  it('une étiquette par chapitre, dans l’ordre des sections', () => {
    const T = m02Timings();
    expect(Object.keys(T.labels)).toEqual([...STORY_CHAPTERS]);
    expect(T.end).toBe(STORY_CHAPTERS.length * T.segment);
  });
  it('l’instant suit le dernier chapitre entamé', () => {
    expect(storyTime([0, 0, 0, 0, 0])).toBe(0);
    expect(storyTime([0.5, 0, 0, 0, 0])).toBe(1);
    expect(storyTime([1, 0.25, 0, 0, 0])).toBe(2.5);
    expect(storyTime([1, 1, 1, 1, 1])).toBe(10);
    expect(storyTime([1, 1, 1, 1, 3])).toBe(10);
  });
  it('mouvement réduit : fin du chapitre où l’on entre ; épingles plus courtes sur mobile', () => {
    expect(storyChapterEnd(-1)).toBe(0);
    expect(storyChapterEnd(0)).toBe(2);
    expect(storyChapterEnd(4)).toBe(10);
    expect(storyPinLength({ mobile: true })).toBeLessThan(storyPinLength({ mobile: false }));
  });
});

describe('M3 : plongée', () => {
  it('≤ 1,8 s dans toutes les variantes ; mouvement réduit sans vol', () => {
    for (const variant of [FULL, MOBILE, REDUCED]) {
      const T = m03Timings(variant);
      expect(T.end).toBeLessThanOrEqual(PLUNGE_MAX);
      expect(Object.keys(T.labels)).toEqual(['dispersion', 'cartes', 'vol', 'apparition']);
    }
    expect(m03Timings(REDUCED).durations.fly).toBe(0);
    expect(m03Timings(REDUCED).durations.in).toBeLessThanOrEqual(0.2);
  });
  it('les cartes du tableau de bord apparaissent sans retarder l’information de plus de 800 ms', () => {
    const T = m03Timings(FULL);
    expect(T.labels.cartes + T.durations.cards + T.durations.cardStagger * 3).toBeLessThanOrEqual(0.8);
  });
});

describe('M1 : couche et timeline', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('partie dessinée aria-hidden, bouton Passer caché au départ, six lettres et six rayons', () => {
    const layer = createOpeningLayer(document);
    document.body.append(layer.root);
    expect(layer.root.querySelector('.opening-art')?.getAttribute('aria-hidden')).toBe('true');
    expect(layer.root.getAttribute('aria-hidden')).toBeNull();
    expect(layer.skip?.hidden).toBe(true);
    expect(layer.skip?.textContent).toContain('Passer');
    expect(layer.parts.letters).toHaveLength(6);
    expect(layer.parts.rays).toHaveLength(6);
    expect(layer.root.querySelector('[style]')).toBeNull();
    expect(createOpeningLayer(document, { lab: true }).skip).toBeNull();
  });

  it('le fil arrive sur la face gauche du prisme, dans le cadre en paysage et en portrait', () => {
    for (const mobile of [false, true]) {
      const g = openingGeometry(mobile);
      const p = prismPoints(g.prism);
      expect(p.entry.x).toBeLessThan(g.prism.cx);
      expect(p.entry.y).toBeGreaterThan(p.apex.y);
      expect(g.logo.x + 5 * g.logo.advance + 70 * g.logo.scale).toBeLessThanOrEqual(g.width);
    }
  });

  it('timeline en pause, étiquetée, sauts aux étiquettes sans erreur, couche retirée au nettoyage', () => {
    const cleanups = [];
    const ctx = { variant: FULL, data: {}, lab: true, controls: {}, cleanup: (fn) => cleanups.push(fn) };
    const tl = buildOpening(ctx);
    expect(tl.paused()).toBe(true);
    for (const name of openingMeta.labels) expect(tl.labels[name]).toBeTypeOf('number');
    for (const name of openingMeta.labels) tl.seek(name);
    tl.progress(1);
    const letter = document.querySelector('[data-opening] path');
    expect(letter?.getAttribute('stroke-dashoffset')).toBe('0');
    expect(tl.duration()).toBeLessThanOrEqual(OPENING_MAX);
    cleanups.forEach((fn) => fn());
    expect(document.querySelector('[data-opening]')).toBeNull();
  });

  it('mouvement réduit : logo tracé dès le départ, fondu de 300 ms', () => {
    const tl = buildOpening({ variant: REDUCED, data: {}, lab: true, controls: {}, cleanup: () => {} });
    tl.seek(0.01);
    const letters = [...document.querySelectorAll('[data-opening] path')];
    expect(letters.every((p) => p.getAttribute('stroke-dashoffset') === '0')).toBe(true);
    expect(tl.duration()).toBeLessThan(1);
  });
});
