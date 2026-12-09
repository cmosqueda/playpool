import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { AudioTrack, EmbedProviderId, MediaType } from '@shared/types';

export const titles = sqliteTable('library_titles', {
  id: text('id').primaryKey(),
  externalId: text('external_id').notNull(),
  mediaType: text('media_type').$type<MediaType>().notNull(),
  title: text('title').notNull(),
  posterUrl: text('poster_url'),
  backdropUrl: text('backdrop_url'),
  releaseYear: integer('release_year'),
  rating: real('rating'),
  genres: text('genres', { mode: 'json' }).$type<string[]>().notNull(),
});

export const watchlist = sqliteTable('watchlist', {
  mediaId: text('media_id').primaryKey().references(() => titles.id, { onDelete: 'cascade' }),
  addedAt: integer('added_at').notNull(),
});

export const playlists = sqliteTable('playlists', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const playlistItems = sqliteTable('playlist_items', {
  playlistId: text('playlist_id').notNull().references(() => playlists.id, { onDelete: 'cascade' }),
  mediaId: text('media_id').notNull().references(() => titles.id, { onDelete: 'cascade' }),
  addedAt: integer('added_at').notNull(),
}, (table) => [
  primaryKey({ columns: [table.playlistId, table.mediaId] }),
  index('playlist_items_media_idx').on(table.mediaId),
]);

export const savedEpisodes = sqliteTable('saved_episodes', {
  mediaId: text('media_id').notNull().references(() => titles.id, { onDelete: 'cascade' }),
  season: integer('season').notNull(),
  episode: integer('episode').notNull(),
  title: text('title').notNull(),
  thumbnailUrl: text('thumbnail_url'),
  savedAt: integer('saved_at').notNull(),
}, (table) => [primaryKey({ columns: [table.mediaId, table.season, table.episode] })]);

export const watchHistory = sqliteTable('watch_history', {
  mediaId: text('media_id').primaryKey().references(() => titles.id, { onDelete: 'cascade' }),
  season: integer('season').notNull(),
  episode: integer('episode').notNull(),
  audio: text('audio').$type<AudioTrack>().notNull(),
  provider: text('provider').$type<EmbedProviderId | 'hls'>().notNull(),
  progressSeconds: real('progress_seconds').notNull(),
  durationSeconds: real('duration_seconds').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const episodePlayback = sqliteTable('episode_playback', {
  mediaId: text('media_id').notNull().references(() => titles.id, { onDelete: 'cascade' }),
  season: integer('season').notNull(),
  episode: integer('episode').notNull(),
  progressSeconds: real('progress_seconds').notNull(),
  durationSeconds: real('duration_seconds').notNull(),
}, (table) => [primaryKey({ columns: [table.mediaId, table.season, table.episode] })]);

export const savedStreams = sqliteTable('saved_hls_streams', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  streamUrl: text('stream_url').notNull(),
  addedAt: integer('added_at').notNull(),
});

export const preferences = sqliteTable('preferences', {
  id: integer('id').primaryKey(),
  preferredAudio: text('preferred_audio').$type<AudioTrack>().notNull(),
  autoNextEpisode: integer('auto_next_episode', { mode: 'boolean' }).notNull(),
});
