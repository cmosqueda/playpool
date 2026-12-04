import type { EpisodeItem, MediaDetail, MediaItem, SeasonSummary } from '../../shared/types.js';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p';

const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10765: 'Sci-Fi & Fantasy',
  10768: 'War & Politics',
};

export function isTmdbConfigured(): boolean {
  return Boolean(process.env.TMDB_READ_ACCESS_TOKEN?.trim() || process.env.TMDB_API_KEY?.trim());
}

async function tmdbFetch<T>(endpoint: string, params: Record<string, string | number> = {}): Promise<T | null> {
  const readToken = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  const apiKey = process.env.TMDB_API_KEY?.trim();
  if (!readToken && !apiKey) return null;

  const url = new URL(`${TMDB_BASE}${endpoint}`);
  if (!readToken && apiKey) {
    url.searchParams.set('api_key', apiKey);
  }
  url.searchParams.set('language', 'en-US');
  for (const [key, val] of Object.entries(params)) {
    url.searchParams.set(key, String(val));
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (readToken) {
      headers.Authorization = `Bearer ${readToken}`;
    }
    const res = await fetch(url.toString(), { headers, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      console.warn(`[TMDB] ${endpoint} returned HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    console.warn(`[TMDB] ${endpoint} fetch failed:`, err instanceof Error ? err.message : err);
    return null;
  }
}

interface TmdbListItem {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  popularity?: number;
  genre_ids?: number[];
  genres?: Array<{ id: number; name: string }>;
}

function mapTmdbItem(raw: TmdbListItem, mediaType: 'movie' | 'tv'): MediaItem {
  const dateStr = mediaType === 'movie' ? raw.release_date : raw.first_air_date;
  const year = dateStr ? Number(dateStr.slice(0, 4)) || null : null;
  const genres = raw.genres
    ? raw.genres.map((g) => g.name)
    : (raw.genre_ids ?? []).map((id) => TMDB_GENRE_MAP[id]).filter(Boolean);

  return {
    id: `${mediaType}:${raw.id}`,
    externalId: String(raw.id),
    source: 'tmdb',
    mediaType,
    title: (mediaType === 'movie' ? raw.title : raw.name) || 'Untitled',
    originalTitle: (mediaType === 'movie' ? raw.original_title : raw.original_name) ?? null,
    overview: raw.overview || '',
    posterUrl: raw.poster_path ? `${TMDB_IMG}/w500${raw.poster_path}` : null,
    backdropUrl: raw.backdrop_path ? `${TMDB_IMG}/w1280${raw.backdrop_path}` : null,
    releaseYear: year,
    rating: raw.vote_average ? Number(raw.vote_average.toFixed(1)) : null,
    genres,
    popularity: raw.popularity ?? 0,
    tmdbId: raw.id,
  };
}

export async function fetchTmdbCatalog(options: {
  mediaType: 'movie' | 'tv';
  query?: string;
  sort?: string;
  page?: number;
}): Promise<{ items: MediaItem[]; hasNextPage: boolean; total: number } | null> {
  if (!isTmdbConfigured()) return null;

  const page = options.page ?? 1;
  let endpoint = '';
  const params: Record<string, string | number> = { page };

  if (options.query?.trim()) {
    endpoint = `/search/${options.mediaType}`;
    params.query = options.query.trim();
    params.include_adult = 'false';
  } else if (options.sort === 'top_rated') {
    endpoint = `/${options.mediaType}/top_rated`;
  } else if (options.sort === 'popular') {
    endpoint = `/${options.mediaType}/popular`;
  } else {
    endpoint = `/trending/${options.mediaType}/week`;
  }

  const data = await tmdbFetch<{
    results?: TmdbListItem[];
    total_pages?: number;
    total_results?: number;
  }>(endpoint, params);

  if (!data?.results) return null;

  return {
    items: data.results.map((r) => mapTmdbItem(r, options.mediaType)),
    hasNextPage: page < (data.total_pages ?? 1),
    total: data.total_results ?? data.results.length,
  };
}

export async function fetchTmdbDetail(
  mediaType: 'movie' | 'tv',
  tmdbId: string,
  seasonNumber = 1
): Promise<MediaDetail | null> {
  if (!isTmdbConfigured()) return null;

  const raw = await tmdbFetch<
    TmdbListItem & {
      imdb_id?: string;
      status?: string;
      number_of_seasons?: number;
      number_of_episodes?: number;
      seasons?: Array<{
        season_number: number;
        name: string;
        episode_count: number;
        air_date?: string | null;
      }>;
    }
  >(`/${mediaType}/${tmdbId}`);

  if (!raw?.id) return null;
  const base = mapTmdbItem(raw, mediaType);

  let seasons: SeasonSummary[] = [];
  let episodes: EpisodeItem[] = [];

  if (mediaType === 'tv') {
    seasons = (raw.seasons ?? [])
      .filter((s) => s.season_number > 0)
      .map((s) => ({
        seasonNumber: s.season_number,
        name: s.name,
        episodeCount: s.episode_count,
        airDate: s.air_date ?? null,
      }));

    const targetSeason = seasons.some((s) => s.seasonNumber === seasonNumber)
      ? seasonNumber
      : seasons[0]?.seasonNumber ?? 1;

    const seasonData = await tmdbFetch<{
      episodes?: Array<{
        episode_number: number;
        season_number: number;
        name: string;
        overview?: string;
        still_path?: string | null;
        air_date?: string | null;
        runtime?: number | null;
      }>;
    }>(`/tv/${tmdbId}/season/${targetSeason}`);

    episodes = (seasonData?.episodes ?? []).map((ep) => ({
      episodeNumber: ep.episode_number,
      seasonNumber: ep.season_number,
      title: ep.name || `Episode ${ep.episode_number}`,
      overview: ep.overview || null,
      stillUrl: ep.still_path ? `${TMDB_IMG}/w500${ep.still_path}` : null,
      airDate: ep.air_date ?? null,
      durationMinutes: ep.runtime ?? null,
    }));
  }

  return {
    ...base,
    imdbId: raw.imdb_id ?? null,
    status: raw.status ?? null,
    seasonsCount: raw.number_of_seasons ?? seasons.length,
    episodesCount: raw.number_of_episodes ?? null,
    seasons,
    episodes,
  };
}

export async function lookupTmdbIdByTitle(title: string, mediaType: 'movie' | 'tv' = 'tv'): Promise<number | null> {
  if (!isTmdbConfigured() || !title.trim()) return null;
  const data = await tmdbFetch<{ results?: Array<{ id: number }> }>(`/search/${mediaType}`, {
    query: title.trim(),
    page: 1,
  });
  return data?.results?.[0]?.id ?? null;
}

export async function searchTmdbMulti(query: string, limit = 6): Promise<MediaItem[]> {
  if (!isTmdbConfigured() || !query.trim()) return [];
  const data = await tmdbFetch<{
    results?: Array<TmdbListItem & { media_type?: string }>;
  }>('/search/multi', {
    query: query.trim(),
    include_adult: 'false',
    page: 1,
  });

  if (!data?.results) return [];

  return data.results
    .filter((item) => item.media_type === 'movie' || item.media_type === 'tv')
    .slice(0, limit)
    .map((item) => mapTmdbItem(item, item.media_type === 'tv' ? 'tv' : 'movie'));
}
