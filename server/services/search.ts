import type {
  MediaItem,
  MediaType,
  SearchMatchReason,
  SearchSuggestionItem,
  SearchSuggestResponse,
} from '../../shared/types.js';
import { getNeonSql, isDatabaseConfigured } from '../db/index.js';
import { escapeLike } from '../db/sqlUtils.js';
import { ALL_MOCK_MEDIA } from '../data/mockCatalog.js';
import { fetchAniListCatalog, searchAniListSemantic } from './anilist.js';
import {
  fetchTmdbCatalog,
  isTmdbConfigured,
  searchTmdbMulti,
  searchTmdbSemantic,
} from './tmdb.js';
import { scheduleCacheToNeon } from './catalogRepo.js';

export interface ParsedSearchIntent {
  rawQuery: string;
  coreQuery: string;
  inferredType: MediaType | null;
  hasIntentModifier: boolean;
}

const INTENT_STOPWORDS = new Set([
  'movie',
  'movies',
  'film',
  'films',
  'series',
  'show',
  'shows',
  'tv',
  'anime',
  'animes',
  'best',
  'top',
  'good',
  'great',
  'popular',
  'watch',
  'by',
  'from',
  'directed',
  'starring',
  'with',
  'about',
  'like',
  'studio',
  'studios',
]);

/**
 * Extracts semantic intent from natural queries such as:
 *  - "ghibli movies" -> { coreQuery: "ghibli", inferredType: "movie", hasIntentModifier: true }
 *  - "christopher nolan films" -> { coreQuery: "christopher nolan", inferredType: "movie", hasIntentModifier: true }
 *  - "mappa anime" -> { coreQuery: "mappa", inferredType: "anime", hasIntentModifier: true }
 */
export function parseSearchIntent(raw: string): ParsedSearchIntent {
  const rawQuery = raw.trim();
  const tokens = rawQuery.split(/\s+/).filter(Boolean);
  let inferredType: MediaType | null = null;
  let hasIntentModifier = false;
  const kept: string[] = [];

  for (const tok of tokens) {
    const low = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (low === 'movie' || low === 'movies' || low === 'film' || low === 'films') {
      if (!inferredType) inferredType = 'movie';
      hasIntentModifier = true;
      continue;
    }
    if (low === 'series' || low === 'show' || low === 'shows' || low === 'tv') {
      if (!inferredType) inferredType = 'tv';
      hasIntentModifier = true;
      continue;
    }
    if (low === 'anime' || low === 'animes') {
      if (!inferredType) inferredType = 'anime';
      hasIntentModifier = true;
      continue;
    }
    if (INTENT_STOPWORDS.has(low)) {
      hasIntentModifier = true;
      continue;
    }
    kept.push(tok);
  }

  const coreQuery = kept.length > 0 ? kept.join(' ') : rawQuery;
  return { rawQuery, coreQuery, inferredType, hasIntentModifier };
}

/**
 * Converts free-form user input into a safe PostgreSQL prefix tsquery string.
 * Example: "aven doom" -> "'aven':* & 'doom':*"
 */
function buildPrefixTsQuery(raw: string): string | null {
  const tokens = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 1)
    .slice(0, 6);

  if (tokens.length === 0) return null;
  return tokens.map((t) => `${t}:*`).join(' & ');
}

interface HybridSqlRow {
  slug: string;
  external_id: string;
  source: string;
  media_type: string;
  title: string;
  original_title: string | null;
  overview: string;
  poster_url: string | null;
  backdrop_url: string | null;
  release_year: number | null;
  rating: number | null;
  genres: string[] | null;
  popularity: number;
  tmdb_id: number | null;
  mal_id: number | null;
  anilist_id: number | null;
  imdb_id: string | null;
  seasons_count: number | null;
  episodes_count: number | null;
  status: string | null;
  has_dub: boolean;
  format: string | null;
  prefix_hit: boolean;
  trgm_score: number;
  fts_score: number;
  combined_score: number;
}

function mapHybridRow(row: HybridSqlRow): SearchSuggestionItem {
  let matchReason: SearchMatchReason = 'prefix';
  if (row.prefix_hit) {
    matchReason = 'prefix';
  } else if (row.trgm_score >= 0.28) {
    matchReason = 'fuzzy';
  } else if (row.fts_score > 0.01) {
    matchReason = 'fulltext';
  } else {
    matchReason = 'fuzzy';
  }

  return {
    id: row.slug,
    externalId: row.external_id,
    source: 'neon',
    mediaType: row.media_type as MediaType,
    title: row.title,
    originalTitle: row.original_title,
    overview: row.overview,
    posterUrl: row.poster_url,
    backdropUrl: row.backdrop_url,
    releaseYear: row.release_year,
    rating: row.rating,
    genres: Array.isArray(row.genres) ? row.genres : [],
    popularity: row.popularity ?? 0,
    tmdbId: row.tmdb_id,
    malId: row.mal_id,
    anilistId: row.anilist_id,
    imdbId: row.imdb_id,
    seasonsCount: row.seasons_count,
    episodesCount: row.episodes_count,
    status: row.status,
    hasDub: Boolean(row.has_dub),
    format: row.format,
    matchReason,
    score: Number(row.combined_score ?? 0),
  };
}

/**
 * Hybrid PostgreSQL search on Neon combining:
 *  1) ILIKE prefix & substring boost (instant autocomplete)
 *  2) pg_trgm word_similarity / similarity (typo-tolerant fuzzy search via GIN trigram index)
 *  3) Weighted tsvector + prefix tsquery (stemming, stop-words, overview matching via GIN FTS index)
 */
export async function searchNeonHybrid(options: {
  query: string;
  category?: 'all' | MediaType;
  limit?: number;
}): Promise<SearchSuggestionItem[]> {
  const sql = getNeonSql();
  const q = options.query.trim();
  if (!sql || !q) return [];

  const category = options.category && options.category !== 'all' ? options.category : null;
  const limit = Math.min(Math.max(1, options.limit ?? 10), 25);
  const escapedQ = escapeLike(q);
  const prefixPattern = `${escapedQ}%`;
  const containsPattern = `%${escapedQ}%`;
  const tsQuery = buildPrefixTsQuery(q);

  try {
    const rows = (await sql`
      WITH scored AS (
        SELECT
          slug,
          external_id,
          source,
          media_type,
          title,
          original_title,
          overview,
          poster_url,
          backdrop_url,
          release_year,
          rating,
          genres,
          popularity,
          tmdb_id,
          mal_id,
          anilist_id,
          imdb_id,
          seasons_count,
          episodes_count,
          status,
          has_dub,
          format,
          (lower(title) LIKE lower(${prefixPattern})) AS prefix_hit,
          GREATEST(
            word_similarity(${q}, title),
            similarity(${q}, title),
            COALESCE(word_similarity(${q}, original_title), 0)
          ) AS trgm_score,
          CASE
            WHEN ${tsQuery}::text IS NOT NULL THEN
              ts_rank_cd(
                setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
                setweight(to_tsvector('english', coalesce(original_title, '')), 'B') ||
                setweight(to_tsvector('english', coalesce(overview, '')), 'C'),
                to_tsquery('english', ${tsQuery})
              )
            ELSE 0
          END AS fts_score
        FROM media_items
        WHERE (${category}::text IS NULL OR media_type = ${category})
          AND (
            title ILIKE ${containsPattern}
            OR original_title ILIKE ${containsPattern}
            OR GREATEST(
              word_similarity(${q}, title),
              similarity(${q}, title),
              COALESCE(word_similarity(${q}, original_title), 0)
            ) >= 0.24
            OR (
              ${tsQuery}::text IS NOT NULL
              AND (
                setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
                setweight(to_tsvector('english', coalesce(original_title, '')), 'B') ||
                setweight(to_tsvector('english', coalesce(overview, '')), 'C')
              ) @@ to_tsquery('english', ${tsQuery})
            )
          )
      )
      SELECT
        *,
        (
          (CASE WHEN prefix_hit THEN 3.0 ELSE 0 END) +
          (trgm_score * 2.6) +
          (fts_score * 2.2) +
          (LN(1 + GREATEST(COALESCE(popularity, 0), 0)) * 0.08)
        ) AS combined_score
      FROM scored
      ORDER BY combined_score DESC, popularity DESC
      LIMIT ${limit}
    `) as unknown as HybridSqlRow[];

    return rows.map(mapHybridRow);
  } catch (err) {
    console.warn(
      '[search/neon] Hybrid query failed, falling back to ILIKE:',
      err instanceof Error ? err.message : err
    );
    try {
      const fallbackRows = (await sql`
        SELECT
          slug, external_id, source, media_type, title, original_title, overview,
          poster_url, backdrop_url, release_year, rating, genres, popularity,
          tmdb_id, mal_id, anilist_id, imdb_id, seasons_count, episodes_count,
          status, has_dub, format,
          (lower(title) LIKE lower(${prefixPattern})) AS prefix_hit,
          0::real AS trgm_score,
          0::real AS fts_score,
          (CASE WHEN lower(title) LIKE lower(${prefixPattern}) THEN 3.0 ELSE 1.0 END) AS combined_score
        FROM media_items
        WHERE (${category}::text IS NULL OR media_type = ${category})
          AND (title ILIKE ${containsPattern} OR overview ILIKE ${containsPattern})
        ORDER BY combined_score DESC, popularity DESC
        LIMIT ${limit}
      `) as unknown as HybridSqlRow[];
      return fallbackRows.map(mapHybridRow);
    } catch {
      return [];
    }
  }
}

function findInlineCompletion(query: string, items: SearchSuggestionItem[]): string | null {
  const qLower = query.trim().toLowerCase();
  if (qLower.length < 2) return null;

  for (const item of items) {
    if (item.title.toLowerCase().startsWith(qLower) && item.title.length > query.trim().length) {
      return item.title;
    }
  }
  return null;
}

function fallbackLocalSearch(query: string, category: 'all' | MediaType, limit: number): SearchSuggestionItem[] {
  const q = query.trim().toLowerCase();
  return ALL_MOCK_MEDIA.filter((m) => {
    if (category !== 'all' && m.mediaType !== category) return false;
    return (
      m.title.toLowerCase().includes(q) ||
      (m.originalTitle?.toLowerCase().includes(q) ?? false) ||
      m.overview.toLowerCase().includes(q)
    );
  })
    .slice(0, limit)
    .map((m) => ({
      ...m,
      matchReason: m.title.toLowerCase().startsWith(q) ? 'prefix' : 'fulltext',
      score: m.title.toLowerCase().startsWith(q) ? 3 : 1,
    }));
}

/**
 * Autocomplete & instant search suggestion endpoint handler.
 * 1) Runs Neon PostgreSQL Hybrid Search (pg_trgm + tsvector + ILIKE prefix).
 * 2) When Neon has fewer than `limit` matches (or user searches uncached titles),
 *    merges live TMDB + AniList results and asynchronously caches them into Neon.
 */
export async function getSearchSuggestions(options: {
  query: string;
  category?: 'all' | MediaType;
  limit?: number;
}): Promise<SearchSuggestResponse> {
  const started = Date.now();
  const query = options.query.trim();
  const category = options.category ?? 'all';
  const limit = Math.min(Math.max(1, options.limit ?? 8), 12);

  if (!query) {
    return {
      query: '',
      suggestions: [],
      completion: null,
      engine: isDatabaseConfigured() ? 'neon-hybrid' : 'fallback',
      tookMs: 0,
    };
  }

  const hasDb = isDatabaseConfigured();
  const hasTmdb = isTmdbConfigured();
  const intent = parseSearchIntent(query);
  const effectiveCategory: 'all' | MediaType =
    category !== 'all' ? category : (intent.inferredType ?? 'all');
  const searchQuery = intent.coreQuery;

  // Step 1: Fast Neon PostgreSQL hybrid lookup (pg_trgm + tsvector + ILIKE)
  const neonMatches = hasDb
    ? await searchNeonHybrid({ query: searchQuery, category: effectiveCategory, limit })
    : [];

  // Step 2: Live backfill + semantic studio/person/keyword discovery when query >= 2 chars
  let liveFetched: MediaItem[] = [];
  let semanticFetched: MediaItem[] = [];
  const shouldBackfillLive = searchQuery.length >= 2 && (neonMatches.length < limit || intent.hasIntentModifier);

  if (shouldBackfillLive) {
    const directTasks: Array<Promise<MediaItem[]>> = [];
    const semanticTasks: Array<Promise<MediaItem[]>> = [];

    if (hasTmdb && effectiveCategory === 'all') {
      directTasks.push(searchTmdbMulti(searchQuery, 5));
      semanticTasks.push(
        searchTmdbSemantic({ coreQuery: searchQuery, mediaType: 'all', page: 1, limit: 6 }).then(
          (r) => r.items
        )
      );
    } else if (hasTmdb && (effectiveCategory === 'movie' || effectiveCategory === 'tv')) {
      directTasks.push(
        fetchTmdbCatalog({ mediaType: effectiveCategory, query: searchQuery, page: 1 }).then((r) =>
          (r?.items ?? []).slice(0, 6)
        )
      );
      semanticTasks.push(
        searchTmdbSemantic({
          coreQuery: searchQuery,
          mediaType: effectiveCategory,
          page: 1,
          limit: 8,
        }).then((r) => r.items)
      );
    }

    if (effectiveCategory === 'all' || effectiveCategory === 'anime') {
      directTasks.push(
        fetchAniListCatalog({
          query: searchQuery,
          page: 1,
          perPage: effectiveCategory === 'anime' ? 6 : 4,
        }).then((r) => r?.items ?? [])
      );
      semanticTasks.push(
        searchAniListSemantic({
          coreQuery: searchQuery,
          page: 1,
          perPage: effectiveCategory === 'anime' ? 6 : 4,
        }).then((r) => r.items)
      );
    }

    const [directSettled, semanticSettled] = await Promise.all([
      Promise.all(directTasks),
      Promise.all(semanticTasks),
    ]);
    liveFetched = directSettled.flat();
    semanticFetched = semanticSettled.flat();
  }

  // Merge & deduplicate while balancing direct matches and semantic entity hits (e.g. "ghibli movies")
  const seen = new Set<string>();
  const merged: SearchSuggestionItem[] = [];
  const qLower = searchQuery.toLowerCase();
  const newToCache: MediaItem[] = [];

  for (const item of neonMatches) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }

  // If the user explicitly asked for a studio/entity modifier (e.g. "ghibli movies", "nolan films")
  // or semantic search returned strong matches, give semantic hits high relevance!
  const semanticBaseScore = intent.hasIntentModifier ? 3.2 : 2.1;
  for (const item of semanticFetched) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      newToCache.push(item);
      merged.push({
        ...item,
        matchReason: 'semantic',
        score: semanticBaseScore + Math.min(0.6, Math.log1p(Math.max(0, item.popularity)) * 0.08),
      });
    }
  }

  for (const item of liveFetched) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      newToCache.push(item);
      const isPrefix = item.title.toLowerCase().startsWith(qLower);
      merged.push({
        ...item,
        matchReason: isPrefix ? 'prefix' : 'live',
        score: isPrefix ? 3.1 : 1.7,
      });
    }
  }

  if (hasDb && newToCache.length > 0) {
    scheduleCacheToNeon(newToCache);
  }

  // Fallback to local curated catalog only if neither Neon nor live APIs returned anything
  let finalItems = merged;
  const hasAnyLive = liveFetched.length > 0 || semanticFetched.length > 0;
  let engine: SearchSuggestResponse['engine'] = hasDb
    ? hasAnyLive
      ? 'neon-hybrid+live'
      : 'neon-hybrid'
    : hasAnyLive
      ? 'live'
      : 'fallback';

  if (finalItems.length === 0) {
    finalItems = fallbackLocalSearch(query, category, limit);
    engine = 'fallback';
  } else {
    // Re-sort slightly so exact prefix matches from live APIs also float near the top
    finalItems.sort((a, b) => b.score - a.score || b.popularity - a.popularity);
    finalItems = finalItems.slice(0, limit);
  }

  return {
    query,
    suggestions: finalItems,
    completion: findInlineCompletion(query, finalItems),
    engine,
    tookMs: Date.now() - started,
  };
}
