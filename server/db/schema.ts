import {
  pgTable,
  serial,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export const mediaItems = pgTable(
  'media_items',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull(), // e.g. "movie:157336", "tv:1396", "anime:16498"
    externalId: text('external_id').notNull(),
    source: text('source').notNull(), // 'tmdb' | 'anilist' | 'mock'
    mediaType: text('media_type').notNull(), // 'movie' | 'tv' | 'anime'
    title: text('title').notNull(),
    originalTitle: text('original_title'),
    overview: text('overview').notNull().default(''),
    posterUrl: text('poster_url'),
    backdropUrl: text('backdrop_url'),
    releaseYear: integer('release_year'),
    rating: real('rating'),
    genres: jsonb('genres').$type<string[]>().notNull().default([]),
    popularity: real('popularity').notNull().default(0),
    tmdbId: integer('tmdb_id'),
    malId: integer('mal_id'),
    anilistId: integer('anilist_id'),
    imdbId: text('imdb_id'),
    seasonsCount: integer('seasons_count'),
    episodesCount: integer('episodes_count'),
    status: text('status'),
    hasDub: boolean('has_dub').notNull().default(false),
    format: text('format'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('media_items_slug_idx').on(table.slug),
    index('media_items_type_pop_idx').on(table.mediaType, table.popularity),
    index('media_items_title_idx').on(table.title),
  ]
);

export const animeMappings = pgTable(
  'anime_mappings',
  {
    id: serial('id').primaryKey(),
    anilistId: integer('anilist_id').notNull(),
    malId: integer('mal_id'),
    tmdbId: integer('tmdb_id'),
    tmdbMediaType: text('tmdb_media_type').default('tv'), // 'tv' | 'movie'
    hasDub: boolean('has_dub').notNull().default(true),
    titleHint: text('title_hint'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('anime_mappings_anilist_idx').on(table.anilistId)]
);

export const customStreams = pgTable(
  'custom_streams',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    streamUrl: text('stream_url').notNull(),
    posterUrl: text('poster_url'),
    durationLabel: text('duration_label'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('custom_streams_slug_idx').on(table.slug)]
);

export const syncLogs = pgTable('sync_logs', {
  id: serial('id').primaryKey(),
  jobName: text('job_name').notNull(),
  itemsUpserted: integer('items_upserted').notNull().default(0),
  status: text('status').notNull().default('ok'),
  ranAt: timestamp('ran_at').defaultNow().notNull(),
});

export type MediaItemRow = typeof mediaItems.$inferSelect;
export type NewMediaItemRow = typeof mediaItems.$inferInsert;
