import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createGovernor,
  detectQuality,
  getQuality,
  isLevel,
  lowerLevel,
  pickLevel,
  setQuality,
} from '../../front/src/boot/quality.js';

const M1 = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)';
const M4_PRO = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version)';
const INTEL = 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const NVIDIA =
  'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002520) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const SWIFTSHADER =
  'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)';
const LLVMPIPE = 'llvmpipe (LLVM 15.0.7, 256 bits)';

const desktop = { webgl2: true, touch: false, width: 1440, cores: 8, memory: 8 };

describe('pickLevel : profil vers niveau', () => {
  it.each([
    ['puce Apple Pro', { ...desktop, renderer: M4_PRO }, 'ultra', 'apple-pro'],
    ['GPU dédié', { ...desktop, renderer: NVIDIA }, 'ultra', 'dedicated-gpu'],
    ['puce Apple de base', { ...desktop, renderer: M1 }, 'haute', 'default'],
    ['GPU intégré Intel', { ...desktop, renderer: INTEL }, 'haute', 'default'],
    ['rendu logiciel SwiftShader', { ...desktop, renderer: SWIFTSHADER }, 'repli', 'software'],
    ['rendu logiciel llvmpipe', { ...desktop, renderer: LLVMPIPE }, 'repli', 'software'],
    ['pas de WebGL2', { ...desktop, webgl2: false, renderer: '' }, 'repli', 'no-webgl2'],
    ['tactile étroit', { ...desktop, renderer: M4_PRO, touch: true, width: 390 }, 'basse', 'small-touch'],
    [
      'tactile large (tablette paysage)',
      { ...desktop, renderer: M1, touch: true, width: 1180 },
      'haute',
      'default',
    ],
    ['4 cœurs', { ...desktop, renderer: NVIDIA, cores: 4 }, 'basse', 'few-cores'],
    ['4 Go annoncés', { ...desktop, renderer: NVIDIA, memory: 4 }, 'basse', 'low-memory'],
    [
      'mémoire inconnue (Safari, Firefox)',
      { ...desktop, renderer: M1, memory: undefined },
      'haute',
      'default',
    ],
  ])('%s', (_label, profile, level, reason) => {
    expect(pickLevel(profile)).toEqual({ level, reason });
  });

  it('respecte le niveau demandé dans l’URL ou mémorisé, même sur rendu logiciel', () => {
    expect(
      pickLevel({ ...desktop, renderer: SWIFTSHADER, forced: { level: 'haute', source: 'url' } }),
    ).toEqual({
      level: 'haute',
      reason: 'url',
    });
    expect(pickLevel({ ...desktop, renderer: NVIDIA, forced: { level: 'basse', source: 'stored' } })).toEqual(
      {
        level: 'basse',
        reason: 'stored',
      },
    );
  });

  it('passe en repli si WebGL2 manque, quel que soit le niveau demandé', () => {
    expect(pickLevel({ webgl2: false, forced: { level: 'ultra', source: 'url' } })).toEqual({
      level: 'repli',
      reason: 'no-webgl2',
    });
  });

  it('ignore un niveau demandé invalide', () => {
    expect(pickLevel({ ...desktop, renderer: M1, forced: { level: 'max', source: 'url' } }).level).toBe(
      'haute',
    );
  });

  it('applique le plafond du gouverneur, jamais au-dessus du niveau détecté', () => {
    expect(pickLevel({ ...desktop, renderer: NVIDIA, cap: 'haute' })).toEqual({
      level: 'haute',
      reason: 'governor',
    });
    expect(pickLevel({ ...desktop, renderer: M1, cap: 'ultra' }).level).toBe('haute');
    expect(pickLevel({ ...desktop, renderer: NVIDIA, cap: 'repli' }).level).toBe('ultra');
  });
});

describe('niveaux', () => {
  it('reconnaît les quatre niveaux et descend d’un cran', () => {
    expect(isLevel('ultra')).toBe(true);
    expect(isLevel('auto')).toBe(false);
    expect(lowerLevel('ultra')).toBe('haute');
    expect(lowerLevel('basse')).toBe('repli');
    expect(lowerLevel('repli')).toBe(null);
  });
});

describe('détection et changement de niveau', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    // Profil GPU déjà sondé dans la session : jsdom n'a pas WebGL.
    sessionStorage.setItem('tekkos.gpu', JSON.stringify({ webgl2: true, renderer: M1 }));
  });

  it('?quality=repli ne crée aucun contexte WebGL', () => {
    sessionStorage.clear();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    expect(detectQuality({ search: '?quality=repli' })).toEqual({ level: 'repli', reason: 'url' });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('setQuality émet tekkos:quality et mémorise le choix du menu', () => {
    detectQuality({ search: '?quality=haute' });
    const seen = [];
    const listener = (event) => seen.push(event.detail);
    window.addEventListener('tekkos:quality', listener);
    expect(setQuality('basse', 'user')).toBe(true);
    expect(setQuality('basse', 'user')).toBe(false);
    window.removeEventListener('tekkos:quality', listener);
    expect(seen).toEqual([{ quality: 'basse', reason: 'user' }]);
    expect(getQuality()).toBe('basse');
    expect(localStorage.getItem('tekkos.quality')).toBe('basse');
  });

  it('le gouverneur plafonne la session sans toucher au choix mémorisé', () => {
    detectQuality({ search: '?quality=ultra' });
    setQuality('haute', 'governor');
    expect(sessionStorage.getItem('tekkos.quality.cap')).toBe('haute');
    expect(sessionStorage.getItem('tekkos.quality.downgrades')).toBe('1');
    expect(localStorage.getItem('tekkos.quality')).toBe(null);
  });

  it('detectQuality({ commit: false }) ne change pas le niveau courant', () => {
    detectQuality({ search: '?quality=basse' });
    detectQuality({ search: '?quality=ultra', commit: false });
    expect(getQuality()).toBe('basse');
  });
});

describe('gouverneur d’images par seconde', () => {
  const feed = (governor, frameMs, totalMs) => {
    let asked = false;
    for (let t = 0; t < totalMs; t += frameMs) asked = governor.sample(frameMs) || asked;
    return asked;
  };

  it('ne baisse pas à 60 i/s', () => {
    expect(feed(createGovernor(), 16.7, 10000)).toBe(false);
  });

  it('baisse quand la médiane dépasse 22 ms sur 2 s', () => {
    const governor = createGovernor();
    expect(feed(governor, 30, 4000)).toBe(true);
    expect(governor.downgrades).toBe(1);
  });

  it('ignore la période de chauffe et les images aberrantes', () => {
    const governor = createGovernor({ warmupMs: 1500 });
    expect(feed(governor, 40, 1400)).toBe(false);
    expect(governor.sample(5000)).toBe(false);
  });

  it('ne baisse pas plus de 2 fois par session', () => {
    const governor = createGovernor({ downgradesSoFar: 1 });
    expect(feed(governor, 40, 6000)).toBe(true);
    expect(feed(governor, 40, 20000)).toBe(false);
    expect(governor.downgrades).toBe(2);
  });
});
