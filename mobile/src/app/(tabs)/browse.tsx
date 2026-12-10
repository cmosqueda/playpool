import { useInfiniteQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from '@/components/motion';
import { CatalogGrid } from '@/components/catalog-grid';
import { CatalogTimestamp } from '@/components/catalog-ui';
import { useUi, type IconName } from '@/components/ui';
import type { CatalogCategory, CatalogSort } from '@/lib/api';
import { fetchCatalog } from '@/lib/api';
import { useCatalogOnline } from '@/lib/catalog-queries';
import { themed, useTheme } from '@/theme';

const sorts: { id: CatalogSort; label: string }[] = [
  { id: 'trending', label: 'Trending' },
  { id: 'popular', label: 'Popular' },
  { id: 'top_rated', label: 'Top rated' },
  { id: 'recent', label: 'Recent' },
];

const useStyles = themed((c) => ({
  header: { backgroundColor: c.bg, paddingTop: 10, paddingBottom: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: c.hairline, marginHorizontal: -10, paddingHorizontal: 16 },
  segments: { flexDirection: 'row', backgroundColor: c.frostedStrong, borderRadius: 16, padding: 3, gap: 2 },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 36, borderRadius: 13 },
  segmentOn: { backgroundColor: c.primary },
  segmentText: { color: c.sub, fontSize: 13, fontWeight: '700', letterSpacing: -0.1 },
  segmentTextOn: { color: c.onPrimary },
  sorts: { flexDirection: 'row', gap: 6, paddingRight: 8 },
  chip: { height: 28, paddingHorizontal: 12, borderRadius: 14, justifyContent: 'center', backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairline },
  chipOn: { backgroundColor: c.accent + '2E', borderColor: c.accent },
  chipText: { color: c.sub, fontSize: 12.5, fontWeight: '600' },
  chipTextOn: { color: c.accent },
  note: { color: c.tertiary, fontSize: 12 },
}));

export default function BrowseScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const ui = useUi();
  const params = useLocalSearchParams<{ category?: string }>();
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [sort, setSort] = useState<CatalogSort>('trending');
  const online = useCatalogOnline();
  const infinite = useInfiniteQuery({
    queryKey: ['catalog', 'infinite', { category, sort }] as const,
    queryFn: ({ pageParam, signal }) => fetchCatalog({ category, sort, q: '', page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasNextPage && last.page < 50 ? last.page + 1 : undefined),
  });
  const query = useMemo(() => {
    const pages = infinite.data?.pages;
    const seen = new Set<string>();
    const items = (pages ?? []).flatMap((p) => p.items).filter((item) => !seen.has(item.id) && !!seen.add(item.id));
    return {
      data: pages ? { items, hasNextPage: !!infinite.hasNextPage } : undefined,
      isError: infinite.isError,
      error: infinite.error,
      isRefetching: infinite.isRefetching && !infinite.isFetchingNextPage,
      refetch: infinite.refetch,
    };
  }, [infinite.data, infinite.hasNextPage, infinite.isError, infinite.error, infinite.isRefetching, infinite.isFetchingNextPage, infinite.refetch]);
  const first = infinite.data?.pages[0];
  const categories: { id: CatalogCategory; label: string; icon: IconName; color: string }[] = [
    { id: 'all', label: 'All', icon: 'apps-outline', color: colors.accent },
    { id: 'movie', label: 'Movies', icon: 'film-outline', color: colors.accent },
    { id: 'tv', label: 'Series', icon: 'tv-outline', color: colors.teal },
    { id: 'anime', label: 'Anime', icon: 'sparkles-outline', color: colors.purple },
  ];

  useEffect(() => {
    const next = categories.find((c) => c.id === params.category)?.id;
    if (next) setCategory(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.category]);

  const header = (
    <View style={s.header}>
      <View style={s.segments} accessibilityRole="tablist">
        {categories.map(({ id, label, icon, color }) => {
          const on = category === id;
          return (
            <PressScale key={id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setCategory(id)} style={[s.segment, on && s.segmentOn]} scale={0.95}>
              <Ionicons name={icon} size={15} color={on ? colors.onPrimary : color} />
              <Text numberOfLines={1} style={[s.segmentText, on && s.segmentTextOn]}>{label}</Text>
            </PressScale>
          );
        })}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.sorts}>
        {sorts.map(({ id, label }) => (
          <PressScale key={id} accessibilityRole="button" accessibilityState={{ selected: sort === id }} onPress={() => setSort(id)} style={[s.chip, sort === id && s.chipOn]} scale={0.95}>
            <Text style={[s.chipText, sort === id && s.chipTextOn]}>{label}</Text>
          </PressScale>
        ))}
      </ScrollView>
      {query.data && (!online || infinite.isRefetchError) ? <CatalogTimestamp updatedAt={infinite.dataUpdatedAt} online={online} refreshFailed={infinite.isRefetchError} /> : null}
      {first?.dataSource === 'mock' ? <Text style={s.note}>Showing sample titles.</Text> : null}
    </View>
  );

  return (
    <View style={ui.screen}>
      <CatalogGrid
        query={query}
        header={header}
        stickyHeader
        resetKey={`${category}:${sort}`}
        loadingMore={infinite.isFetchingNextPage}
        onEndReached={() => { if (infinite.hasNextPage && !infinite.isFetchingNextPage && !infinite.isError) void infinite.fetchNextPage(); }}
      />
    </View>
  );
}
