import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { fetchSuggestions, type CatalogCategory } from './api';
import { useCatalogOnline } from './catalog-queries';

/** Debounced autocomplete. Uses a non-persisted query key, so suggestions are never cached across launches. */
export function useSuggestions(input: string, category: CatalogCategory) {
  const online = useCatalogOnline();
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(input.trim()), 220);
    return () => clearTimeout(timer);
  }, [input]);
  const enabled = online && debounced.length >= 2;
  const query = useQuery({
    queryKey: ['suggest', category, debounced] as const,
    queryFn: ({ signal }) => fetchSuggestions(debounced, category, signal),
    enabled,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: false,
  });
  return { items: enabled && debounced === input.trim() ? query.data?.suggestions ?? [] : [], completion: query.data?.completion ?? null, loading: enabled && query.isFetching };
}
