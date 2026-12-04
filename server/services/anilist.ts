import type { EpisodeItem, MediaDetail, MediaItem } from '../../shared/types.js';
import { ANIME_ID_MAP } from '../data/mockCatalog.js';

const ANILIST_ENDPOINT = process.env.ANILIST_API_URL?.trim() || 'https://graphql.anilist.co';

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function getCached<T>(key: string): T | null {
  const hit = memoryCache.get(key);
  if (!hit || hit.expiresAt < Date.now()) {
    memoryCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCached<T>(key: string, value: T): void {
  if (memoryCache.size > 200) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

interface AniListMediaNode {
  id: number;
  idMal?: number | null;
  title?: {
    english?: string | null;
    romaji?: string | null;
    native?: string | null;
  };
  description?: string | null;
  coverImage?: {
    extraLarge?: string | null;
    large?: string | null;
  };
  bannerImage?: string | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null };
  averageScore?: number | null;
  popularity?: number | null;
  genres?: string[];
  episodes?: number | null;
  duration?: number | null;
  status?: string | null;
  format?: string | null;
  studios?: { nodes?: Array<{ name: string }> };
  streamingEpisodes?: Array<{
    title?: string | null;
    thumbnail?: string | null;
  }>;
  nextAiringEpisode?: {
    episode: number;
    airingAt: number;
  } | null;
}

function stripHtml(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function mapAniListNode(node: AniListMediaNode): MediaItem {
  const mapped = ANIME_ID_MAP[node.id];
  const title = node.title?.english || node.title?.romaji || node.title?.native || 'Untitled Anime';
  const year = node.seasonYear ?? node.startDate?.year ?? null;
  const rating = node.averageScore ? Number((node.averageScore / 10).toFixed(1)) : null;

  return {
    id: `anime:${node.id}`,
    externalId: String(node.id),
    source: 'anilist',
    mediaType: 'anime',
    title,
    originalTitle: node.title?.native || node.title?.romaji || null,
    overview: stripHtml(node.description),
    posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || null,
    backdropUrl: node.bannerImage || node.coverImage?.extraLarge || null,
    releaseYear: year,
    rating,
    genres: node.genres ?? [],
    popularity: node.popularity ?? 0,
    anilistId: node.id,
    malId: node.idMal ?? mapped?.malId ?? null,
    tmdbId: mapped?.tmdbId ?? null,
    seasonsCount: 1,
    episodesCount: node.episodes ?? node.nextAiringEpisode?.episode ?? null,
    status: node.status ?? null,
    // Most popular AniList shows have English dub tracks on VidLink; we always allow toggling sub/dub cleanly
    hasDub: mapped?.hasDub ?? (node.popularity ?? 0) > 15000,
    format: node.format ?? 'TV',
  };
}

async function queryAniList<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: T };
    return json.data ?? null;
  } catch {
    return null;
  }
}

const CATALOG_QUERY = `
query ($page: Int, $perPage: Int, $search: String, $genre: String, $sort: [MediaSort]) {
  Page(page: $page, perPage: $perPage) {
    pageInfo {
      hasNextPage
      total
    }
    media(
      type: ANIME
      search: $search
      genre: $genre
      sort: $sort
      isAdult: false
    ) {
      id
      idMal
      title {
        english
        romaji
        native
      }
      description(asHtml: false)
      coverImage {
        extraLarge
        large
      }
      bannerImage
      seasonYear
      startDate { year }
      averageScore
      popularity
      genres
      episodes
      status
      format
      nextAiringEpisode {
        episode
        airingAt
      }
    }
  }
}
`;

const DETAIL_QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME, isAdult: false) {
    id
    idMal
    title {
      english
      romaji
      native
    }
    description(asHtml: false)
    coverImage {
      extraLarge
      large
    }
    bannerImage
    seasonYear
    startDate { year }
    averageScore
    popularity
    genres
    episodes
    duration
    status
    format
    studios(isMain: true) {
      nodes {
        name
      }
    }
    streamingEpisodes {
      title
      thumbnail
    }
    nextAiringEpisode {
      episode
      airingAt
    }
  }
}
`;

export async function fetchAniListCatalog(options: {
  query?: string;
  genre?: string;
  sort?: string;
  page?: number;
  perPage?: number;
}): Promise<{ items: MediaItem[]; hasNextPage: boolean; total: number } | null> {
  const page = options.page ?? 1;
  const perPage = options.perPage ?? 20;
  const sortMap: Record<string, string[]> = {
    trending: ['TRENDING_DESC', 'POPULARITY_DESC'],
    popular: ['POPULARITY_DESC'],
    top_rated: ['SCORE_DESC'],
    recent: ['START_DATE_DESC', 'POPULARITY_DESC'],
  };
  const sort = options.query?.trim()
    ? ['SEARCH_MATCH', 'POPULARITY_DESC']
    : sortMap[options.sort ?? 'trending'] ?? ['TRENDING_DESC'];

  const cacheKey = `anilist:cat:${page}:${perPage}:${options.query ?? ''}:${options.genre ?? ''}:${sort.join(',')}`;
  const cached = getCached<{ items: MediaItem[]; hasNextPage: boolean; total: number }>(cacheKey);
  if (cached) return cached;

  const variables: Record<string, unknown> = {
    page,
    perPage,
    sort,
  };
  if (options.query?.trim()) variables.search = options.query.trim();
  if (options.genre?.trim() && options.genre !== 'all') variables.genre = options.genre.trim();

  const data = await queryAniList<{
    Page?: {
      pageInfo?: { hasNextPage?: boolean; total?: number };
      media?: AniListMediaNode[];
    };
  }>(CATALOG_QUERY, variables);

  const nodes = data?.Page?.media;
  if (!nodes) return null;

  const result = {
    items: nodes.map(mapAniListNode),
    hasNextPage: Boolean(data.Page?.pageInfo?.hasNextPage),
    total: data.Page?.pageInfo?.total ?? nodes.length,
  };
  setCached(cacheKey, result);
  return result;
}

export async function fetchAniListDetail(anilistId: number): Promise<MediaDetail | null> {
  const cacheKey = `anilist:detail:${anilistId}`;
  const cached = getCached<MediaDetail>(cacheKey);
  if (cached) return cached;

  const data = await queryAniList<{ Media?: AniListMediaNode }>(DETAIL_QUERY, { id: anilistId });
  const node = data?.Media;
  if (!node?.id) return null;

  const base = mapAniListNode(node);
  const availableCount =
    node.episodes ??
    (node.nextAiringEpisode ? Math.max(1, node.nextAiringEpisode.episode - 1) : null) ??
    node.streamingEpisodes?.length ??
    12;

  const cappedCount = Math.min(Math.max(1, availableCount), 200);
  const streaming = node.streamingEpisodes ?? [];

  const episodes: EpisodeItem[] = [];
  for (let i = 1; i <= cappedCount; i++) {
    const streamMeta = streaming[i - 1];
    episodes.push({
      episodeNumber: i,
      seasonNumber: 1,
      title: streamMeta?.title || `Episode ${i}`,
      stillUrl: streamMeta?.thumbnail || null,
      durationMinutes: node.duration ?? 24,
    });
  }

  const detail: MediaDetail = {
    ...base,
    episodesCount: availableCount,
    seasons: [{ seasonNumber: 1, name: 'Episodes', episodeCount: cappedCount }],
    episodes,
    studios: (node.studios?.nodes ?? []).map((s) => s.name),
    nextAiringEpisode: node.nextAiringEpisode ?? null,
  };

  setCached(cacheKey, detail);
  return detail;
}
