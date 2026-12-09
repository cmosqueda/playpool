import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CatalogGrid } from '@/components/catalog-grid';
import { CatalogTimestamp } from '@/components/catalog-ui';
import { Pill, ui } from '@/components/ui';
import type { CatalogCategory } from '@/lib/api';
import { catalogQuery, useCatalogOnline } from '@/lib/catalog-queries';
import { colors } from '@/theme';

const scopes: { id: CatalogCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'Series' },
  { id: 'anime', label: 'Anime' },
];

export default function SearchScreen() {
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [page, setPage] = useState(1);
  const online = useCatalogOnline();
  const query = useQuery({ ...catalogQuery({ category, sort: 'trending', q, page }), enabled: q.length > 0 });

  function submit() {
    setQ(draft.trim());
    setPage(1);
  }

  const header = (
    <View style={s.header}>
      <View style={s.field}>
        <Ionicons name="search" size={18} color={colors.tertiary} />
        <TextInput
          accessibilityLabel="Search titles"
          placeholder="Search titles, plots…"
          placeholderTextColor={colors.tertiary}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={submit}
          returnKeyType="search"
          maxLength={120}
          autoCorrect={false}
          autoFocus
          style={s.input}
        />
        {draft ? (
          <Pressable accessibilityLabel="Clear search" hitSlop={8} onPress={() => { setDraft(''); setQ(''); setPage(1); }}>
            <Ionicons name="close-circle" size={18} color={colors.tertiary} />
          </Pressable>
        ) : null}
      </View>
      <View style={s.row}>
        {scopes.map(({ id, label }) => (
          <Pill key={id} label={label} selected={category === id} onPress={() => { setCategory(id); setPage(1); }} />
        ))}
      </View>
      {q ? <Text accessibilityRole="header" style={s.heading}>Results for “{q}”</Text> : null}
      {q && query.data ? <CatalogTimestamp updatedAt={query.dataUpdatedAt} online={online} refreshFailed={query.isRefetchError} /> : null}
    </View>
  );

  return (
    <View style={ui.screen}>
      <CatalogGrid
        query={query}
        page={page}
        setPage={setPage}
        header={header}
        resetKey={`${category}:${q}`}
        idle={q ? undefined : 'Search movies, series and anime.'}
      />
    </View>
  );
}

const s = StyleSheet.create({
  header: { gap: 12, paddingHorizontal: 6, paddingTop: 16, paddingBottom: 10 },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 48, borderRadius: 24,
    backgroundColor: colors.frosted, borderWidth: 1, borderColor: colors.hairlineStrong,
  },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heading: { color: colors.text, fontSize: 19, fontWeight: '600', letterSpacing: -0.4 },
});
