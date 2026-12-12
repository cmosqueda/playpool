import { Capacitor } from '@capacitor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApiUrl } from '../apiUrl';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('buildApiUrl', () => {
  it('uses the browser origin even when an Android override is configured', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } });
    vi.stubEnv('VITE_PLAYPOOL_API_ORIGIN', 'https://staging.example');

    expect(buildApiUrl('/api/catalog', { q: 'A & B', page: 1, genre: '' }))
      .toBe('http://localhost:5173/api/catalog?q=A+%26+B&page=1');
  });

  it('uses the production API from the native bundle', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.stubEnv('VITE_PLAYPOOL_API_ORIGIN', '');

    expect(buildApiUrl('/api/health')).toBe('https://playpool-stream.vercel.app/api/health');
  });

  it('uses the native override for nested media URLs and relative playlist entries', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.stubEnv('VITE_PLAYPOOL_API_ORIGIN', 'https://staging.example/');
    const upstream = 'https://stream.example/movie.m3u8?key=abc&lang=en';
    const relay = new URL(buildApiUrl('/api/hls/proxy', { url: upstream }));

    expect(relay.origin).toBe('https://staging.example');
    expect(relay.searchParams.get('url')).toBe(upstream);
    expect(new URL('/api/hls/proxy?url=segment', relay).origin).toBe(relay.origin);
    expect(new URL(buildApiUrl('/api/subtitles/file', { url: upstream })).origin).toBe(relay.origin);
  });
});
