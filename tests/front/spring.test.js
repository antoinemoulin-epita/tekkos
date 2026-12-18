// Ressort du monde (world/spring.js) : amortissement, dépassement, indépendance à la cadence, promesses.
import { describe, expect, it, vi } from 'vitest';
import {
  createSpring,
  dampingRatio,
  JUMP_DT,
  SUBSTEP,
  SPRING_PRESETS,
} from '../../front/src/world/spring.js';
import { World } from '../../front/src/world/World.js';

/**
 * Simule `seconds` secondes à `fps` images par seconde ; renvoie les valeurs relevées aux instants voulus.
 * @param {object} options
 * @param {number} fps
 * @param {number[]} at instants (s), multiples de 1/fps
 */
function run(options, fps, at) {
  const spring = createSpring({ value: 0, target: 0, ...options });
  spring.set(1);
  const out = [];
  let frame = 0;
  for (const t of at) {
    const frames = Math.round(t * fps);
    while (frame < frames) {
      spring.step(1 / fps);
      frame++;
    }
    out.push(spring.value);
  }
  return out;
}

/** Valeur maximale atteinte pendant `seconds`. */
function peak(options, seconds = 3) {
  const spring = createSpring({ value: 0, ...options });
  spring.set(1);
  let max = 0;
  for (let i = 0; i < seconds * 240; i++) max = Math.max(max, spring.step(1 / 240));
  return max;
}

describe('createSpring', () => {
  it('rejoint sa cible et se pose exactement dessus', () => {
    const spring = createSpring({ value: 0 });
    expect(spring.settled).toBe(true);
    spring.set(1);
    expect(spring.settled).toBe(false);
    for (let i = 0; i < 60 * 4; i++) spring.step(1 / 60);
    expect(spring.settled).toBe(true);
    expect(spring.value).toBe(1);
    expect(spring.velocity).toBe(0);
  });

  it('dépasse légèrement la cible quand il est sous-amorti, jamais quand il est critique', () => {
    const matter = peak(SPRING_PRESETS.matter) - 1;
    expect(matter).toBeGreaterThan(0.03);
    expect(matter).toBeLessThan(0.15);
    const flow = peak(SPRING_PRESETS.flow) - 1;
    expect(flow).toBeGreaterThan(0.01);
    expect(flow).toBeLessThan(0.08);
    // Amortissement critique : ζ = 1, aucun dépassement.
    const critical = { stiffness: 100, damping: 20, mass: 1 };
    expect(dampingRatio(critical)).toBeCloseTo(1, 6);
    expect(peak(critical)).toBeLessThanOrEqual(1 + 1e-6);
    // Plus d'amortissement : moins de dépassement.
    expect(peak({ stiffness: 140, damping: 22 })).toBeLessThan(peak({ stiffness: 140, damping: 12 }));
  });

  it('donne le même mouvement à 30, 60 et 144 images par seconde', () => {
    const at = [0.25, 0.5, 1, 1.5];
    for (const preset of [SPRING_PRESETS.matter, SPRING_PRESETS.snappy, SPRING_PRESETS.flow]) {
      // Instants communs à la grille des sous-pas : trajectoire identique (aux arrondis près).
      const a = run(preset, 30, [0.5, 1, 1.5]);
      const b = run(preset, 60, [0.5, 1, 1.5]);
      const d = run(preset, 240, [0.5, 1, 1.5]);
      for (let i = 0; i < a.length; i++) {
        expect(Math.abs(a[i] - b[i])).toBeLessThan(1e-9);
        expect(Math.abs(b[i] - d[i])).toBeLessThan(1e-9);
      }
      // 144 images par seconde : instants arrondis à 1/144 s, écart de l'ordre d'un sous-pas.
      const c = run(preset, 144, at);
      const ref = run(
        preset,
        240,
        at.map((t) => Math.round(t * 144) / 144),
      );
      for (let i = 0; i < at.length; i++) expect(Math.abs(c[i] - ref[i])).toBeLessThan(1e-2);
    }
  });

  it('donne la même valeur quel que soit le découpage du temps (images irrégulières)', () => {
    const regular = createSpring({ value: 0 });
    const jittery = createSpring({ value: 0 });
    regular.set(1);
    jittery.set(1);
    for (let i = 0; i < 60; i++) regular.step(1 / 60);
    // Même seconde en images de 7, 13, 21 et 19 ms, puis le reste.
    const steps = [0.007, 0.013, 0.021, 0.019];
    let total = 0;
    let n = 0;
    while (total + steps[n % 4] < 1) {
      jittery.step(steps[n % 4]);
      total += steps[n % 4];
      n++;
    }
    jittery.step(1 - total);
    expect(Math.abs(regular.value - jittery.value)).toBeLessThan(1e-6);
  });

  it('reste stable avec une raideur forte et des images longues (sous-pas fixes)', () => {
    const spring = createSpring({ stiffness: 3000, damping: 40, value: 0 });
    spring.set(1);
    for (let i = 0; i < 40; i++) {
      spring.step(1 / 15);
      expect(Number.isFinite(spring.value)).toBe(true);
      expect(Math.abs(spring.value)).toBeLessThan(3);
    }
    expect(spring.value).toBeCloseTo(1, 3);
    expect(SUBSTEP).toBeLessThanOrEqual(1 / 240);
  });

  it('garde son élan quand la cible change en route', () => {
    const spring = createSpring({ value: 0 });
    spring.set(1);
    for (let i = 0; i < 10; i++) spring.step(1 / 60);
    const velocity = spring.velocity;
    expect(velocity).toBeGreaterThan(0);
    spring.set(0);
    expect(spring.velocity).toBe(velocity);
    spring.step(1 / 60);
    // L'élan l'emporte encore un instant vers 1.
    expect(spring.velocity).toBeGreaterThan(0);
  });

  it('résout settle() à l’arrivée, et par false si la cible change ou au saut', async () => {
    const spring = createSpring({ value: 0 });
    await expect(spring.settle()).resolves.toBe(true);
    spring.set(1);
    const reached = spring.settle();
    for (let i = 0; i < 400; i++) spring.step(1 / 60);
    await expect(reached).resolves.toBe(true);

    spring.set(0);
    const interrupted = spring.settle();
    spring.step(1 / 60);
    spring.set(0.5);
    await expect(interrupted).resolves.toBe(false);

    const jumped = spring.settle();
    spring.jump(0.2);
    await expect(jumped).resolves.toBe(false);
    expect(spring.value).toBe(0.2);
    expect(spring.settled).toBe(true);

    spring.set(1);
    const cancelled = spring.settle();
    spring.cancel();
    await expect(cancelled).resolves.toBe(false);
  });

  it('pose la valeur sur sa cible pour une image figée (grand dt)', () => {
    const spring = createSpring({ value: 0 });
    spring.set(1);
    spring.step(JUMP_DT * 10);
    expect(spring.value).toBe(1);
    expect(spring.settled).toBe(true);
  });

  it('ignore les valeurs invalides', () => {
    const spring = createSpring({ stiffness: -1, damping: Number.NaN, mass: 0, value: Number.NaN });
    expect(spring.stiffness).toBe(SPRING_PRESETS.matter.stiffness);
    expect(spring.damping).toBe(SPRING_PRESETS.matter.damping);
    expect(spring.mass).toBe(1);
    expect(spring.value).toBe(0);
    spring.set(Number.NaN);
    expect(spring.target).toBe(0);
    spring.configure({ stiffness: 0, damping: -2, mass: 2 });
    expect(spring.stiffness).toBe(SPRING_PRESETS.matter.stiffness);
    expect(spring.mass).toBe(2);
    expect(spring.step(-1)).toBe(0);
  });
});

describe('World.createSpring', () => {
  it('avance les ressorts à chaque image, avant les objets, et les débranche', () => {
    const world = new World(document.createElement('canvas'));
    const onUpdate = vi.fn();
    const spring = world.createSpring({ value: 0, onUpdate });
    spring.set(1);
    world._stepSprings(1 / 60);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(spring.value).toBeGreaterThan(0);
    // Image figée : posé sur la cible.
    world._stepSprings(10);
    expect(spring.value).toBe(1);
    expect(onUpdate).toHaveBeenLastCalledWith(1);
    // Au repos : plus d'appel.
    world._stepSprings(1 / 60);
    expect(onUpdate).toHaveBeenCalledTimes(2);
    spring.set(0);
    spring.dispose();
    world._stepSprings(1 / 60);
    expect(onUpdate).toHaveBeenCalledTimes(2);
  });
});
