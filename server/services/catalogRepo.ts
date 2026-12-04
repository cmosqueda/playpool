import { and, desc, eq, ilike, or } from 'drizzle-orm';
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
import { fetchAniListCatalog, fetchAniListDetail } from './anilist.js';
import { fetchTmdbCatalog, fetchTmdbDetail, isTmdbConfigured, lookupTmdbIdByTitle } from './tmdb.js';
import { searchNeonHybrid } from './search.js';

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

  try {
    // Upsert top items asynchronously without failing the user request
    const batch = items.slice(0, 20);
    for (const item of batch) {
      await db
        .insert(mediaItems)
        .values({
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
        })
        .onConflictDoUpdate({
          target: mediaItems.slug,
          set: {
            title: item.title,
            overview: item.overview,
            posterUrl: item.posterUrl,
            backdropUrl: item.backdropUrl,
            rating: item.rating,
            popularity: item.popularity,
            malId: item.malId ?? null,
            tmdbId: item.tmdbId ?? null,
            updatedAt: new Date(),
          },
        });
    }
  } catch {
    // Swallow DB cache-write errors gracefully when Neon tables aren't pushed yet
  }
}

async function queryNeonCatalog(options: {
  category: 'all' | MediaType;
  query?: string;
  genre?: string;
  sort?: string;
  page: number;
  limit: number;
}): Promise<MediaItem[] | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const conditions = [];
    if (options.category !== 'all') {
      conditions.push(eq(mediaItems.mediaType, options.category));
    }
    if (options.query?.trim()) {
      const pattern = `%${options.query.trim()}%`;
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
        ? desc(mediaItems.rating)
        : options.sort === 'recent'
          ? desc(mediaItems.releaseYear)
          : desc(mediaItems.popularity);

    const rows = await db
      .select()
      .from(mediaItems)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(orderBy)
      .limit(options.limit)
      .offset((options.page - 1) * options.limit);

    let items = rows.map(rowToMediaItem);
    if (options.genre && options.genre !== 'all') {
      const target = options.genre.toLowerCase();
      items = items.filter((item) => item.genres.some((g) => g.toLowerCase().includes(target)));
    }
    return items;
  } catch {
    return null;
  }
}

function filterMockCatalog(options: {
  category: 'all' | MediaType;
  query?: string;
  genre?: string;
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

  if (options.genre && options.genre !== 'all') {
    const target = options.genre.toLowerCase();
    pool = pool.filter((item) => item.genres.some((g) => g.toLowerCase().includes(target)));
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
  sort?: string;
  page?: number;
}): Promise<CatalogResponse> {
  const page = options.page ?? 1;
  const limit = 20;
  const hasDb = isDatabaseConfigured();
  const hasTmdb = isTmdbConfigured();

  // 0) When searching with a query and Neon is connected, run hybrid pg_trgm + tsvector search
  //    so typos ("interstelar") and plot keywords ("wormhole") still return ranked matches!
  const neonHybridMatches =
    options.query?.trim() && hasDb && page === 1
      ? await searchNeonHybrid({
          query: options.query,
          category: options.category,
          limit: 12,
        })
      : [];

  // 1) Anime: AniList GraphQL works live with no key!
  if (options.category === 'anime') {
    const live = await fetchAniListCatalog({
      query: options.query,
      genre: options.genre,
      sort: options.sort,
      page,
      perPage: limit,
    });
    if ((live && live.items.length > 0) || neonHybridMatches.length > 0) {
      const liveItems = live?.items ?? [];
      if (hasDb && liveItems.length > 0) void cacheItemsToNeon(liveItems);
      const seen = new Set<string>();
      const combined: MediaItem[] = [];
      for (const item of [...liveItems, ...neonHybridMatches]) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          combined.push(item);
        }
      }
      return {
        items: combined,
        page,
        hasNextPage: live?.hasNextPage ?? false,
        totalEstimated: Math.max(live?.total ?? 0, combined.length),
        dataSource: hasDb ? 'neon+live' : 'live',
      };
    }
  }

  // 2) Movies or TV: try live TMDB when configured (merged with Neon fuzzy/FTS matches on search)
  if ((options.category === 'movie' || options.category === 'tv') && hasTmdb) {
    const live = await fetchTmdbCatalog({
      mediaType: options.category,
      query: options.query,
      sort: options.sort,
      page,
    });
    if ((live && live.items.length > 0) || neonHybridMatches.length > 0) {
      const liveItems = live?.items ?? [];
      const seen = new Set<string>();
      let filtered: MediaItem[] = [];
      for (const item of [...liveItems, ...neonHybridMatches]) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          filtered.push(item);
        }
      }
      if (options.genre && options.genre !== 'all') {
        const g = options.genre.toLowerCase();
        filtered = filtered.filter((i) => i.genres.some((x) => x.toLowerCase().includes(g)));
      }
      if (hasDb && liveItems.length > 0) void cacheItemsToNeon(liveItems);
      return {
        items: filtered,
        page,
        hasNextPage: live?.hasNextPage ?? false,
        totalEstimated: Math.max(live?.total ?? 0, filtered.length),
        dataSource: hasDb ? 'neon+live' : 'live',
      };
    }
  }

  // 3) All category: blend live TMDB/AniList + Neon hybrid search when available
  if (options.category === 'all' && page === 1) {
    const [moviesLive, tvLive, animeLive] = await Promise.all([
      hasTmdb ? fetchTmdbCatalog({ mediaType: 'movie', query: options.query, sort: options.sort, page: 1 }) : null,
      hasTmdb ? fetchTmdbCatalog({ mediaType: 'tv', query: options.query, sort: options.sort, page: 1 }) : null,
      fetchAniListCatalog({ query: options.query, genre: options.genre, sort: options.sort, page: 1, perPage: 8 }),
    ]);

    const seen = new Set<string>();
    const merged: MediaItem[] = [];
    const pool: MediaItem[] = [
      ...neonHybridMatches,
      ...(moviesLive?.items.slice(0, 6) ??
        (options.query ? [] : filterMockCatalog({ ...options, category: 'movie' }).slice(0, 6))),
      ...(tvLive?.items.slice(0, 6) ??
        (options.query ? [] : filterMockCatalog({ ...options, category: 'tv' }).slice(0, 6))),
      ...(animeLive?.items.slice(0, 8) ??
        (options.query ? [] : filterMockCatalog({ ...options, category: 'anime' }).slice(0, 6))),
    ];
    for (const item of pool) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }

    let filtered = merged;
    if (options.genre && options.genre !== 'all') {
      const g = options.genre.toLowerCase();
      filtered = filtered.filter((i) => i.genres.some((x) => x.toLowerCase().includes(g)));
    }
    if (options.sort === 'top_rated') {
      filtered.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (options.sort === 'recent') {
      filtered.sort((a, b) => (b.releaseYear ?? 0) - (a.releaseYear ?? 0));
    }

    if (hasDb && (moviesLive || tvLive || animeLive)) {
      void cacheItemsToNeon(filtered);
    }

    const usedLive = Boolean(moviesLive || tvLive || animeLive || neonHybridMatches.length > 0);
    return {
      items: filtered,
      page: 1,
      hasNextPage: false,
      totalEstimated: filtered.length,
      dataSource: usedLive ? (hasDb ? 'neon+live' : 'live') : 'mock',
      notice: !hasTmdb
        ? 'Movies & Series are running on curated seed catalog (add TMDB_API_KEY in .env for live TMDB). Anime is live via AniList.'
        : undefined,
    };
  }

  // 4) Try Neon PostgreSQL cache if configured
  if (hasDb) {
    const neonItems = await queryNeonCatalog({
      category: options.category,
      query: options.query,
      genre: options.genre,
      sort: options.sort,
      page,
      limit,
    });
    if (neonItems && neonItems.length > 0) {
      return {
        items: neonItems,
        page,
        hasNextPage: neonItems.length === limit,
        totalEstimated: neonItems.length,
        dataSource: 'neon',
      };
    }
  }

  // 5) Curated mock fallback (zero-config mode)
  const fallback = filterMockCatalog(options);
  return {
    items: fallback,
    page: 1,
    hasNextPage: false,
    totalEstimated: fallback.length,
    dataSource: 'mock',
    notice:
      options.category === 'anime'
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
          detail.format === 'MOVIE' ? 'movie' : 'tv'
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
      if (isDatabaseConfigured()) void cacheItemsToNeon([live]);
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

  if (/^\d+$/.test(externalId)) {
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

export async function getHlsStreams(): Promise<HlsStreamItem[]> {
  const db = getDb();
  if (db) {
    try {
      const rows = await db.select().from(customStreams).limit(30);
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
