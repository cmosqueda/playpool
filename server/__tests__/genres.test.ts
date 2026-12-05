import { afterEach, describe, expect, it, vi } from 'vitest';
import { matchesGenre, normalizeGenre } from '../services/genres.js';

describe('matchesGenre', () => {
  it('matches exact genres case- and punctuation-insensitively', () => {
    expect(matchesGenre(['Action', 'Drama'], 'action')).toBe(true);
    expect(matchesGenre(['Sci-Fi'], 'sci fi')).toBe(true);
    expect(matchesGenre(['Sci-Fi'], 'SciFi')).toBe(true);
  });

  it('never matches on substrings', () => {
    expect(matchesGenre(['Adventure Time'], 'adventure')).toBe(false);
    expect(matchesGenre(['Inaction'], 'action')).toBe(false);
    expect(matchesGenre(['Warlock'], 'war')).toBe(false);
    expect(matchesGenre(['Romantic Comedy'], 'comedy')).toBe(false);
  });

  it('treats TMDB compound genres as their components', () => {
    expect(matchesGenre(['Action & Adventure'], 'Action')).toBe(true);
    expect(matchesGenre(['Action & Adventure'], 'Adventure')).toBe(true);
    expect(matchesGenre(['Sci-Fi & Fantasy'], 'Fantasy')).toBe(true);
    expect(matchesGenre(['Sci-Fi & Fantasy'], 'Sci-Fi')).toBe(true);
    expect(matchesGenre(['Action & Adventure'], 'Drama')).toBe(false);
  });

  it('handles empty input', () => {
    expect(matchesGenre([], 'action')).toBe(false);
    expect(matchesGenre(['Action'], '')).toBe(true);
    expect(normalizeGenre('Sci-Fi')).toBe('scifi');
  });
});

describe('runInBackground', () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock('@vercel/functions');
  });

  it('hands the guarded promise to waitUntil and swallows task errors', async () => {
    const waitUntil = vi.fn();
    vi.doMock('@vercel/functions', () => ({ waitUntil }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { runInBackground } = await import('../services/background.js');

    const failing = Promise.reject(new Error('boom'));
    runInBackground(failing);

    expect(waitUntil).toHaveBeenCalledTimes(1);
    await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('still runs the task when waitUntil throws (non-Vercel)', async () => {
    vi.doMock('@vercel/functions', () => ({
      waitUntil: () => {
        throw new Error('no context');
      },
    }));
    const { runInBackground } = await import('../services/background.js');
    let ran = false;
    expect(() => runInBackground(Promise.resolve().then(() => (ran = true)))).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    expect(ran).toBe(true);
  });
});
