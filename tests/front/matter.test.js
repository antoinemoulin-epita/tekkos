/**
 * Matière des séquences (sequences/matter.js) : courbes de ressort, horloge des images en particules,
 * cibles calculées. Logique pure, sans WebGL.
 */
import { describe, expect, it, vi } from 'vitest';
import { gsap } from 'gsap';
import { Vector3 } from 'three';
import {
  createMatterClock,
  documentTargets,
  dustTargets,
  springDuration,
  springEase,
  springPosition,
  SPRINGS,
} from '../../front/src/sequences/matter.js';
import { createSpring } from '../../front/src/world/spring.js';

describe('courbes de ressort', () => {
  it('suit le ressort intégré du monde (même équation, écart d’intégration de quelques pour cent)', () => {
    const shape = { stiffness: 140, damping: 15, mass: 1 };
    const x = springPosition(shape);
    const spring = createSpring({ ...shape, value: 0, target: 1 });
    let t = 0;
    for (let i = 0; i < 120; i++) {
      spring.step(1 / 60);
      t += 1 / 60;
      expect(Math.abs(x(t) - spring.value)).toBeLessThan(0.025);
    }
  });

  it('dépasse la cible pendant l’élan, puis se pose exactement sur 1', () => {
    const { ease, duration } = springEase(SPRINGS.pop);
    let peak = 0;
    for (let p = 0; p <= 1; p += 0.01) peak = Math.max(peak, ease(p));
    expect(peak).toBeGreaterThan(1.02);
    expect(peak).toBeLessThan(1.2);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(duration).toBeGreaterThan(0.3);
    expect(duration).toBeLessThan(2);
  });

  it('amortissement critique et suramorti : aucun dépassement', () => {
    for (const shape of [
      { stiffness: 100, damping: 20 },
      { stiffness: 50, damping: 30 },
    ]) {
      const x = springPosition(shape);
      for (let t = 0; t < 3; t += 0.01) expect(x(t)).toBeLessThanOrEqual(1 + 1e-9);
      expect(springDuration(shape)).toBeLessThan(6);
    }
  });

  it('une vitesse de départ négative donne un recul (anticipation)', () => {
    const x = springPosition({ ...SPRINGS.flow, velocity: -2.5 });
    expect(x(0.05)).toBeLessThan(-0.03);
  });
});

describe('horloge des images en particules', () => {
  const object = () => ({
    paused: false,
    time: 0,
    log: [],
    advance(s) {
      this.time += s;
    },
  });

  it('fx-lab : objets en pause, étapes à leur instant exact, même après un saut', () => {
    const tl = gsap.timeline({ paused: true });
    const a = object();
    const clock = createMatterClock(tl, [a], { deterministic: true });
    expect(a.paused).toBe(true);
    const seen = [];
    clock.at(1, () => seen.push(['un', a.time]));
    clock.at(0.5, () => seen.push(['demi', a.time]));
    clock.finalize(2);
    tl.seek(1.5, false);
    expect(seen).toEqual([
      ['demi', 0.5],
      ['un', 1],
    ]);
    expect(a.time).toBeCloseTo(1.5, 9);
    tl.kill();
  });

  it('en direct : simples rappels de la timeline, le monde avance les objets', () => {
    const tl = gsap.timeline({ paused: true });
    const a = object();
    const fn = vi.fn();
    const clock = createMatterClock(tl, [a], { deterministic: false });
    clock.at(0.2, fn);
    clock.finalize(1);
    expect(a.paused).toBe(false);
    tl.seek(0.5, false);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(a.time).toBe(0);
    tl.kill();
  });
});

describe('cibles calculées', () => {
  it('poussière : une cible par particule, sous la page', () => {
    const grid = { count: 12, columns: 4, rows: 3, aspect: 0.75 };
    const out = dustTargets(grid);
    expect(out).toHaveLength(36);
    for (let i = 0; i < grid.count; i++) expect(out[i * 3 + 1]).toBeLessThan(0);
  });

  it('étoiles d’un document, sinon milieu de son segment, sinon rien', () => {
    const galaxy = {
      getStarLocalPosition: (id, v) => (id === 3 ? v.set(1, 2, 3) : null),
      documents: [{ id: 7, center: [4, 5, 6] }],
    };
    expect(Array.from(documentTargets(galaxy, 7, [3, 9]))).toEqual([1, 2, 3]);
    expect(Array.from(documentTargets(galaxy, 7, []))).toEqual([4, 5, 6]);
    expect(documentTargets(galaxy, 8, [])).toBeNull();
    expect(new Vector3()).toBeTruthy();
  });
});
