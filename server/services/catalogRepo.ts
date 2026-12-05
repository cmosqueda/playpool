import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { escapeLike } from '../db/sqlUtils.js';
import { runInBackground } from './background.js';
import { matchesGenre, normalizeGenre } from './genres.js';
import type {
  CatalogResponse,
  HlsStreamItem,
  MediaDetail,
  MediaItem,
  MediaType,
} from '../../shared/types.js';
import { getDb, isDatabaseConfigured } from '../db/index.js';
import { animeMappings, customStreams, mediaItems, type MediaItemRow } from '../db/schema.js';
import {
  ALL_MOCK_MEDIA,
  ANIME_ID_MAP,
  buildMockDetail,
  DEMO_HLS_STREAMS,
  MOCK_ANIME,
  MOCK_MOVIES,
  MOCK_SERIES,
} from '../data/mockCatalog.js';
import { fetchAniListCatalog, fetchAniListDetail, searchAniListSemantic } from './anilist.js';
import {
  fetchTmdbCatalog,
  fetchTmdbDetail,
  isTmdbConfigured,
  lookupTmdbIdByTitle,
  matchesYearFilter,
  parseYearFilter,
  searchTmdbSemantic,
} from './tmdb.js';
import { parseSearchIntent, searchNeonHybrid } from './search.js';

function rowToMediaItem(row: MediaItemRow): MediaItem {
  return {
    id: row.slug,
    externalId: row.externalId,
    source: 'neon',
    mediaType: row.mediaType as MediaType,
    title: row.title,
    originalTitle: row.originalTitle,
    overview: row.overview,
    posterUrl: row.posterUrl,
    backdropUrl: row.backdropUrl,
    releaseYear: row.releaseYear,
    rating: row.rating,
    genres: Array.isArray(row.genres) ? row.genres : [],
    popularity: row.popularity,
    tmdbId: row.tmdbId,
    malId: row.malId,
    anilistId: row.anilistId,
    imdbId: row.imdbId,
    seasonsCount: row.seasonsCount,
    episodesCount: row.episodesCount,
    status: row.status,
    hasDub: row.hasDub,
    format: row.format,
  };
}

export async function cacheItemsToNeon(items: MediaItem[]): Promise<void> {
  const db = getDb();
  if (!db || items.length === 0) return;

  // A single multi-row upsert cannot contain the same slug twice.
  const unique = new Map<string, MediaItem>();
  for (const item of items) {
    if (!unique.has(item.id)) unique.set(item.id, item);
  }

  const rows = Array.from(unique.values())
    .slice(0, 40)
    .map((item) => ({
      slug: item.id,
      externalId: item.externalId,
      source: item.source,
      mediaType: item.mediaType,
      title: item.title,
      originalTitle: item.originalTitle ?? null,
      overview: item.overview,
      posterUrl: item.posterUrl,
      backdropUrl: item.backdropUrl,
      releaseYear: item.releaseYear,
      rating: item.rating,
      genres: item.genres,
      popularity: item.popularity,
      tmdbId: item.tmdbId ?? null,
      malId: item.malId ?? null,
      anilistId: item.anilistId ?? null,
      imdbId: item.imdbId ?? null,
      seasonsCount: item.seasonsCount ?? null,
      episodesCount: item.episodesCount ?? null,
      status: item.status ?? null,
      hasDub: Boolean(item.hasDub),
      format: item.format ?? null,
    }));

  try {
    await db
      .insert(mediaItems)
      .values(rows)
      .onConflictDoUpdate({
        target: mediaItems.slug,
        set: {
          title: sql`excluded.title`,
          originalTitle: sql`excluded.original_title`,
          overview: sql`excluded.overview`,
          posterUrl: sql`excluded.poster_url`,
          backdropUrl: sql`excluded.backdrop_url`,
          releaseYear: sql`excluded.release_year`,
          rating: sql`excluded.rating`,
          genres: sql`excluded.genres`,
          popularity: sql`excluded.popularity`,
          tmdbId: sql`coalesce(excluded.tmdb_id, ${mediaItems.tmdbId})`,
          malId: sql`coalesce(excluded.mal_id, ${mediaItems.malId})`,
          anilistId: sql`coalesce(excluded.anilist_id, ${mediaItems.anilistId})`,
          imdbId: sql`coalesce(excluded.imdb_id, ${mediaItems.imdbId})`,
          seasonsCount: sql`coalesce(excluded.seasons_count, ${mediaItems.seasonsCount})`,
          episodesCount: sql`coalesce(excluded.episodes_count, ${mediaItems.episodesCount})`,
          status: sql`coalesce(excluded.status, ${mediaItems.status})`,
          hasDub: sql`excluded.has_dub`,
          format: sql`coalesce(excluded.format, ${mediaItems.format})`,
          updatedAt: new Date(),
        },
      });
  } catch (err) {
    // Never fail the user request on cache writes (e.g. tables not pushed yet), but leave a trace.
    console.warn('[catalog] Neon cache write failed:', err instanceof Error ? err.message : err);
  }
}

export function scheduleCacheToNeon(items: MediaItem[]): void {
  if (!isDatabaseConfigured() || items.length === 0) return;
  runInBackground(cacheItemsToNeon(items));
}

async function queryNeonCatalog(options: {
  category: 'all' | MediaType;
  query?: string;
  genre?: string;
  year?: string;
  sort?: string;
  page: number;
  limit: number;
}): Promise<{ items: MediaItem[]; hasNextPage: boolean } | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const conditions = [];
    if (options.category !== 'all') {
      conditions.push(eq(mediaItems.mediaType, options.category));
    }
    const yearFilter = parseYearFilter(options.year);
    if (yearFilter) {
      conditions.push(gte(mediaItems.releaseYear, yearFilter.minYear));
      conditions.push(lte(mediaItems.releaseYear, yearFilter.maxYear));
    }
    if (options.genre && options.genre !== 'all') {
      // Whole-component match (same rules as services/genres.ts), evaluated inside Postgres.
      conditions.push(sql`EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(${mediaItems.genres}) AS g(name),
             regexp_split_to_table(g.name, '[[:space:]]*&[[:space:]]*') AS part
        WHERE regexp_replace(lower(part), '[^a-z0-9]', '', 'g') = ${normalizeGenre(options.genre)}
      )`);
    }
    if (options.query?.trim()) {
      const pattern = `%${escapeLike(options.query.trim())}%`;
      conditions.push(
        or(
          ilike(mediaItems.title, pattern),
          ilike(mediaItems.originalTitle, pattern),
          ilike(mediaItems.overview, pattern)
        )
      );
    }

    const orderBy =
      options.sort === 'top_rated'
        ? [desc(mediaItems.rating), desc(mediaItems.id)]
        : options.sort === 'recent'
          ? [desc(mediaItems.releaseYear), desc(mediaItems.id)]
          : [desc(mediaItems.popularity), desc(mediaItems.id)];

    const rows = await db
      .select()
      .from(mediaItems)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(...orderBy)
      .limit(options.limit + 1)
      .offset((options.page - 1) * options.limit);

    const hasNextPage = rows.length > options.limit;
    return { items: rows.slice(0, options.limit).map(rowToMediaItem), hasNextPage };
  } catch {
    return null;
  }
}

function filterMockCatalog(options: {
  category: 'all' | MediaType;
  query?: string;
  genre?: string;
  year?: string;
  sort?: string;
}): MediaItem[] {
  let pool =
    options.category === 'movie'
      ? [...MOCK_MOVIES]
      : options.category === 'tv'
        ? [...MOCK_SERIES]
        : options.category === 'anime'
          ? [...MOCK_ANIME]
          : [...ALL_MOCK_MEDIA];

  if (options.query?.trim()) {
    const q = options.query.trim().toLowerCase();
    pool = pool.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        (item.originalTitle?.toLowerCase().includes(q) ?? false) ||
        item.overview.toLowerCase().includes(q) ||
        item.genres.some((g) => g.toLowerCase().includes(q))
    );
  }

  const yearFilter = parseYearFilter(options.year);
  if (yearFilter) {
    pool = pool.filter((item) => matchesYearFilter(item.releaseYear, yearFilter));
  }

  if (options.genre && options.genre !== 'all') {
    const target = options.genre;
    pool = pool.filter((item) => matchesGenre(item.genres, target));
  }

  if (options.sort === 'top_rated') {
    pool.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  } else if (options.sort === 'recent') {
    pool.sort((a, b) => (b.releaseYear ?? 0) - (a.releaseYear ?? 0));
  } else {
    pool.sort((a, b) => b.popularity - a.popularity);
  }

  return pool;
}

export async function getCatalog(options: {
  category: 'all' | MediaType;
  query?: string;
  genre?: string;
  year?: string;
  sort?: string;
  page?: number;
  exclude?: string[];
}): Promise<CatalogResponse> {
  const page = options.page ?? 1;
  const limit = 20;
  const hasDb = isDatabaseConfigured();
  const hasTmdb = isTmdbConfigured();
  const yearFilter = parseYearFilter(options.year);
  const excludeSet = new Set<string>(options.exclude ?? []);

  const rawQuery = options.query?.trim() ?? '';
  const intent = rawQuery ? parseSearchIntent(rawQuery) : null;
  const searchQuery = intent?.coreQuery || undefined;
  const effectiveCategory: 'all' | MediaType =
    options.category !== 'all' ? options.category : (intent?.inferredType ?? 'all');

  const applyFiltersAndDedupe = (
    candidates: MediaItem[],
    opts?: { skipGenre?: boolean; skipYear?: boolean }
  ): MediaItem[] => {
    const seen = new Set<string>(excludeSet);
    const out: MediaItem[] = [];
    const genreTarget =
      !opts?.skipGenre && options.genre && options.genre !== 'all'
        ? options.genre
        : null;

    for (const item of candidates) {
      if (seen.has(item.id)) continue;
      if (!opts?.skipYear && yearFilter && !matchesYearFilter(item.releaseYear, yearFilter)) {
        continue;
      }
      if (genreTarget && !matchesGenre(item.genres, genreTarget)) {
        continue;
      }
      seen.add(item.id);
      out.push(item);
    }
    return out;
  };

  // 0) When searching with a query and Neon is connected, run hybrid pg_trgm + tsvector search
  const neonHybridMatches =
    searchQuery && hasDb && page === 1
      ? await searchNeonHybrid({
          query: searchQuery,
          category: effectiveCategory,
          limit: 12,
        })
      : [];

  // 1) Anime: AniList GraphQL (+ Studio/Tag semantic search when querying)
  if (effectiveCategory === 'anime') {
    const [live, semantic] = await Promise.all([
      fetchAniListCatalog({
        query: searchQuery,
        genre: options.genre,
        year: options.year,
        sort: options.sort,
        page,
        perPage: limit,
      }),
      searchQuery
        ? searchAniListSemantic({ coreQuery: searchQuery, year: options.year, page, perPage: limit })
        : Promise.resolve({ items: [], hasNextPage: false }),
    ]);

    let pool: MediaItem[] = [
      ...(intent?.hasIntentModifier ? semantic.items : []),
      ...(live?.items ?? []),
      ...(!intent?.hasIntentModifier ? semantic.items : []),
      ...(page === 1 ? neonHybridMatches : []),
    ];

    let combined = applyFiltersAndDedupe(pool, { skipYear: false });
    let hasNext = Boolean(live?.hasNextPage || semantic.hasNextPage);

    // If cross-page deduplication trimmed items and another page exists, top up cleanly
    if (combined.length < limit && hasNext && excludeSet.size > 0) {
      const lookahead = await fetchAniListCatalog({
        query: searchQuery,
        genre: options.genre,
        year: options.year,
        sort: options.sort,
        page: page + 1,
        perPage: limit,
      });
      if (lookahead?.items.length) {
        const extra = applyFiltersAndDedupe([...combined, ...lookahead.items]);
        combined = extra.slice(0, limit);
        hasNext = Boolean(lookahead.hasNextPage);
      }
    }

    if (combined.length > 0) {
      if (hasDb && (live?.items.length || semantic.items.length)) {
        scheduleCacheToNeon(combined);
      }
      return {
        items: combined.slice(0, limit),
        page,
        hasNextPage: hasNext,
        totalEstimated: Math.max(live?.total ?? 0, combined.length),
        dataSource: hasDb ? 'neon+live' : 'live',
      };
    }
  }

  // 2) Movies or TV: live TMDB (+ semantic Studio/Person/Keyword discovery when searching)
  if ((effectiveCategory === 'movie' || effectiveCategory === 'tv') && hasTmdb) {
    const [live, semantic] = await Promise.all([
      fetchTmdbCatalog({
        mediaType: effectiveCategory,
        query: searchQuery,
        genre: options.genre,
        year: options.year,
        sort: options.sort,
        page,
      }),
      searchQuery
        ? searchTmdbSemantic({
            coreQuery: searchQuery,
            mediaType: effectiveCategory,
            year: options.year,
            page,
            limit,
          })
        : Promise.resolve({ items: [], hasNextPage: false, matchType: null }),
    ]);

    const pool: MediaItem[] = [
      ...(intent?.hasIntentModifier || semantic.matchType === 'company' ? semantic.items : []),
      ...(live?.items ?? []),
      ...(!(intent?.hasIntentModifier || semantic.matchType === 'company') ? semantic.items : []),
      ...(page === 1 ? neonHybridMatches : []),
    ];

    let filtered = applyFiltersAndDedupe(pool);
    let hasNext = Boolean(live?.hasNextPage || semantic.hasNextPage);

    // Top up from lookahead page when cross-page exclusion removed duplicates
    if (filtered.length < limit && hasNext && excludeSet.size > 0 && !searchQuery) {
      const lookahead = await fetchTmdbCatalog({
        mediaType: effectiveCategory,
        genre: options.genre,
        year: options.year,
        sort: options.sort,
        page: page + 1,
      });
      if (lookahead?.items.length) {
        filtered = applyFiltersAndDedupe([...filtered, ...lookahead.items]).slice(0, limit);
        hasNext = Boolean(lookahead.hasNextPage);
      }
    }

    if (filtered.length > 0) {
      if (hasDb && (live?.items.length || semantic.items.length)) {
        scheduleCacheToNeon(filtered);
      }
      return {
        items: filtered.slice(0, limit),
        page,
        hasNextPage: hasNext,
        totalEstimated: Math.max(live?.total ?? 0, filtered.length),
        dataSource: hasDb ? 'neon+live' : 'live',
      };
    }
  }

  // 3) All category: blend live TMDB + AniList + semantic discovery with full pagination!
  if (effectiveCategory === 'all') {
    const [moviesLive, tvLive, animeLive, tmdbSemantic, anilistSemantic] = await Promise.all([
      hasTmdb
        ? fetchTmdbCatalog({
            mediaType: 'movie',
            query: searchQuery,
            genre: options.genre,
            year: options.year,
            sort: options.sort,
            page,
          })
        : null,
      hasTmdb
        ? fetchTmdbCatalog({
            mediaType: 'tv',
            query: searchQuery,
            genre: options.genre,
            year: options.year,
            sort: options.sort,
            page,
          })
        : null,
      fetchAniListCatalog({
        query: searchQuery,
        genre: options.genre,
        year: options.year,
        sort: options.sort,
        page,
        perPage: 10,
      }),
      searchQuery && hasTmdb
        ? searchTmdbSemantic({
            coreQuery: searchQuery,
            mediaType: 'all',
            year: options.year,
            page,
            limit: 12,
          })
        : Promise.resolve({ items: [], hasNextPage: false, matchType: null }),
      searchQuery
        ? searchAniListSemantic({
            coreQuery: searchQuery,
            year: options.year,
            page,
            perPage: 10,
          })
        : Promise.resolve({ items: [], hasNextPage: false }),
    ]);

    const pool: MediaItem[] = [
      ...(intent?.hasIntentModifier || tmdbSemantic.matchType === 'company'
        ? [...tmdbSemantic.items, ...anilistSemantic.items]
        : []),
      ...(page === 1 ? neonHybridMatches : []),
      ...(moviesLive?.items.slice(0, 8) ??
        (searchQuery || page > 1
          ? []
          : filterMockCatalog({ ...options, category: 'movie' }).slice(0, 6))),
      ...(tvLive?.items.slice(0, 8) ??
        (searchQuery || page > 1
          ? []
          : filterMockCatalog({ ...options, category: 'tv' }).slice(0, 6))),
      ...(animeLive?.items.slice(0, 8) ??
        (searchQuery || page > 1
          ? []
          : filterMockCatalog({ ...options, category: 'anime' }).slice(0, 6))),
      ...(!(intent?.hasIntentModifier || tmdbSemantic.matchType === 'company')
        ? [...tmdbSemantic.items, ...anilistSemantic.items]
        : []),
    ];

    let filtered = applyFiltersAndDedupe(pool);

    if (options.sort === 'top_rated') {
      filtered.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (options.sort === 'recent') {
      filtered.sort((a, b) => (b.releaseYear ?? 0) - (a.releaseYear ?? 0));
    }

    filtered = filtered.slice(0, limit);

    if (hasDb && (moviesLive || tvLive || animeLive || tmdbSemantic.items.length > 0)) {
      scheduleCacheToNeon(filtered);
    }

    const usedLive = Boolean(
      moviesLive ||
        tvLive ||
        animeLive ||
        tmdbSemantic.items.length > 0 ||
        anilistSemantic.items.length > 0 ||
        neonHybridMatches.length > 0
    );
    const hasNextPage = Boolean(
      moviesLive?.hasNextPage ||
        tvLive?.hasNextPage ||
        animeLive?.hasNextPage ||
        tmdbSemantic.hasNextPage ||
        anilistSemantic.hasNextPage
    );

    return {
      items: filtered,
      page,
      hasNextPage,
      totalEstimated: filtered.length,
      dataSource: usedLive ? (hasDb ? 'neon+live' : 'live') : 'mock',
      notice: !hasTmdb
        ? 'Movies & Series are running on curated seed catalog (add TMDB_API_KEY in .env for live TMDB). Anime is live via AniList.'
        : undefined,
    };
  }

  // 4) Try Neon PostgreSQL cache if configured
  if (hasDb) {
    const neon = await queryNeonCatalog({
      category: effectiveCategory,
      query: searchQuery,
      genre: options.genre,
      year: options.year,
      sort: options.sort,
      page,
      limit,
    });
    const dedupedNeon = neon ? applyFiltersAndDedupe(neon.items) : [];
    if (dedupedNeon.length > 0) {
      return {
        items: dedupedNeon,
        page,
        hasNextPage: neon!.hasNextPage,
        totalEstimated: dedupedNeon.length,
        dataSource: 'neon',
      };
    }
  }

  // 5) Curated mock fallback (zero-config mode)
  const fallback = applyFiltersAndDedupe(filterMockCatalog({ ...options, category: effectiveCategory }));
  return {
    items: fallback,
    page: 1,
    hasNextPage: false,
    totalEstimated: fallback.length,
    dataSource: 'mock',
    notice:
      effectiveCategory === 'anime'
        ? 'Offline/fallback anime catalog active.'
        : 'Demo seed catalog active — add TMDB_API_KEY and DATABASE_URL in .env to enable live TMDB + Neon search.',
  };
}

export async function getMediaDetail(
  mediaType: MediaType,
  externalId: string,
  seasonNumber = 1
): Promise<MediaDetail | null> {
  // 1) Anime via live AniList GraphQL
  if (mediaType === 'anime') {
    const numericId = Number(externalId);
    let detail = Number.isInteger(numericId) ? await fetchAniListDetail(numericId) : null;

    if (!detail) {
      const mockItem = MOCK_ANIME.find((a) => a.externalId === externalId);
      if (mockItem) {
        detail = buildMockDetail(mockItem, 1);
      }
    }

    if (!detail) return null;

    // Enrich with Neon animeMappings or live TMDB lookup when available
    if (!detail.tmdbId) {
      const db = getDb();
      if (db && detail.anilistId) {
        try {
          const rows = await db
            .select()
            .from(animeMappings)
            .where(eq(animeMappings.anilistId, detail.anilistId))
            .limit(1);
          if (rows[0]?.tmdbId) {
            detail.tmdbId = rows[0].tmdbId;
            if (!detail.malId && rows[0].malId) detail.malId = rows[0].malId;
          }
        } catch {
          // ignore if tables not pushed yet
        }
      }
      if (!detail.tmdbId && isTmdbConfigured()) {
        const lookedUp = await lookupTmdbIdByTitle(
          detail.title,
          detail.format === 'MOVIE' ? 'movie' : 'tv',
          {
            year: detail.releaseYear,
            altTitles: [detail.originalTitle],
            preferAnime: true,
          }
        );
        if (lookedUp) detail.tmdbId = lookedUp;
      }
      const staticMap = detail.anilistId ? ANIME_ID_MAP[detail.anilistId] : undefined;
      if (!detail.tmdbId && staticMap) {
        detail.tmdbId = staticMap.tmdbId;
      }
    }

    return detail;
  }

  // 2) Movie / TV via live TMDB when configured
  if (isTmdbConfigured()) {
    const live = await fetchTmdbDetail(mediaType, externalId, seasonNumber);
    if (live) {
      if (isDatabaseConfigured()) scheduleCacheToNeon([live]);
      return live;
    }
  }

  // 3) Check Neon DB cache
  const db = getDb();
  if (db) {
    try {
      const rows = await db
        .select()
        .from(mediaItems)
        .where(eq(mediaItems.slug, `${mediaType}:${externalId}`))
        .limit(1);
      if (rows[0]) {
        return buildMockDetail(rowToMediaItem(rows[0]), seasonNumber);
      }
    } catch {
      // ignore if tables not pushed yet
    }
  }

  // 4) Fallback mock item (or dynamic TMDB ID stub so any TMDB URL works!)
  const mockItem = ALL_MOCK_MEDIA.find(
    (m) => m.mediaType === mediaType && m.externalId === externalId
  );
  if (mockItem) {
    return buildMockDetail(mockItem, seasonNumber);
  }

  // Direct-ID stub is a zero-config convenience only. With TMDB configured, an unknown ID is a real 404.
  if (!isTmdbConfigured() && /^\d+$/.test(externalId)) {
    return buildMockDetail(
      {
        id: `${mediaType}:${externalId}`,
        externalId,
        source: 'mock',
        mediaType,
        title: `${mediaType === 'movie' ? 'Movie' : 'Series'} #${externalId}`,
        overview:
          'Direct ID playback mode. Add your TMDB_API_KEY in .env to load full metadata, posters, and episode lists.',
        posterUrl: null,
        backdropUrl: null,
        releaseYear: null,
        rating: null,
        genres: [],
        popularity: 0,
        tmdbId: Number(externalId),
        seasonsCount: mediaType === 'tv' ? 1 : null,
        episodesCount: mediaType === 'tv' ? 10 : null,
      },
      seasonNumber
    );
  }

  return null;
}

const HLS_DB_TIMEOUT_MS = 1500;

export async function getHlsStreams(): Promise<HlsStreamItem[]> {
  const db = getDb();
  if (db) {
    try {
      // A sleeping Neon compute can take seconds to wake; never let that block the homepage.
      const rows = await Promise.race([
        db.select().from(customStreams).limit(30),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Neon timeout')), HLS_DB_TIMEOUT_MS).unref?.()
        ),
      ]);
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.slug,
          title: r.title,
          description: r.description,
          streamUrl: r.streamUrl,
          posterUrl: r.posterUrl,
          category: 'demo',
          durationLabel: r.durationLabel ?? undefined,
          tags: Array.isArray(r.tags) ? r.tags : [],
        }));
      }
    } catch {
      // fallback to built-in demo streams
    }
  }
  return DEMO_HLS_STREAMS;
}
