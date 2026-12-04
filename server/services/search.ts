import type {
  MediaItem,
  MediaType,
  SearchMatchReason,
  SearchSuggestionItem,
  SearchSuggestResponse,
} from '../../shared/types.js';
import { getNeonSql, isDatabaseConfigured } from '../db/index.js';
import { ALL_MOCK_MEDIA } from '../data/mockCatalog.js';
import { fetchAniListCatalog } from './anilist.js';
import { fetchTmdbCatalog, isTmdbConfigured, searchTmdbMulti } from './tmdb.js';
import { cacheItemsToNeon } from './catalogRepo.js';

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
  const prefixPattern = `${q}%`;
  const containsPattern = `%${q}%`;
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

  // Step 1: Fast Neon PostgreSQL hybrid lookup (pg_trgm + tsvector + ILIKE)
  const neonMatches = hasDb ? await searchNeonHybrid({ query, category, limit }) : [];

  // Step 2: Live backfill from TMDB / AniList if query >= 2 chars and we want broader coverage
  let liveFetched: MediaItem[] = [];
  const shouldBackfillLive = query.length >= 2 && neonMatches.length < limit;

  if (shouldBackfillLive) {
    const tasks: Array<Promise<MediaItem[]>> = [];

    if (hasTmdb && category === 'all') {
      tasks.push(searchTmdbMulti(query, 5));
    } else if (hasTmdb && (category === 'movie' || category === 'tv')) {
      tasks.push(
        fetchTmdbCatalog({ mediaType: category, query, page: 1 }).then((r) =>
          (r?.items ?? []).slice(0, 6)
        )
      );
    }

    if (category === 'all' || category === 'anime') {
      tasks.push(
        fetchAniListCatalog({ query, page: 1, perPage: category === 'anime' ? 6 : 4 }).then(
          (r) => r?.items ?? []
        )
      );
    }

    if (tasks.length > 0) {
      const settled = await Promise.all(tasks);
      liveFetched = settled.flat();
    }
  }

  // Merge & deduplicate while preserving Neon's fuzzy/FTS ranking first
  const seen = new Set<string>();
  const merged: SearchSuggestionItem[] = [];

  for (const item of neonMatches) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }

  const qLower = query.toLowerCase();
  const newToCache: MediaItem[] = [];

  for (const item of liveFetched) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      newToCache.push(item);
      const isPrefix = item.title.toLowerCase().startsWith(qLower);
      merged.push({
        ...item,
        matchReason: isPrefix ? 'prefix' : 'live',
        score: isPrefix ? 2.8 : 1.5,
      });
    }
  }

  if (hasDb && newToCache.length > 0) {
    void cacheItemsToNeon(newToCache);
  }

  // Fallback to local curated catalog only if neither Neon nor live APIs returned anything
  let finalItems = merged;
  let engine: SearchSuggestResponse['engine'] = hasDb
    ? liveFetched.length > 0
      ? 'neon-hybrid+live'
      : 'neon-hybrid'
    : liveFetched.length > 0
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
