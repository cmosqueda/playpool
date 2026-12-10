import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { CatalogGrid } from '@/components/catalog-grid';
import { CatalogTimestamp } from '@/components/catalog-ui';
import { Pill, useUi } from '@/components/ui';
import type { CatalogCategory } from '@/lib/api';
import { catalogQuery, useCatalogOnline } from '@/lib/catalog-queries';
import { mediaLabels } from '@/lib/media';
import { useSuggestions } from '@/lib/use-suggestions';
import { themed, useTheme } from '@/theme';

const scopes: { id: CatalogCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'Series' },
  { id: 'anime', label: 'Anime' },
];

const useStyles = themed((c) => ({
  header: { gap: 12, paddingHorizontal: 6, paddingTop: 16, paddingBottom: 10 },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 48, borderRadius: 24,
    backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairlineStrong,
  },
  input: { flex: 1, color: c.text, fontSize: 16, paddingVertical: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heading: { color: c.text, fontSize: 19, fontWeight: '600', letterSpacing: -0.4 },
  panel: { borderRadius: 18, backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairlineStrong, overflow: 'hidden' },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  thumb: { width: 36, height: 54, borderRadius: 8, backgroundColor: c.surface, overflow: 'hidden' },
  sTitle: { color: c.text, fontSize: 15, fontWeight: '500' },
  sMeta: { color: c.tertiary, fontSize: 12.5, marginTop: 1 },
  divider: { height: 1, backgroundColor: c.hairline },
  hint: { color: c.tertiary, fontSize: 12.5, paddingHorizontal: 14, paddingVertical: 10 },
}));

export default function SearchScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const ui = useUi();
  const router = useRouter();
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(true);
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [page, setPage] = useState(1);
  const online = useCatalogOnline();
  const suggestions = useSuggestions(draft, category);
  const query = useQuery({ ...catalogQuery({ category, sort: 'trending', q, page }), enabled: q.length > 0 });
  const showSuggestions = focused && draft.trim().length >= 2 && draft.trim() !== q && suggestions.items.length > 0;

  function submit(text = draft) {
    const next = text.trim();
    setDraft(next);
    setQ(next);
    setPage(1);
    Keyboard.dismiss();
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
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={() => submit()}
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
      {showSuggestions ? (
        <View style={s.panel} accessibilityLabel="Suggestions">
          {suggestions.items.slice(0, 6).map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <View style={s.divider} /> : null}
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${item.title}, ${mediaLabels[item.mediaType]}`}
                onPress={() => { Keyboard.dismiss(); router.push({ pathname: '/media/[type]/[id]', params: { type: item.mediaType, id: item.externalId } }); }}
                style={({ pressed }) => [s.suggestion, pressed && { opacity: 0.7 }]}
              >
                <View style={s.thumb}>{item.posterUrl ? <Image source={item.posterUrl} contentFit="cover" style={{ flex: 1 }} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={s.sTitle}>{item.title}</Text>
                  <Text style={s.sMeta}>{[mediaLabels[item.mediaType], item.releaseYear].filter(Boolean).join(' · ')}</Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color={colors.tertiary} />
              </Pressable>
            </View>
          ))}
          <View style={s.divider} />
          <Pressable accessibilityRole="button" onPress={() => submit()} style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <Text style={[s.hint, { color: colors.accent }]}>See all results for “{draft.trim()}”</Text>
          </Pressable>
        </View>
      ) : null}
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
        idle={q ? undefined : online ? 'Search movies, series and anime.' : 'You’re offline. Search needs a connection; browse saved titles in Explore.'}
      />
    </View>
  );
}
