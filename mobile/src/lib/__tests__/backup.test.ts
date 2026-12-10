import { describe, expect, it } from 'vitest';
import { BackupError, parseBackup } from '../backup';

const title = { mediaType: 'tv', externalId: '1396', title: 'Breaking Bad', posterUrl: null, backdropUrl: null, releaseYear: 2008, rating: 9, genres: ['Drama'] };
const bundle = (over: object = {}) => JSON.stringify({
  version: 2, exportedAt: 'x',
  watchlist: [{ id: 'tv:1396', ...title, addedAt: 5 }],
  playlists: [{ id: 'playlist-to-watch', name: 'To Watch', description: '', createdAt: 1, updatedAt: 2, items: [{ id: 'movie:1', mediaType: 'movie', externalId: '1', title: 'M', posterUrl: null, backdropUrl: null, releaseYear: null, rating: null, genres: [], addedAt: 3 }] }],
  watchHistory: [{ id: 'tv:1396', ...title, season: 2, episode: 3, audio: 'sub', provider: 'vidlink', progressSeconds: 100, durationSeconds: 50, updatedAt: 9 }],
  savedHlsStreams: [{ id: 's1', title: 'ok', streamUrl: 'https://a.test/x.m3u8', addedAt: 1 }, { id: 's2', title: 'http', streamUrl: 'http://a.test/x.m3u8', addedAt: 1 }],
  ...over,
});

describe('parseBackup', () => {
  it('parses a v2 backup, collects titles, clamps progress and skips non-HTTPS streams', () => {
    const b = parseBackup(bundle());
    expect(b.titles.map((t) => t.id).sort()).toEqual(['movie:1', 'tv:1396']);
    expect(b.history[0].progressSeconds).toBe(50);
    expect(b.episodePlayback).toEqual([{ mediaId: 'tv:1396', season: 2, episode: 3, progressSeconds: 50, durationSeconds: 50 }]);
    expect(b.streams).toHaveLength(1);
    expect(b.skipped).toBe(1);
  });

  it('accepts v1 with missing sections', () => {
    const b = parseBackup(JSON.stringify({ version: 1, exportedAt: 'x', watchlist: [{ id: 'tv:1396', ...title, addedAt: 1 }] }));
    expect(b.watchlist).toHaveLength(1);
  });

  it.each([
    ['not json', '{nope'],
    ['wrong version', JSON.stringify({ version: 3 })],
    ['array root', '[]'],
    ['bad watchlist entry', bundle({ watchlist: [{ id: 'x' }] })],
    ['bad media type', bundle({ watchlist: [{ id: 'x:1', ...title, mediaType: 'book', addedAt: 1 }] })],
    ['list expected', bundle({ playlists: {} })],
    ['orphan progress', bundle({ episodePlayback: [{ mediaId: 'tv:404', season: 1, episode: 1, progressSeconds: 1, durationSeconds: 2 }] })],
  ])('rejects %s', (_name, text) => {
    expect(() => parseBackup(text)).toThrow(BackupError);
  });
});
