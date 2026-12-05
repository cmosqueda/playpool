import { describe, expect, it } from 'vitest';
import { escapeLike } from '../db/sqlUtils.js';
import { parseSearchIntent } from '../services/search.js';
import { matchesYearFilter, parseYearFilter } from '../services/tmdb.js';
import { resolveEmbedProviders } from '../services/providers.js';

describe('escapeLike', () => {
  it('escapes wildcard characters', () => {
    expect(escapeLike('100%_sure\\')).toBe('100\\%\\_sure\\\\');
    expect(escapeLike('plain')).toBe('plain');
  });
});

describe('parseSearchIntent', () => {
  it('extracts type and core query', () => {
    expect(parseSearchIntent('ghibli movies')).toMatchObject({
      coreQuery: 'ghibli',
      inferredType: 'movie',
      hasIntentModifier: true,
    });
    expect(parseSearchIntent('mappa anime')).toMatchObject({
      coreQuery: 'mappa',
      inferredType: 'anime',
    });
    expect(parseSearchIntent('best tv shows')).toMatchObject({ inferredType: 'tv' });
  });

  it('keeps plain queries untouched', () => {
    expect(parseSearchIntent('inception')).toEqual({
      rawQuery: 'inception',
      coreQuery: 'inception',
      inferredType: null,
      hasIntentModifier: false,
    });
  });

  it('falls back to the raw query when only stopwords remain', () => {
    expect(parseSearchIntent('movies').coreQuery).toBe('movies');
  });
});

describe('year filter', () => {
  it('parses years, decades and classic', () => {
    expect(parseYearFilter('2010')).toEqual({ minYear: 2010, maxYear: 2010, exactYear: 2010 });
    expect(parseYearFilter('1990s')).toEqual({ minYear: 1990, maxYear: 1999 });
    expect(parseYearFilter('classic')).toEqual({ minYear: 1900, maxYear: 1989 });
    expect(parseYearFilter('all')).toBeNull();
    expect(parseYearFilter('1800')).toBeNull();
    expect(parseYearFilter('abc')).toBeNull();
  });

  it('matches only items inside the range', () => {
    const f = parseYearFilter('2000s');
    expect(matchesYearFilter(2005, f)).toBe(true);
    expect(matchesYearFilter(2010, f)).toBe(false);
    expect(matchesYearFilter(null, f)).toBe(false);
    expect(matchesYearFilter(null, null)).toBe(true);
  });
});

describe('resolveEmbedProviders', () => {
  const base = { season: 2, episode: 3, audio: 'sub' as const };

  it('builds TMDB movie and tv URLs', () => {
    const movie = resolveEmbedProviders({ ...base, mediaType: 'movie', externalId: '603' });
    expect(movie.providers.find((p) => p.id === 'vidlink')?.embedUrl).toContain('/movie/603');

    const tv = resolveEmbedProviders({ ...base, mediaType: 'tv', externalId: '1396' });
    expect(tv.providers.find((p) => p.id === 'vidlink')?.embedUrl).toContain('/tv/1396/2/3');
  });

  it('uses the MAL endpoint for anime episodes', () => {
    const r = resolveEmbedProviders({
      ...base,
      mediaType: 'anime',
      externalId: '1',
      malId: 5114,
      audio: 'dub',
    });
    expect(r.providers.find((p) => p.id === 'vidlink')?.embedUrl).toContain('/anime/5114/3/dub');
  });

  it('prefers the TMDB movie pool for anime movies and adds VidLink Anime', () => {
    const r = resolveEmbedProviders({
      ...base,
      mediaType: 'anime',
      externalId: '1',
      malId: 100,
      tmdbId: 129,
      format: 'MOVIE',
    });
    expect(r.providers.find((p) => p.id === 'vidlink')?.embedUrl).toContain('/movie/129');
    expect(r.providers.some((p) => p.id === 'vidlink_anime')).toBe(true);
  });

  it('marks TMDB-only hosts unavailable without a TMDB mapping', () => {
    const r = resolveEmbedProviders({ ...base, mediaType: 'anime', externalId: '999999999' });
    expect(r.providers.find((p) => p.id === 'vidsrcto')?.available).toBe(false);
  });

  it('only returns safe custom HLS URLs', () => {
    const bad = resolveEmbedProviders({
      ...base,
      mediaType: 'movie',
      externalId: '1',
      customHlsUrl: 'http://127.0.0.1/a.m3u8',
    });
    expect(bad.hlsStreamUrl).toBeNull();
    const ok = resolveEmbedProviders({
      ...base,
      mediaType: 'movie',
      externalId: '1',
      customHlsUrl: 'https://cdn.example.com/a.m3u8',
    });
    expect(ok.hlsStreamUrl).toBe('https://cdn.example.com/a.m3u8');
  });
});
