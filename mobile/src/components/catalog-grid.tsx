import { useIsRestoring, type UseQueryResult } from '@tanstack/react-query';
import { useLayoutEffect, useRef, type ReactElement } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { CatalogResponse } from '@shared/types';
import { CatalogMessage } from '@/components/catalog-ui';
import { PosterCard } from '@/components/media-cards';
import { Pill } from '@/components/ui';
import { useCatalogOnline } from '@/lib/catalog-queries';
import { useWatchlist } from '@/lib/use-watchlist';
import { colors } from '@/theme';

/** Poster grid with offline-aware empty states and pagination, shared by Explore and Search. */
export function CatalogGrid({ query, page, setPage, header, resetKey, idle }: {
  query: UseQueryResult<CatalogResponse>;
  page: number;
  setPage: (page: number) => void;
  header: ReactElement;
  resetKey: string;
  /** Shown instead of results (for example before a search is entered). */
  idle?: string;
}) {
  const { width } = useWindowDimensions();
  const columns = width >= 1000 ? 6 : width >= 760 ? 5 : width >= 520 ? 4 : 2;
  const online = useCatalogOnline();
  const restoring = useIsRestoring();
  const { ids, toggle } = useWatchlist();
  const list = useRef<FlatList>(null);

  useLayoutEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); }, [page, resetKey]);

  const empty = idle
    ? <CatalogMessage message={idle} />
    : restoring
      ? <CatalogMessage loading message="Opening the saved catalog…" />
      : query.data
        ? <CatalogMessage message="No titles matched." />
        : !online
          ? <CatalogMessage message="This page hasn’t been saved. Go online to load it." />
          : query.isError
            ? <CatalogMessage message={query.error.message} onRetry={() => { void query.refetch(); }} />
            : <CatalogMessage loading message="Loading titles…" />;

  return (
    <FlatList
      ref={list}
      key={`${columns}:${resetKey}`}
      numColumns={columns}
      data={idle ? [] : query.data?.items ?? []}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <View style={[s.cell, { width: `${100 / columns}%` }]}>
          <PosterCard item={item} saved={ids.has(item.id)} onToggleSaved={toggle} />
        </View>
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={<View style={s.inset}>{empty}</View>}
      ListFooterComponent={!idle && (page > 1 || (query.data?.hasNextPage && page < 50)) ? (
        <View style={s.pagination}>
          {page > 1 ? <Pill label="Previous" icon="chevron-back" onPress={() => setPage(page - 1)} /> : null}
          <Text style={s.page}>Page {page}</Text>
          {query.data?.hasNextPage && page < 50 ? <Pill label="Next" icon="chevron-forward" onPress={() => setPage(page + 1)} /> : null}
        </View>
      ) : undefined}
      refreshControl={<RefreshControl
        refreshing={online && query.isRefetching}
        onRefresh={() => { if (online) void query.refetch(); }}
        tintColor={colors.accent}
        colors={[colors.deep]}
      />}
      contentContainerStyle={s.content}
      keyboardShouldPersistTaps="handled"
    />
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 10, paddingBottom: 28, width: '100%', maxWidth: 1120, alignSelf: 'center' },
  cell: { padding: 6 },
  inset: { paddingHorizontal: 6 },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 },
  page: { color: colors.sub, fontSize: 13 },
});
