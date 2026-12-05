import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSwrCache } from '../services/responseCache.js';

const opts = { ttlMs: 1000, staleMs: 5000 };

describe('createSwrCache', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('serves fresh hits without calling the loader again', async () => {
    const cache = createSwrCache<number>();
    const loader = vi.fn().mockResolvedValue(1);
    expect(await cache.get('k', loader, opts)).toBe(1);
    expect(await cache.get('k', loader, opts)).toBe(1);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('de-duplicates concurrent loads of the same key', async () => {
    const cache = createSwrCache<number>();
    const loader = vi.fn().mockResolvedValue(7);
    const results = await Promise.all([
      cache.get('k', loader, opts),
      cache.get('k', loader, opts),
      cache.get('k', loader, opts),
    ]);
    expect(results).toEqual([7, 7, 7]);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('returns stale data instantly and refreshes in the background', async () => {
    const cache = createSwrCache<string>();
    const loader = vi.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new');
    await cache.get('k', loader, opts);

    vi.advanceTimersByTime(2000);
    expect(await cache.get('k', loader, opts)).toBe('old');
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(await cache.get('k', loader, opts)).toBe('new');
  });

  it('reloads synchronously once the stale window has passed', async () => {
    const cache = createSwrCache<string>();
    const loader = vi.fn().mockResolvedValueOnce('a').mockResolvedValueOnce('b');
    await cache.get('k', loader, opts);
    vi.advanceTimersByTime(10_000);
    expect(await cache.get('k', loader, opts)).toBe('b');
  });

  it('never caches errors', async () => {
    const cache = createSwrCache<number>();
    const loader = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(3);
    await expect(cache.get('k', loader, opts)).rejects.toThrow('down');
    expect(await cache.get('k', loader, opts)).toBe(3);
  });

  it('honors ttlFor so degraded results expire sooner', async () => {
    const cache = createSwrCache<{ source: string }>();
    const loader = vi
      .fn()
      .mockResolvedValueOnce({ source: 'mock' })
      .mockResolvedValueOnce({ source: 'live' });
    const o = { ...opts, staleMs: 0, ttlFor: (v: { source: string }) => (v.source === 'mock' ? 100 : 1000) };
    await cache.get('k', loader, o);
    vi.advanceTimersByTime(200);
    expect((await cache.get('k', loader, o)).source).toBe('live');
  });
});
