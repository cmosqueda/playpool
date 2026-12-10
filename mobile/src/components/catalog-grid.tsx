import { useIsRestoring } from '@tanstack/react-query';
import { useLayoutEffect, useRef, type ReactElement } from 'react';
import { FlatList, RefreshControl, Text, View, useWindowDimensions } from 'react-native';
import type { CatalogResponse } from '@shared/types';
import { Dots } from '@/components/ui';
import { CatalogMessage } from '@/components/catalog-ui';
import { PosterCard } from '@/components/media-cards';
import { Pill } from '@/components/ui';
import { useCatalogOnline } from '@/lib/catalog-queries';
import { useWatchlist } from '@/lib/use-watchlist';
import { themed, useTheme } from '@/theme';

const useStyles = themed((c) => ({
  content: { paddingHorizontal: 10, paddingBottom: 28, width: '100%', maxWidth: 1120, alignSelf: 'center' },
  cell: { padding: 6 },
  inset: { paddingHorizontal: 6 },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 },
  page: { color: c.sub, fontSize: 13 },
}));

/** The parts of a query result the grid needs; satisfied by both paged and infinite queries. */
export interface GridSource {
  data?: Pick<CatalogResponse, 'items' | 'hasNextPage'> | undefined;
  isError: boolean;
  error: Error | null;
  isRefetching: boolean;
  refetch: () => unknown;
}

/**
 * Poster grid with offline-aware empty states, shared by Explore and Search. Give it `setPage` for
 * Previous/Next paging, or `onEndReached` to load more as the list is scrolled to the bottom.
 */
export function CatalogGrid({ query, page = 1, setPage, onEndReached, loadingMore, header, stickyHeader, resetKey, idle }: {
  query: GridSource;
  page?: number;
  setPage?: (page: number) => void;
  onEndReached?: () => void;
  loadingMore?: boolean;
  header: ReactElement;
  /** Keeps the header pinned to the top while the list scrolls. */
  stickyHeader?: boolean;
  resetKey: string;
  /** Shown instead of results (for example before a search is entered). */
  idle?: string;
}) {
  const { width } = useWindowDimensions();
  const { colors, quality } = useTheme();
  const s = useStyles();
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
            ? <CatalogMessage message={(query.error?.message ?? 'Something went wrong.')} onRetry={() => { void query.refetch(); }} />
            : <CatalogMessage loading message="Loading titles…" />;

  return (
    <FlatList
      ref={list}
      key={columns}
      numColumns={columns}
      data={idle ? [] : query.data?.items ?? []}
      keyExtractor={(item) => item.id}
      initialNumToRender={quality === 'performance' ? 8 : 12}
      windowSize={quality === 'performance' ? 5 : 9}
      renderItem={({ item, index }) => (
        <View style={[s.cell, { width: `${100 / columns}%` }]}>
          <PosterCard item={item} index={index % columns + Math.floor(index / columns)} saved={ids.has(item.id)} onToggleSaved={toggle} />
        </View>
      )}
      ListHeaderComponent={header}
      stickyHeaderIndices={stickyHeader ? [0] : undefined}
      removeClippedSubviews
      ListEmptyComponent={<View style={s.inset}>{empty}</View>}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      ListFooterComponent={onEndReached ? (
        <View style={s.pagination}>
          {loadingMore ? <Dots /> : !query.data?.hasNextPage && (query.data?.items.length ?? 0) > 0 ? <Text style={s.page}>You’ve reached the end</Text> : null}
        </View>
      ) : !idle && setPage && (page > 1 || (query.data?.hasNextPage && page < 50)) ? (
        <View style={s.pagination}>
          {page > 1 && setPage ? <Pill label="Previous" icon="chevron-back" onPress={() => setPage(page - 1)} /> : null}
          <Text style={s.page}>Page {page}</Text>
          {query.data?.hasNextPage && page < 50 && setPage ? <Pill label="Next" icon="chevron-forward" onPress={() => setPage(page + 1)} /> : null}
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
