// Son du site : préférence, désactivé par défaut, chargement à la demande, sprite (Howler remplacé par une doublure).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sprite from '../../front/src/audio/sprite.json';

// --- Doublure de Howler : enregistre les appels, « charge » le sprite au tour suivant. ---
const howlerState = vi.hoisted(() => ({ instances: [], nextId: 1000, failLoad: false }));

vi.mock('howler', () => {
  class FakeHowl {
    constructor(options) {
      this.options = options;
      this.calls = [];
      this.playingIds = new Set();
      howlerState.instances.push(this);
      setTimeout(() => (howlerState.failLoad ? options.onloaderror?.(null, 'échec') : options.onload?.()), 0);
    }
    play(name) {
      const id = ++howlerState.nextId;
      this.calls.push(['play', name]);
      this.playingIds.add(id);
      return id;
    }
    volume(value, id) {
      if (value === undefined || id === undefined) return 1;
      this.calls.push(['volume', value, id]);
      return this;
    }
    rate(value, id) {
      this.calls.push(['rate', value, id]);
      return this;
    }
    loop(value, id) {
      this.calls.push(['loop', value, id]);
      return this;
    }
    fade(from, to, duration, id) {
      this.calls.push(['fade', from, to, duration, id]);
      return this;
    }
    stop(id) {
      this.calls.push(['stop', id]);
      this.playingIds.delete(id);
      return this;
    }
    playing(id) {
      return this.playingIds.has(id);
    }
    unload() {
      this.calls.push(['unload']);
    }
  }
  const Howler = { volume: vi.fn(), mute: vi.fn() };
  return { Howl: FakeHowl, Howler };
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 5));

async function freshSound() {
  vi.resetModules();
  const module = await import('../../front/src/audio/sound.js');
  module.initSound();
  return module;
}

beforeEach(() => {
  localStorage.clear();
  howlerState.instances.length = 0;
  howlerState.failLoad = false;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('sprite.json', () => {
  it('décrit les sept sons attendus, sans chevauchement, la nappe seule en boucle', () => {
    expect(Object.keys(sprite)).toEqual([
      'ambient',
      'probe',
      'shock',
      'ignite',
      'dissolve',
      'shatter',
      'recompose',
    ]);
    let end = 0;
    for (const [name, [start, duration, loop]] of Object.entries(sprite)) {
      expect(start).toBeGreaterThanOrEqual(end);
      expect(duration).toBeGreaterThan(0);
      expect(Boolean(loop)).toBe(name === 'ambient');
      end = start + duration;
    }
    // Nappe de 8 à 12 s (THE_PLAN §3.5 : sons courts, nappe en boucle).
    expect(sprite.ambient[1]).toBeGreaterThanOrEqual(8000);
    expect(sprite.ambient[1]).toBeLessThanOrEqual(12000);
  });
});

describe('audio/engine.js (Howler)', () => {
  it('convertit les positions au format de Howler', async () => {
    const { toHowlerSprite } = await import('../../front/src/audio/engine.js');
    expect(toHowlerSprite({ a: [0, 100, true], b: [400, 50] })).toEqual({ a: [0, 100, true], b: [400, 50] });
  });

  it('crée un seul Howl en Web Audio, WebM puis MP3, avec le sprite', async () => {
    const { createEngine, SOUND_NAMES } = await import('../../front/src/audio/engine.js');
    const engine = createEngine();
    await engine.ready;
    expect(howlerState.instances).toHaveLength(1);
    const { options } = howlerState.instances[0];
    expect(options.src).toEqual(['/audio/tekkos-sprite.webm', '/audio/tekkos-sprite.mp3']);
    expect(options.html5).toBe(false);
    expect(Object.keys(options.sprite)).toEqual(SOUND_NAMES);
    expect(options.sprite.probe).toEqual(sprite.probe);
    engine.dispose();
  });

  it('joue un son par son nom, avec volume et vitesse bornés ; ignore un nom inconnu', async () => {
    const { createEngine } = await import('../../front/src/audio/engine.js');
    const engine = createEngine();
    await engine.ready;
    const howl = howlerState.instances[0];

    const id = engine.play('shock', { volume: 3, rate: 9 });
    expect(howl.calls).toContainEqual(['play', 'shock']);
    expect(howl.calls).toContainEqual(['volume', 1, id]);
    expect(howl.calls).toContainEqual(['rate', 2, id]);
    expect(engine.isPlaying('shock')).toBe(true);

    expect(engine.play('inconnu')).toBeNull();
    expect(howl.calls.filter(([verb]) => verb === 'play')).toHaveLength(1);
    engine.dispose();
  });

  it('une seule nappe à la fois ; stopEffects épargne la boucle ; stop() arrête tout', async () => {
    vi.useFakeTimers();
    const { createEngine } = await import('../../front/src/audio/engine.js');
    const engine = createEngine();
    vi.advanceTimersByTime(1);
    await engine.ready;
    const howl = howlerState.instances[0];

    const ambient = engine.loop('ambient');
    expect(engine.loop('ambient')).toBe(ambient);
    expect(howl.calls.filter(([verb, name]) => verb === 'play' && name === 'ambient')).toHaveLength(1);

    const probe = engine.play('probe');
    engine.stopEffects();
    expect(howl.calls).toContainEqual(['stop', probe]);
    expect(engine.isPlaying('ambient')).toBe(true);

    engine.stop();
    vi.advanceTimersByTime(300);
    expect(howl.calls).toContainEqual(['stop', ambient]);
    expect(engine.isPlaying('ambient')).toBe(false);
    engine.dispose();
    vi.useRealTimers();
  });

  it('rejette ready si le sprite ne se charge pas', async () => {
    howlerState.failLoad = true;
    const { createEngine } = await import('../../front/src/audio/engine.js');
    const engine = createEngine();
    await expect(engine.ready).rejects.toThrow();
    engine.dispose();
  });
});

describe('audio/sound.js', () => {
  it('est désactivé par défaut, sans rien charger', async () => {
    const sound = await freshSound();
    expect(sound.isEnabled()).toBe(false);
    expect(sound.readPreference()).toBe(false);
    sound.play('probe');
    window.dispatchEvent(new CustomEvent('tekkos:sound', { detail: { name: 'probe' } }));
    await flush();
    expect(howlerState.instances).toHaveLength(0);
  });

  it('active le son : préférence mémorisée, Howler chargé, nappe et son de confirmation', async () => {
    const sound = await freshSound();
    await sound.setEnabled(true);
    expect(localStorage.getItem('tekkos.sound')).toBe('on');
    expect(sound.isEnabled()).toBe(true);
    expect(howlerState.instances).toHaveLength(1);
    const plays = howlerState.instances[0].calls.filter(([verb]) => verb === 'play').map(([, name]) => name);
    expect(plays).toEqual(['ambient', 'ignite']);
  });

  it('relit la préférence, mais attend un geste avant de jouer', async () => {
    localStorage.setItem('tekkos.sound', 'on');
    const sound = await freshSound();
    expect(sound.isEnabled()).toBe(true);
    sound.play('probe');
    await flush();
    expect(howlerState.instances).toHaveLength(0);

    document.dispatchEvent(new Event('pointerdown'));
    await flush();
    await flush();
    expect(howlerState.instances).toHaveLength(1);
    const howl = howlerState.instances[0];
    expect(howl.calls).toContainEqual(['play', 'ambient']);

    window.dispatchEvent(new CustomEvent('tekkos:sound', { detail: { name: 'shatter', rate: 1.2 } }));
    expect(howl.calls).toContainEqual(['play', 'shatter']);
  });

  it('ignore play quand le son est coupé, et coupe tout à la désactivation', async () => {
    const sound = await freshSound();
    await sound.setEnabled(true);
    const howl = howlerState.instances[0];
    await sound.setEnabled(false);
    expect(localStorage.getItem('tekkos.sound')).toBe('off');
    expect(howl.calls.some(([verb]) => verb === 'stop')).toBe(true);

    const before = howl.calls.length;
    sound.play('probe');
    window.dispatchEvent(new CustomEvent('tekkos:sound', { detail: { name: 'probe' } }));
    expect(howl.calls.slice(before).some(([verb]) => verb === 'play')).toBe(false);
  });

  it('arrête les sons de séquence à la navigation et à Échap, pas la nappe', async () => {
    const sound = await freshSound();
    await sound.setEnabled(true);
    const howl = howlerState.instances[0];
    const ambientId = [...howl.playingIds][0];

    sound.play('probe');
    const probeId = howlerState.nextId;
    window.dispatchEvent(new CustomEvent('tekkos:navigate', { detail: { page: 'chat', from: 'documents' } }));
    expect(howl.calls).toContainEqual(['stop', probeId]);

    sound.play('shock');
    const shockId = howlerState.nextId;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(howl.calls).toContainEqual(['stop', shockId]);
    expect(howl.playing(ambientId)).toBe(true);
  });

  it('reste silencieux et réessayable si le chargement échoue', async () => {
    howlerState.failLoad = true;
    const sound = await freshSound();
    await expect(sound.setEnabled(true)).resolves.toBeUndefined();
    expect(sound.isEnabled()).toBe(true);
    howlerState.failLoad = false;
    sound.play('probe');
    await flush();
    await flush();
    expect(howlerState.instances.at(-1).calls).toContainEqual(['play', 'probe']);
  });

  it('tolère un localStorage indisponible', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    const sound = await freshSound();
    expect(sound.isEnabled()).toBe(false);
    await expect(sound.setEnabled(true)).resolves.toBeUndefined();
    expect(sound.isEnabled()).toBe(true);
  });
});

describe('ui/sound-toggle.js', () => {
  it('affiche le bouton, reflète l’état par aria-pressed et bascule au clic', async () => {
    vi.resetModules();
    document.body.innerHTML =
      '<button type="button" data-sound-toggle aria-pressed="false" hidden><span>Son</span></button>';
    const { initSoundToggle } = await import('../../front/src/ui/sound-toggle.js');
    initSoundToggle();
    const button = document.querySelector('[data-sound-toggle]');
    expect(button.hidden).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');

    button.querySelector('span').click();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('tekkos.sound')).toBe('on');

    // En-tête remplacé par htmx : le nouveau bouton reprend l'état.
    document.body.innerHTML =
      '<button type="button" data-sound-toggle aria-pressed="false" hidden>Son</button>';
    document.dispatchEvent(new Event('htmx:afterSettle'));
    const next = document.querySelector('[data-sound-toggle]');
    expect(next.hidden).toBe(false);
    expect(next.getAttribute('aria-pressed')).toBe('true');

    next.click();
    expect(next.getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('tekkos.sound')).toBe('off');
    await flush();
  });
});
