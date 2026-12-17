import { describe, expect, it } from 'vitest';
import { hash01, hash32, mulberry32, toSeed } from '../../front/src/world/rng.js';

describe('rng (tirages reproductibles)', () => {
  it('donne la même suite pour la même graine', () => {
    const a = mulberry32(1);
    const b = mulberry32(1);
    const suiteA = Array.from({ length: 5 }, () => a());
    const suiteB = Array.from({ length: 5 }, () => b());
    expect(suiteA).toEqual(suiteB);
  });

  it('donne des suites différentes pour des graines différentes', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it('reste dans [0, 1)', () => {
    const r = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('hache un identifiant de façon stable et indépendante par canal', () => {
    expect(hash32(9001)).toBe(hash32(9001));
    expect(hash01(9001, 0)).toBe(hash01(9001, 0));
    expect(hash01(9001, 0)).not.toBe(hash01(9001, 1));
    expect(hash01(9001)).toBeGreaterThanOrEqual(0);
    expect(hash01(9001)).toBeLessThan(1);
  });

  it('lit une graine d’URL, 1 par défaut', () => {
    expect(toSeed('7')).toBe(7);
    expect(toSeed(null)).toBe(1);
    expect(toSeed('abc')).toBe(1);
    expect(toSeed('-3')).toBe(1);
  });
});
