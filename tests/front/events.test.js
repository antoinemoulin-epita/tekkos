import { describe, expect, it, vi } from 'vitest';
import { emit, on, once } from '../../front/src/bridge/events.js';

describe('bus tekkos:*', () => {
  it('transmet le detail aux écouteurs et permet de se désabonner', () => {
    const handler = vi.fn();
    const off = on('test', handler);
    emit('test', { a: 1 });
    off();
    emit('test', { a: 2 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ a: 1 });
  });

  it('once se résout au premier événement', async () => {
    const promise = once('ready');
    emit('ready', { quality: 'haute' });
    await expect(promise).resolves.toEqual({ quality: 'haute' });
  });

  it('once échoue après le délai', async () => {
    vi.useFakeTimers();
    const promise = once('jamais', { timeout: 100 });
    vi.advanceTimersByTime(101);
    await expect(promise).rejects.toThrow('tekkos:jamais');
    vi.useRealTimers();
  });

  it('once est annulable par un AbortSignal', async () => {
    const controller = new AbortController();
    const promise = once('jamais', { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });
});
