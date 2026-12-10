import { and, count, desc, eq, getTableColumns, notExists } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import {
  episodePlayback,
  playlistItems,
  playlists,
  preferences,
  savedEpisodes,
  savedStreams,
  titles,
  watchHistory,
  watchlist,
} from './schema';
import { buildBackup, type ParsedBackup } from '../lib/backup';

export type LibraryTitle = typeof titles.$inferSelect;
export type Playlist = typeof playlists.$inferSelect;
export type SavedStream = typeof savedStreams.$inferSelect;
export type EpisodeKey = Pick<typeof savedEpisodes.$inferSelect, 'mediaId' | 'season' | 'episode'>;
export type ImportSummary = {
  titles: number; playlists: number; episodes: number; history: number; streams: number; skipped: number;
};
export type PlaybackPreferences = Omit<typeof preferences.$inferSelect, 'id'>;

const defaultPreferences: PlaybackPreferences = {
  preferredAudio: 'sub',
  autoNextEpisode: false,
};

export const RECENTLY_WATCHED_LIMIT = 20;

function titleText(value: string, label: string) {
  const clean = value.trim();
  if (!clean) throw new Error(`${label} is required.`);
  return clean;
}

function validateEpisode({ season, episode }: EpisodeKey) {
  if (!Number.isSafeInteger(season) || season < 1 || !Number.isSafeInteger(episode) || episode < 1) {
    throw new Error('Season and episode must be positive whole numbers.');
  }
}

export function createLibrary(db: ExpoSQLiteDatabase, newId: () => string) {
  function getPreferences(): PlaybackPreferences {
    return db.select({
      preferredAudio: preferences.preferredAudio,
      autoNextEpisode: preferences.autoNextEpisode,
    }).from(preferences).where(eq(preferences.id, 1)).get() ?? defaultPreferences;
  }

  function removeUnusedTitle(tx: ExpoSQLiteDatabase, id: string) {
    tx.delete(titles).where(and(
      eq(titles.id, id),
      notExists(tx.select().from(watchlist).where(eq(watchlist.mediaId, id))),
      notExists(tx.select().from(playlistItems).where(eq(playlistItems.mediaId, id))),
      notExists(tx.select().from(savedEpisodes).where(eq(savedEpisodes.mediaId, id))),
      notExists(tx.select().from(watchHistory).where(eq(watchHistory.mediaId, id))),
      notExists(tx.select().from(episodePlayback).where(eq(episodePlayback.mediaId, id))),
    )).run();
  }

  /** Keeps only the most recently watched titles. Runs inside the same transaction as the change. */
  function pruneHistory(tx: ExpoSQLiteDatabase) {
    const rows = tx.select({ id: watchHistory.mediaId }).from(watchHistory)
      .orderBy(desc(watchHistory.updatedAt), watchHistory.mediaId).all();
    for (const { id } of rows.slice(RECENTLY_WATCHED_LIMIT)) {
      tx.delete(episodePlayback).where(eq(episodePlayback.mediaId, id)).run();
      tx.delete(watchHistory).where(eq(watchHistory.mediaId, id)).run();
      removeUnusedTitle(tx, id);
    }
  }

  function upsertTitleRow(tx: ExpoSQLiteDatabase, input: Pick<LibraryTitle, 'title' | 'mediaType'> & Partial<LibraryTitle>) {
    const title = titleText(input.title, 'Title');
    const externalId = input.externalId?.trim() || `local-${newId()}`;
    const id = input.id ?? `${input.mediaType}:${externalId}`;
    tx.insert(titles).values({
      id, title, externalId, mediaType: input.mediaType,
      posterUrl: input.posterUrl ?? null, backdropUrl: input.backdropUrl ?? null,
      releaseYear: input.releaseYear ?? null, rating: input.rating ?? null, genres: input.genres ?? [],
    }).onConflictDoUpdate({
      target: titles.id,
      set: {
        title, posterUrl: input.posterUrl, backdropUrl: input.backdropUrl,
        releaseYear: input.releaseYear, rating: input.rating, genres: input.genres,
      },
    }).run();
    return id;
  }

  return {
    /** Row counts per kind of saved data, for the storage meter. */
    counts() {
      const n = (table: SQLiteTable) =>
        Number(db.select({ value: count() }).from(table).get()?.value ?? 0);
      return {
        watchlist: n(watchlist), playlists: n(playlists), playlistItems: n(playlistItems),
        episodes: n(savedEpisodes), history: n(watchHistory), progress: n(episodePlayback), streams: n(savedStreams),
      };
    },

    /** Deletes every saved row (library, history, progress, preferences). Cannot be undone. */
    wipeAll() {
      db.transaction((tx) => {
        tx.delete(episodePlayback).run();
        tx.delete(watchHistory).run();
        tx.delete(savedEpisodes).run();
        tx.delete(playlistItems).run();
        tx.delete(playlists).run();
        tx.delete(watchlist).run();
        tx.delete(savedStreams).run();
        tx.delete(titles).run();
        tx.delete(preferences).run();
      });
    },

    snapshot() {
      return {
        watchlist: db.select({ ...getTableColumns(titles), addedAt: watchlist.addedAt })
          .from(watchlist).innerJoin(titles, eq(titles.id, watchlist.mediaId))
          .orderBy(desc(watchlist.addedAt), titles.id).all(),
        playlists: db.select().from(playlists).orderBy(desc(playlists.updatedAt), playlists.id).all(),
        playlistItems: db.select({ ...getTableColumns(titles), playlistId: playlistItems.playlistId, addedAt: playlistItems.addedAt })
          .from(playlistItems).innerJoin(titles, eq(titles.id, playlistItems.mediaId))
          .orderBy(desc(playlistItems.addedAt), titles.id).all(),
        episodes: db.select({ ...getTableColumns(savedEpisodes), mediaTitle: titles.title })
          .from(savedEpisodes).innerJoin(titles, eq(titles.id, savedEpisodes.mediaId))
          .orderBy(desc(savedEpisodes.savedAt), savedEpisodes.mediaId, savedEpisodes.season, savedEpisodes.episode).all(),
        history: db.select({ ...getTableColumns(watchHistory), media: getTableColumns(titles) })
          .from(watchHistory).innerJoin(titles, eq(titles.id, watchHistory.mediaId))
          .orderBy(desc(watchHistory.updatedAt), watchHistory.mediaId).all(),
        positions: db.select().from(episodePlayback)
          .orderBy(episodePlayback.season, episodePlayback.episode).all(),
        streams: db.select().from(savedStreams).orderBy(desc(savedStreams.addedAt), savedStreams.id).all(),
        preferences: getPreferences(),
      };
    },

    /** Cheap id-only read for bookmark buttons (avoids loading the whole library). */
    watchlistIds(): string[] {
      return db.select({ id: watchlist.mediaId }).from(watchlist).all().map((r) => r.id);
    },

    saveTitle(input: Pick<LibraryTitle, 'title' | 'mediaType'> & Partial<LibraryTitle>) {
      let id = '';
      db.transaction((tx) => {
        id = upsertTitleRow(tx, input);
        tx.insert(watchlist).values({ mediaId: id, addedAt: Date.now() }).onConflictDoNothing().run();
      });
      return id;
    },

    /** Stores title metadata (needed for bookmarks, playlists and progress) without adding it to Up Next. */
    ensureTitle(input: Pick<LibraryTitle, 'title' | 'mediaType'> & Partial<LibraryTitle>) {
      let id = '';
      db.transaction((tx) => { id = upsertTitleRow(tx, input); });
      return id;
    },

    isEpisodeSaved({ mediaId, season, episode }: EpisodeKey) {
      return Boolean(db.select({ mediaId: savedEpisodes.mediaId }).from(savedEpisodes).where(and(
        eq(savedEpisodes.mediaId, mediaId), eq(savedEpisodes.season, season), eq(savedEpisodes.episode, episode),
      )).get());
    },

    playlistIdsFor(mediaId: string) {
      return db.select({ id: playlistItems.playlistId }).from(playlistItems)
        .where(eq(playlistItems.mediaId, mediaId)).all().map((row) => row.id);
    },

    getTitle(id: string): LibraryTitle | undefined {
      return db.select().from(titles).where(eq(titles.id, id)).get();
    },

    getStream(id: string): SavedStream | undefined {
      return db.select().from(savedStreams).where(eq(savedStreams.id, id)).get();
    },

    /** Saved resume position for a movie (watch history) or an episode (per-episode progress). */
    getPosition({ mediaId, season, episode }: EpisodeKey): { progressSeconds: number; durationSeconds: number } | null {
      const media = db.select({ mediaType: titles.mediaType }).from(titles).where(eq(titles.id, mediaId)).get();
      if (!media) return null;
      if (media.mediaType === 'movie') {
        return db.select({ progressSeconds: watchHistory.progressSeconds, durationSeconds: watchHistory.durationSeconds })
          .from(watchHistory).where(eq(watchHistory.mediaId, mediaId)).get() ?? null;
      }
      return db.select({ progressSeconds: episodePlayback.progressSeconds, durationSeconds: episodePlayback.durationSeconds })
        .from(episodePlayback).where(and(
          eq(episodePlayback.mediaId, mediaId), eq(episodePlayback.season, season), eq(episodePlayback.episode, episode),
        )).get() ?? null;
    },

    hasWatchlistTitle(id: string) {
      return Boolean(db.select({ mediaId: watchlist.mediaId }).from(watchlist).where(eq(watchlist.mediaId, id)).get());
    },

    removeWatchlistTitle(id: string) {
      db.transaction((tx) => {
        tx.delete(watchlist).where(eq(watchlist.mediaId, id)).run();
        removeUnusedTitle(tx, id);
      });
    },

    savePlaylist(name: string, description: string, id?: string) {
      const fields = { name: titleText(name, 'Playlist name'), description: description.trim(), updatedAt: Date.now() };
      if (id) {
        db.update(playlists).set(fields).where(eq(playlists.id, id)).run();
        return id;
      }
      const playlistId = `pl-${newId()}`;
      db.insert(playlists).values({ id: playlistId, createdAt: fields.updatedAt, ...fields }).run();
      return playlistId;
    },

    removePlaylist(id: string) {
      db.transaction((tx) => {
        const items = tx.select({ mediaId: playlistItems.mediaId })
          .from(playlistItems).where(eq(playlistItems.playlistId, id)).all();
        tx.delete(playlists).where(eq(playlists.id, id)).run();
        for (const { mediaId } of items) removeUnusedTitle(tx, mediaId);
      });
    },

    setPlaylistMembership(playlistId: string, mediaId: string, included: boolean) {
      const now = Date.now();
      db.transaction((tx) => {
        if (included) {
          tx.insert(playlistItems).values({ playlistId, mediaId, addedAt: now }).onConflictDoNothing().run();
        } else {
          tx.delete(playlistItems).where(and(eq(playlistItems.playlistId, playlistId), eq(playlistItems.mediaId, mediaId))).run();
          removeUnusedTitle(tx, mediaId);
        }
        tx.update(playlists).set({ updatedAt: now }).where(eq(playlists.id, playlistId)).run();
      });
    },

    saveEpisode(key: EpisodeKey, title: string, thumbnailUrl: string | null = null) {
      validateEpisode(key);
      const episodeTitle = title.trim() || `Episode ${key.episode}`;
      const { mediaId, season, episode } = key;
      db.insert(savedEpisodes).values({ mediaId, season, episode, title: episodeTitle, thumbnailUrl, savedAt: Date.now() }).onConflictDoUpdate({
        target: [savedEpisodes.mediaId, savedEpisodes.season, savedEpisodes.episode],
        set: { title: episodeTitle, ...(thumbnailUrl ? { thumbnailUrl } : {}) },
      }).run();
    },

    removeEpisode({ mediaId, season, episode }: EpisodeKey) {
      db.transaction((tx) => {
        tx.delete(savedEpisodes).where(and(
          eq(savedEpisodes.mediaId, mediaId), eq(savedEpisodes.season, season), eq(savedEpisodes.episode, episode),
        )).run();
        removeUnusedTitle(tx, mediaId);
      });
    },

    saveProgress(input: Omit<typeof watchHistory.$inferInsert, 'updatedAt'>) {
      validateEpisode(input);
      const { mediaId, season, episode, progressSeconds, durationSeconds } = input;
      if (!Number.isFinite(progressSeconds) || !Number.isFinite(durationSeconds) ||
        progressSeconds < 0 || durationSeconds < 0 || (durationSeconds > 0 && progressSeconds > durationSeconds)) {
        throw new Error('Enter a valid playback position and duration in seconds.');
      }
      const history = { ...input, updatedAt: Date.now() };
      db.transaction((tx) => {
        const media = tx.select({ mediaType: titles.mediaType }).from(titles).where(eq(titles.id, mediaId)).get();
        if (!media) throw new Error('Title not found.');
        tx.insert(watchHistory).values(history).onConflictDoUpdate({ target: watchHistory.mediaId, set: history }).run();
        if (media.mediaType !== 'movie') {
          tx.insert(episodePlayback).values({ mediaId, season, episode, progressSeconds, durationSeconds })
            .onConflictDoUpdate({
              target: [episodePlayback.mediaId, episodePlayback.season, episodePlayback.episode],
              set: { progressSeconds, durationSeconds },
            }).run();
        }
        pruneHistory(tx);
      });
    },

    removeHistory(id: string) {
      db.transaction((tx) => {
        tx.delete(episodePlayback).where(eq(episodePlayback.mediaId, id)).run();
        tx.delete(watchHistory).where(eq(watchHistory.mediaId, id)).run();
        removeUnusedTitle(tx, id);
      });
    },

    saveStream(name: string, rawUrl: string, id?: string) {
      const title = titleText(name, 'Stream name');
      const streamUrl = rawUrl.trim();
      let url: URL;
      try {
        url = new URL(streamUrl);
      } catch {
        throw new Error('Enter a valid HTTPS stream URL.');
      }
      if (url.protocol !== 'https:' || !url.host || url.username || url.password) {
        throw new Error('Enter a valid HTTPS stream URL.');
      }
      if (id) {
        db.update(savedStreams).set({ title, streamUrl }).where(eq(savedStreams.id, id)).run();
      } else {
        db.insert(savedStreams).values({ id: `custom-${newId()}`, title, streamUrl, addedAt: Date.now() }).run();
      }
    },

    removeStream(id: string) {
      db.delete(savedStreams).where(eq(savedStreams.id, id)).run();
    },

    /** Exports the whole library as a v2 bundle that PlayPool web can import. */
    exportBackup(display: { theme?: string; renderQuality?: string } = {}) {
      const data = this.snapshot();
      const titleKinds = new Map(db.select({ id: titles.id, mediaType: titles.mediaType, externalId: titles.externalId })
        .from(titles).all().map((t) => [t.id, { mediaType: t.mediaType, externalId: t.externalId }]));
      return buildBackup({
        watchlist: data.watchlist,
        playlists: data.playlists,
        playlistItems: data.playlistItems,
        episodes: data.episodes,
        titleKinds,
        history: data.history,
        positions: data.positions,
        streams: data.streams,
        preferences: { preferredAudio: data.preferences.preferredAudio, autoNextEpisode: data.preferences.autoNextEpisode, ...display },
      });
    },

    /**
     * Merges a validated backup by stable IDs in a single transaction: existing rows are kept,
     * newer progress wins, and importing the same file again changes nothing.
     */
    importBackup(backup: ParsedBackup): ImportSummary {
      const summary: ImportSummary = { titles: 0, playlists: 0, episodes: 0, history: 0, streams: 0, skipped: backup.skipped };
      db.transaction((tx) => {
        for (const t of backup.titles) {
          summary.titles += tx.insert(titles).values(t).onConflictDoNothing().run().changes;
        }
        for (const w of backup.watchlist) {
          tx.insert(watchlist).values(w).onConflictDoNothing().run();
        }
        for (const p of backup.playlists) {
          const { items, ...fields } = p;
          const existing = tx.select({ updatedAt: playlists.updatedAt }).from(playlists).where(eq(playlists.id, p.id)).get();
          if (!existing) {
            tx.insert(playlists).values(fields).run();
            summary.playlists += 1;
          } else if (fields.updatedAt > existing.updatedAt) {
            tx.update(playlists).set({ name: fields.name, description: fields.description, updatedAt: fields.updatedAt })
              .where(eq(playlists.id, p.id)).run();
          }
          for (const item of items) {
            tx.insert(playlistItems).values({ playlistId: p.id, ...item }).onConflictDoNothing().run();
          }
        }
        for (const e of backup.savedEpisodes) {
          summary.episodes += tx.insert(savedEpisodes).values(e).onConflictDoNothing().run().changes;
        }
        const newer = new Set<string>();
        for (const h of backup.history) {
          const existing = tx.select({ updatedAt: watchHistory.updatedAt }).from(watchHistory)
            .where(eq(watchHistory.mediaId, h.mediaId)).get();
          if (existing && existing.updatedAt >= h.updatedAt) continue;
          tx.insert(watchHistory).values(h).onConflictDoUpdate({ target: watchHistory.mediaId, set: h }).run();
          newer.add(h.mediaId);
          summary.history += 1;
        }
        for (const row of backup.episodePlayback) {
          const where = and(
            eq(episodePlayback.mediaId, row.mediaId), eq(episodePlayback.season, row.season), eq(episodePlayback.episode, row.episode),
          );
          const existing = tx.select({ mediaId: episodePlayback.mediaId }).from(episodePlayback).where(where).get();
          if (!existing) tx.insert(episodePlayback).values(row).run();
          else if (newer.has(row.mediaId)) {
            tx.update(episodePlayback).set({ progressSeconds: row.progressSeconds, durationSeconds: row.durationSeconds }).where(where).run();
          }
        }
        for (const st of backup.streams) {
          summary.streams += tx.insert(savedStreams).values(st).onConflictDoNothing().run().changes;
        }
      });
      db.transaction((tx) => pruneHistory(tx));
      if (backup.preferences.preferredAudio !== undefined || backup.preferences.autoNextEpisode !== undefined) this.savePreferences({ preferredAudio: backup.preferences.preferredAudio, autoNextEpisode: backup.preferences.autoNextEpisode });
      return summary;
    },

    getPreferences,

    savePreferences(patch: Partial<PlaybackPreferences>) {
      const next = { ...getPreferences(), ...patch };
      db.insert(preferences).values({ id: 1, ...next })
        .onConflictDoUpdate({ target: preferences.id, set: next }).run();
    },
  };
}

export type Library = ReturnType<typeof createLibrary>;
export type LibrarySnapshot = ReturnType<Library['snapshot']>;
