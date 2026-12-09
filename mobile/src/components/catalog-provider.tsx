import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import * as Network from 'expo-network';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { ApiError, configuredApiUrl } from '@/lib/api';
import { catalogCacheMaxAge, createCatalogPersistence } from '@/lib/catalog-persistence';

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: catalogCacheMaxAge,
      retry: (count, error) => count < 1 && (!(error instanceof ApiError) || error.retryable),
    },
  },
});
const persistOptions = createCatalogPersistence(Storage, configuredApiUrl);

onlineManager.setOnline(false);
onlineManager.setEventListener((setOnline) => {
  let listening = true;
  let receivedEvent = false;
  const update = (state: Network.NetworkState) =>
    setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  const subscription = Network.addNetworkStateListener((state) => {
    receivedEvent = true;
    update(state);
  });
  void Network.getNetworkStateAsync().then(
    (state) => { if (listening && !receivedEvent) update(state); },
    () => { if (listening && !receivedEvent) setOnline(true); },
  );
  return () => {
    listening = false;
    subscription.remove();
  };
});

export function CatalogProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (AppState.currentState) focusManager.setFocused(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
    return () => subscription.remove();
  }, []);

  return (
    <PersistQueryClientProvider client={client} persistOptions={persistOptions}>
      {children}
    </PersistQueryClientProvider>
  );
}
