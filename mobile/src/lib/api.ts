import type { CatalogResponse, HealthResponse, MediaDetail, MediaType } from '@shared/types';

export const configuredApiUrl = process.env.EXPO_PUBLIC_PLAYPOOL_API_URL?.trim();

export class ApiError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message);
  }
}

function apiOrigin() {
  if (!configuredApiUrl) {
    throw new ApiError('Set EXPO_PUBLIC_PLAYPOOL_API_URL in mobile/.env.local.');
  }
  let origin: URL;
  try {
    origin = new URL(configuredApiUrl);
  } catch {
    throw new ApiError('Enter a valid PlayPool API origin in mobile/.env.local.');
  }

  // An embedded Android bundle can run without __DEV__ even in a debug APK.
  const isLoopback = origin.hostname === '127.0.0.1' || origin.hostname === 'localhost';
  const supportedProtocol = origin.protocol === 'https:' || (origin.protocol === 'http:' && (__DEV__ || isLoopback));
  if (
    !supportedProtocol || !origin.host || origin.pathname !== '/' ||
    origin.search || origin.hash || origin.username || origin.password
  ) {
    throw new ApiError('Use the PlayPool HTTPS origin without a path. Localhost HTTP is available for local testing.');
  }
  return origin;
}

async function apiGet(
  path: string,
  params?: Record<string, string | number>,
  signal?: AbortSignal,
  timeoutMs = 20_000,
): Promise<unknown> {
  const url = new URL(path, apiOrigin());
  for (const [name, value] of Object.entries(params ?? {})) {
    if (value !== '') url.searchParams.set(name, String(value));
  }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    cancel();
  }, timeoutMs);
  try {
    const response = await fetch(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new ApiError(
        typeof body?.error === 'string' ? body.error : `PlayPool API returned HTTP ${response.status}.`,
        response.status >= 500,
      );
    }
    return await response.json();
  } catch (error) {
    if (timedOut) throw new ApiError('The PlayPool API took too long to respond.', true);
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function checkApiHealth(): Promise<Pick<HealthResponse, 'status'>> {
  const body = await apiGet('/api/health', undefined, undefined, 8000) as Partial<HealthResponse> | null;
  if (body?.status !== 'ok') {
    throw new ApiError('The server did not return a PlayPool health response.');
  }
  return { status: body.status };
}

export type CatalogCategory = 'all' | MediaType;
export type CatalogSort = 'trending' | 'popular' | 'top_rated' | 'recent';
export type CatalogRequest = { category: CatalogCategory; sort: CatalogSort; q: string; page: number };

export async function fetchCatalog(params: CatalogRequest, signal: AbortSignal): Promise<CatalogResponse> {
  const body = await apiGet('/api/catalog', params, signal) as CatalogResponse | null;
  if (!body || !Array.isArray(body.items) || typeof body.hasNextPage !== 'boolean') {
    throw new ApiError('The server did not return a PlayPool catalog.');
  }
  return body;
}

export async function fetchMediaDetail(type: MediaType, id: string, season: number, signal: AbortSignal): Promise<MediaDetail> {
  const body = await apiGet(`/api/media/${type}/${encodeURIComponent(id)}`, { season }, signal) as MediaDetail | null;
  if (!body || body.mediaType !== type || body.externalId !== id ||
    typeof body.title !== 'string' || !Array.isArray(body.seasons) || !Array.isArray(body.episodes)) {
    throw new ApiError('The server did not return details for this title.');
  }
  return body;
}
