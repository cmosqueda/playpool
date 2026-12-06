import type {
  CastMember,
  EpisodeItem,
  MediaDetail,
  MediaItem,
  SeasonSummary,
} from '../../shared/types.js';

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

export interface YearRangeFilter {
  minYear: number;
  maxYear: number;
  exactYear?: number;
}

export function parseYearFilter(raw?: string | null): YearRangeFilter | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'all') return null;

  if (/^\d{4}$/.test(s)) {
    const yr = Number(s);
    if (yr >= 1900 && yr <= 2100) {
      return { minYear: yr, maxYear: yr, exactYear: yr };
    }
    return null;
  }

  const decadeMatch = s.match(/^(\d{4})s$/);
  if (decadeMatch) {
    const start = Number(decadeMatch[1]);
    if (start >= 1900 && start <= 2090) {
      return { minYear: start, maxYear: start + 9 };
    }
  }

  if (s === 'classic' || s === 'pre-1990') {
    return { minYear: 1900, maxYear: 1989 };
  }

  return null;
}

export function matchesYearFilter(
  releaseYear: number | null | undefined,
  filter: YearRangeFilter | null
): boolean {
  if (!filter) return true;
  if (!releaseYear) return false;
  return releaseYear >= filter.minYear && releaseYear <= filter.maxYear;
}

const TMDB_GENRE_NAME_TO_MOVIE_ID: Record<string, number> = {
  action: 28,
  adventure: 12,
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 14,
  history: 36,
  horror: 27,
  music: 10402,
  mystery: 9648,
  romance: 10749,
  'sci-fi': 878,
  thriller: 53,
  war: 10752,
  western: 37,
};

const TMDB_GENRE_NAME_TO_TV_ID: Record<string, number> = {
  action: 10759,
  adventure: 10759,
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 10765,
  mystery: 9648,
  'sci-fi': 10765,
  war: 10768,
  western: 37,
};

export async function fetchTmdbCatalog(options: {
  mediaType: 'movie' | 'tv';
  query?: string;
  genre?: string;
  year?: string;
  sort?: string;
  page?: number;
}): Promise<{ items: MediaItem[]; hasNextPage: boolean; total: number } | null> {
  if (!isTmdbConfigured()) return null;

  const page = options.page ?? 1;
  const yearFilter = parseYearFilter(options.year);
  const genreKey = options.genre && options.genre !== 'all' ? options.genre.trim().toLowerCase() : '';
  const genreId =
    genreKey
      ? options.mediaType === 'movie'
        ? TMDB_GENRE_NAME_TO_MOVIE_ID[genreKey]
        : TMDB_GENRE_NAME_TO_TV_ID[genreKey]
      : undefined;

  let endpoint = '';
  const params: Record<string, string | number> = { page };

  if (options.query?.trim()) {
    endpoint = `/search/${options.mediaType}`;
    params.query = options.query.trim();
    params.include_adult = 'false';
    if (yearFilter?.exactYear) {
      if (options.mediaType === 'movie') params.primary_release_year = yearFilter.exactYear;
      else params.first_air_date_year = yearFilter.exactYear;
    }
  } else if (yearFilter || genreId || options.sort === 'recent') {
    endpoint = `/discover/${options.mediaType}`;
    params.include_adult = 'false';
    if (genreId) params.with_genres = genreId;

    if (options.sort === 'top_rated') {
      params.sort_by = 'vote_average.desc';
      params['vote_count.gte'] = 150;
    } else if (options.sort === 'recent') {
      params.sort_by =
        options.mediaType === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc';
      params['vote_count.gte'] = 15;
    } else {
      params.sort_by = 'popularity.desc';
    }

    if (yearFilter) {
      if (yearFilter.exactYear) {
        if (options.mediaType === 'movie') params.primary_release_year = yearFilter.exactYear;
        else params.first_air_date_year = yearFilter.exactYear;
      } else {
        const gteKey =
          options.mediaType === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte';
        const lteKey =
          options.mediaType === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte';
        params[gteKey] = `${yearFilter.minYear}-01-01`;
        params[lteKey] = `${yearFilter.maxYear}-12-31`;
      }
    }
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

  let items = data.results.map((r) => mapTmdbItem(r, options.mediaType));
  if (yearFilter && options.query?.trim() && !yearFilter.exactYear) {
    items = items.filter((item) => matchesYearFilter(item.releaseYear, yearFilter));
  }

  return {
    items,
    hasNextPage: page < (data.total_pages ?? 1),
    total: data.total_results ?? items.length,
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
      videos?: {
        results?: Array<{
          key?: string;
          site?: string;
          type?: string;
          official?: boolean;
          iso_639_1?: string;
          published_at?: string;
        }>;
      };
      credits?: {
        cast?: Array<{
          id: number;
          name: string;
          character?: string;
          profile_path?: string | null;
        }>;
        crew?: Array<{
          id: number;
          name: string;
          job?: string;
        }>;
      };
    }
  >(`/${mediaType}/${tmdbId}`, { append_to_response: 'credits,videos' });

  if (!raw?.id) return null;
  const base = mapTmdbItem(raw, mediaType);

  const cast: CastMember[] = (raw.credits?.cast ?? []).slice(0, 14).map((c) => ({
    id: `tmdb-person:${c.id}`,
    name: c.name,
    role: c.character || 'Cast',
    profileUrl: c.profile_path ? `${TMDB_IMG}/w185${c.profile_path}` : null,
  }));

  const director =
    (raw.credits?.crew ?? []).find((m) => m.job === 'Director')?.name ?? null;

  // Trailers ride along in the same TMDB request, so they cost no extra calls.
  const trailerKey = (raw.videos?.results ?? [])
    .filter((v) => v.site === 'YouTube' && /^[\w-]{11}$/.test(v.key ?? '') && (v.type === 'Trailer' || v.type === 'Teaser'))
    .sort((a, b) => {
      const rank = (v: typeof a) =>
        (v.type === 'Trailer' ? 4 : 0) + (v.official ? 2 : 0) + (v.iso_639_1 === 'en' ? 1 : 0);
      return rank(b) - rank(a) || (b.published_at ?? '').localeCompare(a.published_at ?? '');
    })[0]?.key;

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
    director,
    cast,
    trailer: trailerKey ? { site: 'youtube', key: trailerKey } : null,
  };
}

interface TmdbSearchCandidate {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  original_language?: string;
  release_date?: string;
  first_air_date?: string;
  genre_ids?: number[];
  popularity?: number;
}

function normalizeForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeAnimeSearchTitle(raw: string): string {
  return raw
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, ' ')
    .replace(/\bthe movie\b/gi, '')
    .replace(/\bgekijouban\b/gi, '')
    .replace(/[-:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreTmdbCandidate(
  cand: TmdbSearchCandidate,
  mediaType: 'movie' | 'tv',
  opts: { queries: string[]; year?: number | null; preferAnime?: boolean }
): number {
  let score = 0;
  const candTitle = normalizeForMatch(
    (mediaType === 'movie' ? cand.title : cand.name) || ''
  );
  const candOrig = normalizeForMatch(
    (mediaType === 'movie' ? cand.original_title : cand.original_name) || ''
  );
  const dateStr = mediaType === 'movie' ? cand.release_date : cand.first_air_date;
  const candYear = dateStr ? Number(dateStr.slice(0, 4)) || null : null;
  const isAnimation = (cand.genre_ids ?? []).includes(16);
  const isJapanese = cand.original_language === 'ja';

  if (opts.preferAnime) {
    if (isAnimation) score += 70;
    else score -= 45;
    if (isJapanese) score += 35;
  }

  if (opts.year && candYear) {
    const diff = Math.abs(candYear - opts.year);
    if (diff === 0) score += 60;
    else if (diff === 1) score += 35;
    else if (diff === 2) score += 10;
    else score -= Math.min(60, diff * 8);
  }

  for (const q of opts.queries) {
    const nq = normalizeForMatch(q);
    if (!nq) continue;
    if (candTitle === nq || candOrig === nq) {
      score += 45;
      break;
    }
    if (
      (candTitle && (candTitle.includes(nq) || nq.includes(candTitle))) ||
      (candOrig && (candOrig.includes(nq) || nq.includes(candOrig)))
    ) {
      score += 20;
      break;
    }
  }

  score += Math.min(15, (cand.popularity ?? 0) / 10);
  return score;
}

export async function lookupTmdbIdByTitle(
  title: string,
  mediaType: 'movie' | 'tv' = 'tv',
  options?: {
    year?: number | null;
    altTitles?: Array<string | null | undefined>;
    preferAnime?: boolean;
  }
): Promise<number | null> {
  if (!isTmdbConfigured() || !title.trim()) return null;

  const year = options?.year ?? null;
  const preferAnime = options?.preferAnime ?? false;
  const rawCandidates: string[] = [
    title.trim(),
    sanitizeAnimeSearchTitle(title),
    ...(options?.altTitles ?? [])
      .map((t) => (t ? t.trim() : ''))
      .filter(Boolean),
  ];

  // Deduplicate query strings while preserving priority order
  const queries: string[] = [];
  const seen = new Set<string>();
  for (const q of rawCandidates) {
    const key = q.toLowerCase();
    if (q && !seen.has(key)) {
      seen.add(key);
      queries.push(q);
    }
  }

  const pool = new Map<number, TmdbSearchCandidate>();

  const runSearch = async (q: string, useYear: boolean) => {
    const params: Record<string, string | number> = {
      query: q,
      include_adult: 'false',
      page: 1,
    };
    if (useYear && year) {
      if (mediaType === 'movie') params.primary_release_year = year;
      else params.first_air_date_year = year;
    }
    const data = await tmdbFetch<{ results?: TmdbSearchCandidate[] }>(`/search/${mediaType}`, params);
    for (const r of data?.results ?? []) {
      if (!pool.has(r.id)) pool.set(r.id, r);
    }
  };

  // Pass 1: primary title (with year constraint first if available for crisp anime movie hits)
  if (year) {
    await runSearch(queries[0], true);
  }
  await runSearch(queries[0], false);

  const pickBest = () => {
    let bestId: number | null = null;
    let bestScore = -Infinity;
    for (const cand of pool.values()) {
      const s = scoreTmdbCandidate(cand, mediaType, { queries, year, preferAnime });
      if (s > bestScore) {
        bestScore = s;
        bestId = cand.id;
      }
    }
    return { bestId, bestScore };
  };

  let best = pickBest();
  // Pass 2: if no strong animated match yet, try sanitized & Romaji/alt titles
  if (!best.bestId || (preferAnime && best.bestScore < 95)) {
    for (const q of queries.slice(1, 3)) {
      await runSearch(q, false);
      if (year) await runSearch(q, true);
    }
    best = pickBest();
  }

  return best.bestId;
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

/**
 * Semantic / entity-aware TMDB discovery:
 * Resolves production studios/companies ("ghibli", "pixar", "a24", "marvel"),
 * directors/actors ("hayao miyazaki", "christopher nolan"), and thematic keywords
 * ("time travel", "cyberpunk", "heist") into actual matching movies/series.
 */
export async function searchTmdbSemantic(options: {
  coreQuery: string;
  mediaType: 'all' | 'movie' | 'tv';
  year?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: MediaItem[]; hasNextPage: boolean; matchType: 'company' | 'person' | 'keyword' | null }> {
  const q = options.coreQuery.trim();
  if (!isTmdbConfigured() || q.length < 2) {
    return { items: [], hasNextPage: false, matchType: null };
  }

  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const yearFilter = parseYearFilter(options.year);
  const targets: Array<'movie' | 'tv'> =
    options.mediaType === 'all' ? ['movie', 'tv'] : [options.mediaType];

  const [companyRes, personRes, keywordRes] = await Promise.all([
    tmdbFetch<{ results?: Array<{ id: number; name: string }> }>('/search/company', {
      query: q,
      page: 1,
    }),
    tmdbFetch<{
      results?: Array<{
        id: number;
        name: string;
        popularity?: number;
        known_for?: Array<TmdbListItem & { media_type?: string }>;
      }>;
    }>('/search/person', { query: q, include_adult: 'false', page: 1 }),
    tmdbFetch<{ results?: Array<{ id: number; name: string }> }>('/search/keyword', {
      query: q,
      page: 1,
    }),
  ]);

  const seen = new Set<string>();
  const collected: MediaItem[] = [];
  let hasNextPage = false;
  let matchType: 'company' | 'person' | 'keyword' | null = null;

  const pushUnique = (item: MediaItem) => {
    if (!matchesYearFilter(item.releaseYear, yearFilter)) return;
    if (!seen.has(item.id)) {
      seen.add(item.id);
      collected.push(item);
    }
  };

  const discoverWithParam = async (
    target: 'movie' | 'tv',
    paramKey: 'with_companies' | 'with_keywords' | 'with_people',
    paramValue: string
  ) => {
    const params: Record<string, string | number> = {
      [paramKey]: paramValue,
      sort_by: 'popularity.desc',
      include_adult: 'false',
      page,
    };
    if (yearFilter) {
      if (yearFilter.exactYear) {
        if (target === 'movie') params.primary_release_year = yearFilter.exactYear;
        else params.first_air_date_year = yearFilter.exactYear;
      } else {
        const gteKey = target === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte';
        const lteKey = target === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte';
        params[gteKey] = `${yearFilter.minYear}-01-01`;
        params[lteKey] = `${yearFilter.maxYear}-12-31`;
      }
    }
    const res = await tmdbFetch<{ results?: TmdbListItem[]; total_pages?: number }>(
      `/discover/${target}`,
      params
    );
    if (page < (res?.total_pages ?? 1)) hasNextPage = true;
    for (const r of res?.results ?? []) {
      pushUnique(mapTmdbItem(r, target));
    }
  };

  const qLower = q.toLowerCase();

  // 1) Studio / Production Company match (e.g. "ghibli" -> Studio Ghibli, "pixar", "a24", "marvel")
  const matchingCompanies = (companyRes?.results ?? [])
    .filter((c) => {
      const name = c.name.toLowerCase();
      return name === qLower || name.includes(qLower) || qLower.includes(name);
    })
    .slice(0, 3);

  if (matchingCompanies.length > 0) {
    matchType = 'company';
    const companyIds = matchingCompanies.map((c) => c.id).join('|');
    await Promise.all(targets.map((t) => discoverWithParam(t, 'with_companies', companyIds)));
  }

  // 2) Director / Actor match (e.g. "hayao miyazaki", "christopher nolan", "keanu reeves")
  const topPerson = (personRes?.results ?? []).find((p) => {
    const name = p.name.toLowerCase();
    return name === qLower || name.includes(qLower) || qLower.includes(name);
  });

  if (topPerson && collected.length < limit) {
    if (!matchType) matchType = 'person';
    for (const kf of topPerson.known_for ?? []) {
      if (kf.media_type === 'movie' && targets.includes('movie')) {
        pushUnique(mapTmdbItem(kf, 'movie'));
      } else if (kf.media_type === 'tv' && targets.includes('tv')) {
        pushUnique(mapTmdbItem(kf, 'tv'));
      }
    }
    if (targets.includes('movie') && collected.length < limit) {
      await discoverWithParam('movie', 'with_people', String(topPerson.id));
    }
  }

  // 3) Thematic Keyword match (e.g. "time travel", "cyberpunk", "heist", "zombie")
  const matchingKeywords = (keywordRes?.results ?? [])
    .filter((k) => {
      const name = k.name.toLowerCase();
      return name === qLower || name.includes(qLower) || qLower.includes(name);
    })
    .slice(0, 2);

  if (matchingKeywords.length > 0 && collected.length < limit) {
    if (!matchType) matchType = 'keyword';
    const kwIds = matchingKeywords.map((k) => k.id).join('|');
    await Promise.all(targets.map((t) => discoverWithParam(t, 'with_keywords', kwIds)));
  }

  return {
    items: collected.slice(0, limit),
    hasNextPage,
    matchType,
  };
}
