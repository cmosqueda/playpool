import type { AudioTrack, EmbedProviderId, MediaType } from '../../../shared/types';

/** Backup bundles written by PlayPool web (v1, v2) and by this app (v2). */
export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;
const MAX_ENTRIES = 20_000;

export type BackupTitle = {
  id: string;
  externalId: string;
  mediaType: MediaType;
  title: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  releaseYear: number | null;
  rating: number | null;
  genres: string[];
};

export type ParsedBackup = {
  titles: BackupTitle[];
  watchlist: { mediaId: string; addedAt: number }[];
  playlists: {
    id: string; name: string; description: string; createdAt: number; updatedAt: number;
    items: { mediaId: string; addedAt: number }[];
  }[];
  savedEpisodes: { mediaId: string; season: number; episode: number; title: string; thumbnailUrl: string | null; savedAt: number }[];
  history: {
    mediaId: string; season: number; episode: number; audio: AudioTrack; provider: EmbedProviderId | 'hls';
    progressSeconds: number; durationSeconds: number; updatedAt: number;
  }[];
  episodePlayback: { mediaId: string; season: number; episode: number; progressSeconds: number; durationSeconds: number }[];
  streams: { id: string; title: string; streamUrl: string; addedAt: number }[];
  preferences: { preferredAudio?: AudioTrack; autoNextEpisode?: boolean; theme?: string; renderQuality?: string };
  /** Entries that were valid but not usable on mobile (for example non-HTTPS streams). */
  skipped: number;
};

export class BackupError extends Error {}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const fail = (where: string, why: string): never => { throw new BackupError(`${where}: ${why}`); };

function str(o: Obj, key: string, where: string): string {
  const v = o[key];
  if (typeof v !== 'string' || !v.trim()) fail(where, `"${key}" must be a non-empty string.`);
  return (v as string).trim();
}
function optStr(o: Obj, key: string, where: string): string | null {
  const v = o[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') fail(where, `"${key}" must be text.`);
  return v as string;
}
function num(o: Obj, key: string, where: string, fallback?: number): number {
  const v = o[key];
  if (v === undefined || v === null) {
    if (fallback !== undefined) return fallback;
    fail(where, `"${key}" is required.`);
  }
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(where, `"${key}" must be a number.`);
  return v as number;
}
function optNum(o: Obj, key: string, where: string): number | null {
  const v = o[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(where, `"${key}" must be a number.`);
  return v as number;
}
const positive = (n: number) => Math.max(1, Math.floor(n));
const seconds = (n: number) => Math.max(0, n);

function mediaType(o: Obj, where: string): MediaType {
  const v = o.mediaType;
  if (v !== 'movie' && v !== 'tv' && v !== 'anime') fail(where, '"mediaType" must be movie, tv or anime.');
  return v as MediaType;
}

function list(bundle: Obj, key: string): unknown[] {
  const v = bundle[key];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) fail(key, 'must be a list.');
  if ((v as unknown[]).length > MAX_ENTRIES) fail(key, 'has too many entries.');
  return v as unknown[];
}

function entry(value: unknown, where: string): Obj {
  if (!isObj(value)) fail(where, 'must be an object.');
  return value as Obj;
}

function titleFrom(o: Obj, where: string, idKey: string, titleKey: string): BackupTitle {
  const type = mediaType(o, where);
  const id = str(o, idKey, where);
  const externalId = str(o, 'externalId', where);
  const genres = o.genres;
  if (genres !== undefined && genres !== null && (!Array.isArray(genres) || genres.some((g) => typeof g !== 'string'))) {
    fail(where, '"genres" must be a list of text.');
  }
  return {
    id, externalId, mediaType: type,
    title: str(o, titleKey, where),
    posterUrl: optStr(o, 'posterUrl', where) ?? optStr(o, 'thumbnailUrl', where),
    backdropUrl: optStr(o, 'backdropUrl', where),
    releaseYear: optNum(o, 'releaseYear', where),
    rating: optNum(o, 'rating', where),
    genres: (genres as string[] | undefined | null) ?? [],
  };
}

/** Validates a whole backup before anything is written. Throws BackupError on the first problem. */
export function parseBackup(text: string): ParsedBackup {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError('This file is too large to be a PlayPool backup.');
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new BackupError('This file is not valid JSON.');
  }
  if (!isObj(raw)) throw new BackupError('This is not a PlayPool backup.');
  if (raw.version !== 1 && raw.version !== 2) throw new BackupError('Unsupported backup version. Expected a PlayPool v1 or v2 backup.');

  const out: ParsedBackup = {
    titles: [], watchlist: [], playlists: [], savedEpisodes: [], history: [], episodePlayback: [],
    streams: [], preferences: {}, skipped: 0,
  };
  const titles = new Map<string, BackupTitle>();
  const addTitle = (t: BackupTitle) => { if (!titles.has(t.id)) titles.set(t.id, t); };

  list(raw, 'watchlist').forEach((value, i) => {
    const where = `watchlist #${i + 1}`;
    const o = entry(value, where);
    const t = titleFrom(o, where, 'id', 'title');
    addTitle(t);
    out.watchlist.push({ mediaId: t.id, addedAt: num(o, 'addedAt', where, 0) });
  });

  list(raw, 'playlists').forEach((value, i) => {
    const where = `playlist #${i + 1}`;
    const o = entry(value, where);
    const items = o.items === undefined ? [] : o.items;
    if (!Array.isArray(items)) fail(where, '"items" must be a list.');
    out.playlists.push({
      id: str(o, 'id', where),
      name: str(o, 'name', where),
      description: optStr(o, 'description', where) ?? '',
      createdAt: num(o, 'createdAt', where, 0),
      updatedAt: num(o, 'updatedAt', where, 0),
      items: (items as unknown[]).map((item, j) => {
        const w = `${where} item #${j + 1}`;
        const io = entry(item, w);
        const t = titleFrom(io, w, 'id', 'title');
        addTitle(t);
        return { mediaId: t.id, addedAt: num(io, 'addedAt', w, 0) };
      }),
    });
  });

  list(raw, 'savedEpisodes').forEach((value, i) => {
    const where = `saved episode #${i + 1}`;
    const o = entry(value, where);
    const mediaId = str(o, 'mediaId', where);
    const type = mediaType(o, where);
    const externalId = str(o, 'externalId', where);
    addTitle({
      id: mediaId, externalId, mediaType: type, title: str(o, 'mediaTitle', where),
      posterUrl: null, backdropUrl: null, releaseYear: null, rating: null, genres: [],
    });
    const season = positive(num(o, 'season', where));
    const episode = positive(num(o, 'episode', where));
    out.savedEpisodes.push({
      mediaId, season, episode,
      title: optStr(o, 'title', where)?.trim() || `Episode ${episode}`,
      thumbnailUrl: optStr(o, 'thumbnailUrl', where),
      savedAt: num(o, 'savedAt', where, 0),
    });
  });

  const historyEntries: Obj[] = [];
  list(raw, 'watchHistory').forEach((value, i) => {
    const where = `history #${i + 1}`;
    const o = entry(value, where);
    const t = titleFrom(o, where, 'id', 'title');
    addTitle(t);
    historyEntries.push(o);
    const duration = seconds(num(o, 'durationSeconds', where, 0));
    const progress = seconds(num(o, 'progressSeconds', where, 0));
    const audio = o.audio === 'dub' ? 'dub' : 'sub';
    out.history.push({
      mediaId: t.id,
      season: positive(num(o, 'season', where, 1)),
      episode: positive(num(o, 'episode', where, 1)),
      audio,
      provider: typeof o.provider === 'string' ? (o.provider as EmbedProviderId | 'hls') : 'hls',
      progressSeconds: duration > 0 ? Math.min(progress, duration) : progress,
      durationSeconds: duration,
      updatedAt: num(o, 'updatedAt', where, 0),
    });
  });

  // v1 bundles have no per-episode table; derive it from history like web does.
  if (raw.episodePlayback === undefined || raw.episodePlayback === null) {
    for (const h of out.history) {
      const type = titles.get(h.mediaId)?.mediaType;
      if (type && type !== 'movie' && h.progressSeconds > 0) {
        out.episodePlayback.push({
          mediaId: h.mediaId, season: h.season, episode: h.episode,
          progressSeconds: h.progressSeconds, durationSeconds: h.durationSeconds,
        });
      }
    }
  } else {
    list(raw, 'episodePlayback').forEach((value, i) => {
      const where = `episode progress #${i + 1}`;
      const o = entry(value, where);
      const duration = seconds(num(o, 'durationSeconds', where, 0));
      const progress = seconds(num(o, 'progressSeconds', where, 0));
      out.episodePlayback.push({
        mediaId: str(o, 'mediaId', where),
        season: positive(num(o, 'season', where)),
        episode: positive(num(o, 'episode', where)),
        progressSeconds: duration > 0 ? Math.min(progress, duration) : progress,
        durationSeconds: duration,
      });
    });
  }

  list(raw, 'savedHlsStreams').forEach((value, i) => {
    const where = `stream #${i + 1}`;
    const o = entry(value, where);
    const id = str(o, 'id', where);
    const title = str(o, 'title', where);
    const streamUrl = str(o, 'streamUrl', where);
    let url: URL | null = null;
    try { url = new URL(streamUrl); } catch { /* skipped below */ }
    if (!url || url.protocol !== 'https:' || !url.host || url.username || url.password) {
      out.skipped += 1;
      return;
    }
    out.streams.push({ id, title, streamUrl, addedAt: num(o, 'addedAt', where, 0) });
  });

  if (raw.preferences !== undefined && raw.preferences !== null) {
    const p = entry(raw.preferences, 'preferences');
    if (p.preferredAudio === 'sub' || p.preferredAudio === 'dub') out.preferences.preferredAudio = p.preferredAudio;
    if (typeof p.autoNextEpisode === 'boolean') out.preferences.autoNextEpisode = p.autoNextEpisode;
    if (typeof p.theme === 'string') out.preferences.theme = p.theme;
    if (typeof p.renderQuality === 'string') out.preferences.renderQuality = p.renderQuality;
  }

  // Episode progress and saved-episode rows must point at a known title.
  for (const row of out.episodePlayback) {
    if (!titles.has(row.mediaId)) fail('episode progress', `refers to unknown title "${row.mediaId}".`);
  }
  out.titles = [...titles.values()];
  return out;
}

export type ExportInput = {
  watchlist: (BackupTitle & { addedAt: number })[];
  playlists: { id: string; name: string; description: string; createdAt: number; updatedAt: number }[];
  playlistItems: (BackupTitle & { playlistId: string; addedAt: number })[];
  episodes: { mediaId: string; season: number; episode: number; title: string; thumbnailUrl: string | null; savedAt: number; mediaTitle: string }[];
  titleKinds: Map<string, { mediaType: MediaType; externalId: string }>;
  history: {
    mediaId: string; season: number; episode: number; audio: AudioTrack; provider: EmbedProviderId | 'hls';
    progressSeconds: number; durationSeconds: number; updatedAt: number; media: BackupTitle;
  }[];
  positions: { mediaId: string; season: number; episode: number; progressSeconds: number; durationSeconds: number }[];
  streams: { id: string; title: string; streamUrl: string; addedAt: number }[];
  preferences: { preferredAudio: AudioTrack; autoNextEpisode: boolean; theme?: string; renderQuality?: string };
};

const webTitle = (t: BackupTitle) => ({
  id: t.id, mediaType: t.mediaType, externalId: t.externalId, title: t.title,
  posterUrl: t.posterUrl, backdropUrl: t.backdropUrl, releaseYear: t.releaseYear, rating: t.rating, genres: t.genres,
});

/** Builds a v2 bundle that PlayPool web can import. */
export function buildBackup(input: ExportInput, now = new Date()) {
  return {
    version: 2 as const,
    app: 'PlayPool',
    exportedAt: now.toISOString(),
    preferences: input.preferences,
    watchlist: input.watchlist.map((t) => ({ ...webTitle(t), addedAt: t.addedAt })),
    playlists: input.playlists.map((p) => ({
      ...p,
      items: input.playlistItems.filter((i) => i.playlistId === p.id).map((i) => ({ ...webTitle(i), addedAt: i.addedAt })),
    })),
    watchHistory: input.history.map(({ media, mediaId, ...h }) => ({ ...webTitle(media), ...h, backdropUrl: media.backdropUrl })),
    episodePlayback: input.positions,
    savedEpisodes: input.episodes.map(({ mediaId, ...e }) => {
      const kind = input.titleKinds.get(mediaId);
      return {
        mediaId, mediaType: kind?.mediaType ?? 'tv', externalId: kind?.externalId ?? mediaId.split(':').slice(1).join(':'),
        mediaTitle: e.mediaTitle, season: e.season, episode: e.episode, title: e.title,
        thumbnailUrl: e.thumbnailUrl, savedAt: e.savedAt,
      };
    }),
    savedHlsStreams: input.streams,
  };
}
