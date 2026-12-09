import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CatalogGrid } from '@/components/catalog-grid';
import { CatalogTimestamp } from '@/components/catalog-ui';
import { Pill, ui, type IconName } from '@/components/ui';
import type { CatalogCategory, CatalogSort } from '@/lib/api';
import { catalogQuery, useCatalogOnline } from '@/lib/catalog-queries';
import { colors } from '@/theme';

const categories: { id: CatalogCategory; label: string; icon: IconName; color: string }[] = [
  { id: 'all', label: 'All', icon: 'apps-outline', color: colors.accent },
  { id: 'movie', label: 'Movies', icon: 'film-outline', color: colors.accent },
  { id: 'tv', label: 'Series', icon: 'tv-outline', color: colors.teal },
  { id: 'anime', label: 'Anime', icon: 'sparkles-outline', color: colors.purple },
];

const sorts: { id: CatalogSort; label: string }[] = [
  { id: 'trending', label: 'Trending' },
  { id: 'popular', label: 'Popular' },
  { id: 'top_rated', label: 'Top rated' },
  { id: 'recent', label: 'Recent' },
];

export default function BrowseScreen() {
  const params = useLocalSearchParams<{ category?: string }>();
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [sort, setSort] = useState<CatalogSort>('trending');
  const [page, setPage] = useState(1);
  const online = useCatalogOnline();
  const query = useQuery(catalogQuery({ category, sort, q: '', page }));

  useEffect(() => {
    const next = categories.find((c) => c.id === params.category)?.id;
    if (next) { setCategory(next); setPage(1); }
  }, [params.category]);

  const header = (
    <View style={s.header}>
      <Text accessibilityRole="header" style={s.title}>Explore</Text>
      <View style={s.row}>
        {categories.map(({ id, label, icon, color }) => (
          <Pill key={id} label={label} icon={icon} iconColor={color} selected={category === id} onPress={() => { setCategory(id); setPage(1); }} />
        ))}
      </View>
      <View style={s.row}>
        {sorts.map(({ id, label }) => (
          <Pill key={id} label={label} selected={sort === id} onPress={() => { setSort(id); setPage(1); }} />
        ))}
      </View>
      {query.data ? <CatalogTimestamp updatedAt={query.dataUpdatedAt} online={online} refreshFailed={query.isRefetchError} /> : null}
      {query.data?.dataSource === 'mock' ? <Text style={s.note}>Showing sample titles.</Text> : null}
    </View>
  );

  return (
    <View style={ui.screen}>
      <CatalogGrid query={query} page={page} setPage={setPage} header={header} resetKey={`${category}:${sort}`} />
    </View>
  );
}

const s = StyleSheet.create({
  header: { gap: 12, paddingHorizontal: 6, paddingTop: 16, paddingBottom: 10 },
  title: { color: colors.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { color: colors.tertiary, fontSize: 13 },
});
