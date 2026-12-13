import { describe, expect, it } from 'vitest';
import { BackupFileError, sanitizeBackup } from '../backupFile';

const title = { id: 'movie:1', mediaType: 'movie', externalId: '1', title: 'A', posterUrl: null, backdropUrl: null, releaseYear: 2020, rating: 7, genres: [] };

// Shape produced by the Expo app's buildBackup (mobile/src/lib/backup.ts).
const expoBackup = {
  version: 2,
  app: 'PlayPool',
  exportedAt: '2026-12-01T00:00:00.000Z',
  preferences: { preferredAudio: 'sub', autoNextEpisode: true, theme: 'opal', renderQuality: 'high' },
  watchlist: [{ ...title, addedAt: 1 }],
  playlists: [{ id: 'p1', name: 'Fav', description: '', createdAt: 1, updatedAt: 2, items: [{ ...title, addedAt: 1 }] }],
  watchHistory: [{ ...title, season: 0, episode: 0, audio: 'sub', provider: 'vidlink', progressSeconds: 10, durationSeconds: 100, updatedAt: 3 }],
  episodePlayback: [{ mediaId: 'tv:2', season: 1, episode: 2, progressSeconds: 5, durationSeconds: 50 }],
  savedEpisodes: [{ mediaId: 'tv:2', mediaType: 'tv', externalId: '2', mediaTitle: 'S', season: 1, episode: 2, title: 'E', thumbnailUrl: null, savedAt: 4 }],
  savedHlsStreams: [{ id: 's1', title: 'Stream', streamUrl: 'https://example.com/a.m3u8', addedAt: 5 }],
};

describe('sanitizeBackup', () => {
  it('accepts a backup exported by the Expo app without dropping anything', () => {
    const { bundle, skipped } = sanitizeBackup(JSON.stringify(expoBackup));
    expect(skipped).toBe(0);
    expect(bundle.watchlist).toHaveLength(1);
    expect(bundle.playlists?.[0].items).toHaveLength(1);
    expect(bundle.watchHistory).toHaveLength(1);
    expect(bundle.episodePlayback).toHaveLength(1);
    expect(bundle.savedEpisodes).toHaveLength(1);
    expect(bundle.savedHlsStreams).toHaveLength(1);
    expect(bundle.preferences).toMatchObject({ preferredAudio: 'sub' });
  });

  it('drops malformed entries and counts them', () => {
    const bad = { ...expoBackup, watchlist: [{ ...title, addedAt: 1 }, { id: 5 }, null], savedHlsStreams: [{ id: 'x', streamUrl: 'javascript:alert(1)' }] };
    const { bundle, skipped } = sanitizeBackup(JSON.stringify(bad));
    expect(bundle.watchlist).toHaveLength(1);
    expect(bundle.savedHlsStreams).toHaveLength(0);
    expect(skipped).toBe(3);
  });

  it('rejects files that are not a v1/v2 backup', () => {
    expect(() => sanitizeBackup('not json')).toThrow(BackupFileError);
    expect(() => sanitizeBackup(JSON.stringify({ version: 3 }))).toThrow(BackupFileError);
    expect(() => sanitizeBackup(JSON.stringify([]))).toThrow(BackupFileError);
    expect(() => sanitizeBackup(JSON.stringify({ version: 2, watchlist: 'x' }))).toThrow(BackupFileError);
  });
});
