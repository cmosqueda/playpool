import type {
  AudioTrack,
  CatalogResponse,
  HealthResponse,
  HlsStreamItem,
  MediaDetail,
  MediaType,
  ProviderResolveResponse,
  ProviderStatusResponse,
  SearchSuggestResponse,
  SubtitleSearchResponse,
} from '@shared/types';

import { shouldBypassHttpCache } from './refresh';

async function apiGet<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
  signal?: AbortSignal
): Promise<T> {
  const url = new URL(path, window.location.origin);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
    cache: shouldBypassHttpCache() ? 'reload' : 'default',
    signal,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export function fetchSubtitleOptions(
  options: { tmdbId: number; type: MediaType; season: number; episode: number },
  signal?: AbortSignal
): Promise<SubtitleSearchResponse> {
  return apiGet<SubtitleSearchResponse>(
    '/api/subtitles',
    { tmdbId: options.tmdbId, type: options.type, season: options.season, episode: options.episode },
    signal
  );
}

/** Subtitle files come through the server so the browser can read them despite CORS. */
export async function fetchSubtitleFileText(url: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(`/api/subtitles/file?url=${encodeURIComponent(url)}`, { signal });
  if (!res.ok) throw new Error(`Subtitle file failed (${res.status})`);
  return res.text();
}

export function fetchHealth(): Promise<HealthResponse> {
  return apiGet<HealthResponse>('/api/health');
}

export function fetchCatalog(options: {
  category?: 'all' | MediaType;
  q?: string;
  genre?: string;
  year?: string;
  sort?: string;
  page?: number;
  exclude?: string;
}, signal?: AbortSignal): Promise<CatalogResponse> {
  return apiGet<CatalogResponse>('/api/catalog', options, signal);
}

export function fetchMediaDetail(
  type: MediaType,
  id: string,
  season = 1,
  signal?: AbortSignal
): Promise<MediaDetail> {
  return apiGet<MediaDetail>(`/api/media/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
    season,
  }, signal);
}

export function fetchResolvedProviders(options: {
  type: MediaType;
  id: string;
  season?: number;
  episode?: number;
  audio?: AudioTrack;
  tmdbId?: number | null;
  malId?: number | null;
  anilistId?: number | null;
  format?: string | null;
}): Promise<ProviderResolveResponse> {
  return apiGet<ProviderResolveResponse>('/api/providers/resolve', {
    type: options.type,
    id: options.id,
    season: options.season ?? 1,
    episode: options.episode ?? 1,
    audio: options.audio ?? 'sub',
    tmdbId: options.tmdbId ?? undefined,
    malId: options.malId ?? undefined,
    anilistId: options.anilistId ?? undefined,
    format: options.format ?? undefined,
  });
}

export async function fetchHlsStreams(signal?: AbortSignal): Promise<HlsStreamItem[]> {
  const res = await apiGet<{ streams: HlsStreamItem[] }>('/api/hls/streams', undefined, signal);
  return res.streams;
}

export function fetchSearchSuggestions(
  options: {
    q: string;
    category?: 'all' | MediaType;
    limit?: number;
  },
  signal?: AbortSignal
): Promise<SearchSuggestResponse> {
  return apiGet<SearchSuggestResponse>('/api/search/suggest', options, signal);
}

export function fetchProviderStatus(refresh = false): Promise<ProviderStatusResponse> {
  return apiGet<ProviderStatusResponse>('/api/providers/status', refresh ? { refresh: '1' } : undefined);
}
