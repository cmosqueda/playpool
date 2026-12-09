import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient, PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';

export const catalogCacheMaxAge = 7 * 24 * 60 * 60 * 1000;
const maxCachedQueries = 100;
type CatalogStorage = NonNullable<Parameters<typeof createAsyncStoragePersister>[0]['storage']>;

export function createCatalogPersistence(
  storage: CatalogStorage,
  apiUrl: string | undefined,
): PersistQueryClientProviderProps['persistOptions'] {
  return {
    maxAge: catalogCacheMaxAge,
    buster: 'playpool-mobile-catalog-v1',
    dehydrateOptions: {
      shouldDehydrateQuery: ({ queryKey, state }) =>
        queryKey[0] === 'catalog' && state.data !== undefined &&
        Date.now() - state.dataUpdatedAt <= catalogCacheMaxAge,
    },
    persister: createAsyncStoragePersister({
      storage,
      key: `playpool:catalog:${apiUrl ?? 'unconfigured'}`,
      throttleTime: 0,
      deserialize: (serialized) => {
        const client = JSON.parse(serialized) as PersistedClient;
        const cutoff = Date.now() - catalogCacheMaxAge;
        client.clientState.queries = client.clientState.queries.filter(({ state }) => state.dataUpdatedAt >= cutoff);
        return client;
      },
      serialize: (client) => {
        // Keep the last good result even if a later refresh failed or was interrupted.
        const queries = [...client.clientState.queries]
          .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
          .slice(0, maxCachedQueries)
          .map((query) => ({
            ...query,
            state: {
              ...query.state,
              error: null,
              fetchFailureCount: 0,
              fetchFailureReason: null,
              fetchStatus: 'idle',
              status: 'success',
            },
          }));
        return JSON.stringify({ ...client, clientState: { queries, mutations: [] } });
      },
    }),
  };
}
