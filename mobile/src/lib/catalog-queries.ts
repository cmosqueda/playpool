import { onlineManager, queryOptions, type QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import type { CatalogResponse, MediaItem, MediaType } from '@shared/types';
import { fetchCatalog, fetchMediaDetail, type CatalogRequest } from './api';

const catalogPages = ['catalog', 'pages'] as const;

export function catalogQuery(request: CatalogRequest) {
  return queryOptions({
    queryKey: [...catalogPages, request] as const,
    queryFn: ({ signal }) => fetchCatalog(request, signal),
  });
}

export function mediaQuery(type: MediaType, id: string, season: number) {
  return queryOptions({
    queryKey: ['catalog', 'detail', type, id, season] as const,
    queryFn: ({ signal }) => fetchMediaDetail(type, id, season, signal),
  });
}

export function findCachedCatalogTitle(client: QueryClient, type: MediaType, id: string) {
  let best: { media: MediaItem; updatedAt: number } | undefined;
  for (const [key, catalog] of client.getQueriesData<CatalogResponse>({ queryKey: catalogPages })) {
    const updatedAt = client.getQueryState(key)?.dataUpdatedAt ?? 0;
    if (best && updatedAt <= best.updatedAt) continue;
    const media = catalog?.items.find((item) => item.mediaType === type && item.externalId === id);
    if (media) best = { media, updatedAt };
  }
  return best;
}

const subscribeOnline = (notify: () => void) => onlineManager.subscribe(notify);
const getOnline = () => onlineManager.isOnline();

export function useCatalogOnline() {
  return useSyncExternalStore(subscribeOnline, getOnline);
}
