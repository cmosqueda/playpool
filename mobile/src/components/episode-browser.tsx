import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { EpisodeItem } from '@shared/types';
import {
  EPISODES_PER_CHUNK, episodeKey, filterEpisodes, searchEpisodes, sortEpisodes,
  type EpisodeFilter, type EpisodeOrder, type EpisodeProgress,
} from '@/lib/episodes';
import { radius, themed, useTheme } from '@/theme';
import { PressScale, Reveal } from './motion';
import { CircleButton, Pill } from './ui';

const filters: { id: EpisodeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'bookmarked', label: 'Bookmarked' },
  { id: 'progress', label: 'In progress' },
  { id: 'unwatched', label: 'Unwatched' },
  { id: 'watched', label: 'Watched' },
];

const useStyles = themed((c) => ({
  wrap: { gap: 12 },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 46, borderRadius: 23,
    backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairlineStrong,
  },
  input: { flex: 1, color: c.text, fontSize: 15.5, paddingVertical: 9 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 8 },
  count: { color: c.tertiary, fontSize: 12.5 },
  empty: { color: c.sub, fontSize: 14.5, paddingVertical: 18, textAlign: 'center' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: radius.card,
    backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairline,
  },
  rowCurrent: { borderColor: c.accent },
  still: { width: 96, aspectRatio: 16 / 9, borderRadius: 10, overflow: 'hidden', backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  stillNumber: { color: c.tertiary, fontSize: 18, fontWeight: '600' },
  title: { color: c.text, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  meta: { color: c.tertiary, fontSize: 12.5 },
  track: { height: 3, borderRadius: 2, backgroundColor: c.hairlineStrong, marginTop: 6, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2, backgroundColor: c.accent },
  now: { color: c.accent, fontSize: 11.5, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
}));

/** Search, filter, sort and chunked list for a season's episodes (details screen and player). */
export function EpisodeBrowser({ episodes, saved, progress, currentKey, onPlay, onToggleBookmark, resetKey }: {
  episodes: EpisodeItem[];
  saved: ReadonlySet<string>;
  progress: ReadonlyMap<string, EpisodeProgress>;
  currentKey?: string;
  onPlay: (episode: EpisodeItem) => void;
  onToggleBookmark: (episode: EpisodeItem) => void;
  resetKey?: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<EpisodeFilter>('all');
  const [order, setOrder] = useState<EpisodeOrder>('oldest');
  const [visible, setVisible] = useState(EPISODES_PER_CHUNK);

  useEffect(() => { setVisible(EPISODES_PER_CHUNK); }, [query, filter, order, resetKey]);

  const results = useMemo(
    () => sortEpisodes(filterEpisodes(searchEpisodes(episodes, query), filter, saved, progress), order),
    [episodes, query, filter, saved, progress, order],
  );
  const shown = results.slice(0, visible);

  return (
    <View style={s.wrap}>
      <View style={s.field}>
        <Ionicons name="search" size={17} color={colors.tertiary} />
        <TextInput
          accessibilityLabel="Search episodes"
          placeholder="Search by title or number"
          placeholderTextColor={colors.tertiary}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          returnKeyType="search"
          style={s.input}
        />
        {query ? (
          <Pressable accessibilityLabel="Clear episode search" hitSlop={8} onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color={colors.tertiary} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
        <Pill
          label={order === 'oldest' ? 'Oldest first' : 'Newest first'}
          icon={order === 'oldest' ? 'arrow-up' : 'arrow-down'}
          onPress={() => setOrder(order === 'oldest' ? 'newest' : 'oldest')}
        />
        {filters.map((item) => (
          <Pill key={item.id} label={item.label} selected={filter === item.id} onPress={() => setFilter(item.id)} />
        ))}
      </ScrollView>
      <Text style={s.count}>
        {results.length === episodes.length ? `${episodes.length} episodes` : `${results.length} of ${episodes.length} episodes`}
      </Text>

      {shown.length === 0 ? <Text style={s.empty}>No episodes match your search or filter.</Text> : null}
      {shown.map((item, index) => {
        const key = episodeKey(item.seasonNumber, item.episodeNumber);
        const p = progress.get(key);
        const pct = p && p.durationSeconds > 0 ? Math.min(100, Math.round((p.progressSeconds / p.durationSeconds) * 100)) : 0;
        const bookmarked = saved.has(key);
        const current = key === currentKey;
        return (
          <Reveal key={key} index={index % EPISODES_PER_CHUNK}>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`Play episode ${item.episodeNumber}, ${item.title}`}
              onPress={() => onPlay(item)}
              style={[s.row, current && s.rowCurrent]}
              scale={0.985}
            >
              <View style={s.still}>
                {item.stillUrl ? <Image source={item.stillUrl} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : (
                  <Text style={s.stillNumber}>{item.episodeNumber}</Text>
                )}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                {current ? <Text style={s.now}>Now playing</Text> : null}
                <Text numberOfLines={2} style={s.title}>{item.episodeNumber}. {item.title}</Text>
                <Text style={s.meta}>{[item.durationMinutes ? `${item.durationMinutes} min` : null, item.airDate].filter(Boolean).join(' · ')}</Text>
                {pct > 0 ? <View style={s.track}><View style={[s.fill, { width: `${pct}%` }]} /></View> : null}
              </View>
              <CircleButton
                icon={bookmarked ? 'bookmark' : 'bookmark-outline'}
                label={bookmarked ? `Remove bookmark for episode ${item.episodeNumber}` : `Bookmark episode ${item.episodeNumber}`}
                size={36}
                active={bookmarked}
                onPress={() => onToggleBookmark(item)}
              />
            </PressScale>
          </Reveal>
        );
      })}
      {results.length > shown.length ? (
        <View style={{ alignItems: 'center' }}>
          <Pill label={`Show more (${results.length - shown.length} left)`} icon="chevron-down" onPress={() => setVisible((n) => n + EPISODES_PER_CHUNK)} />
        </View>
      ) : null}
    </View>
  );
}
