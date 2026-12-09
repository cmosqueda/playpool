import { Ionicons } from '@expo/vector-icons';
import { useIsRestoring, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { MediaItem, MediaType } from '@shared/types';
import { CatalogMessage } from '@/components/catalog-ui';
import { PosterCard, WideCard } from '@/components/media-cards';
import { CircleButton, Pill, Scrim, SectionHeader, ui } from '@/components/ui';
import { useLibrary } from '@/db/connection';
import { checkApiHealth } from '@/lib/api';
import { catalogQuery, useCatalogOnline } from '@/lib/catalog-queries';
import { mediaLabels } from '@/lib/media';
import { useWatchlist } from '@/lib/use-watchlist';
import { colors } from '@/theme';

const trending = (category: MediaType) => catalogQuery({ category, sort: 'trending', q: '', page: 1 });

function Hero({ items, saved, onToggle }: { items: MediaItem[]; saved: Set<string>; onToggle: (item: MediaItem) => void }) {
  const { width } = useWindowDimensions();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const height = Math.min(Math.round(width * 1.22), 520);
  return (
    <View>
      <FlatList
        horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        data={items}
        keyExtractor={(item) => item.id}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => {
          const image = item.posterUrl ?? item.backdropUrl;
          const open = () => router.push({ pathname: '/media/[type]/[id]', params: { type: item.mediaType, id: item.externalId } });
          return (
            <View style={{ width, height }}>
              {image ? <Image source={image} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : null}
              <Scrim from="top" style={{ height: 120 }} />
              <Scrim />
              <View style={s.heroText}>
                <View style={s.heroMeta}>
                  <Text style={s.badge}>{mediaLabels[item.mediaType]}</Text>
                  {item.releaseYear ? <Text style={s.heroSub}>{item.releaseYear}</Text> : null}
                  {item.rating && item.rating > 0 ? (
                    <View style={s.rating}><Ionicons name="star" size={13} color={colors.star} /><Text style={s.heroSub}>{item.rating.toFixed(1)}</Text></View>
                  ) : null}
                </View>
                <Text numberOfLines={2} style={s.heroTitle}>{item.title}</Text>
                {item.overview ? <Text numberOfLines={2} style={s.heroOverview}>{item.overview}</Text> : null}
                <View style={s.heroActions}>
                  <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => [s.play, pressed && { opacity: 0.8 }]}>
                    <Ionicons name="play" size={16} color={colors.onWhite} />
                    <Text style={s.playText}>Details</Text>
                  </Pressable>
                  <CircleButton
                    icon={saved.has(item.id) ? 'checkmark' : 'add'}
                    label={saved.has(item.id) ? 'Remove from watchlist' : 'Add to watchlist'}
                    size={48}
                    onPress={() => onToggle(item)}
                  />
                </View>
              </View>
            </View>
          );
        }}
      />
      <View style={s.dots}>
        {items.map((item, i) => <View key={item.id} style={[s.dotBase, i === index && s.dotOn]} />)}
      </View>
    </View>
  );
}

function Shelf({ title, category, items, saved, onToggle }: {
  title: string; category: MediaType; items: MediaItem[]; saved: Set<string>; onToggle: (item: MediaItem) => void;
}) {
  const router = useRouter();
  if (items.length === 0) return null;
  return (
    <View style={s.section}>
      <SectionHeader title={title} onPress={() => router.navigate({ pathname: '/browse', params: { category } })} />
      <FlatList
        horizontal showsHorizontalScrollIndicator={false}
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.rail}
        renderItem={({ item }) => <PosterCard item={item} width={132} saved={saved.has(item.id)} onToggleSaved={onToggle} />}
      />
    </View>
  );
}

function remainingLabel(item: { progressSeconds: number; durationSeconds: number; season: number; episode: number; media: { mediaType: MediaType } }) {
  if (item.durationSeconds > 60 && item.progressSeconds > 0) {
    const left = Math.max(1, Math.round((item.durationSeconds - item.progressSeconds) / 60));
    if (left < 600) return `${left} min left`;
  }
  if (item.media.mediaType === 'tv') return `S${item.season} · E${item.episode}`;
  if (item.media.mediaType === 'anime') return `Ep ${item.episode}`;
  return 'Continue watching';
}

export default function HomeScreen() {
  const router = useRouter();
  const library = useLibrary();
  const online = useCatalogOnline();
  const restoring = useIsRestoring();
  const { ids, toggle } = useWatchlist();
  const [history, setHistory] = useState(() => library.snapshot().history.slice(0, 10));
  const [apiStatus, setApiStatus] = useState('');
  const movies = useQuery(trending('movie'));
  const series = useQuery(trending('tv'));
  const anime = useQuery(trending('anime'));

  useFocusEffect(useCallback(() => { setHistory(library.snapshot().history.slice(0, 10)); }, [library]));

  const movieItems = useMemo(() => movies.data?.items.slice(0, 10) ?? [], [movies.data]);
  const seriesItems = useMemo(() => series.data?.items.slice(0, 10) ?? [], [series.data]);
  const animeItems = useMemo(() => anime.data?.items.slice(0, 10) ?? [], [anime.data]);
  const hero = useMemo(
    () => [movieItems[0], movieItems[1], animeItems[0], seriesItems[0], movieItems[2]].filter(Boolean) as MediaItem[],
    [movieItems, seriesItems, animeItems],
  );
  const hasCatalog = hero.length > 0;

  async function checkConnection() {
    setApiStatus('Connecting…');
    try {
      await checkApiHealth();
      setApiStatus('PlayPool API is reachable.');
    } catch (error) {
      setApiStatus(error instanceof Error ? error.message : 'Could not reach the PlayPool API.');
    }
  }

  const pills = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.pills}>
      <Pill label="Movies" icon="film-outline" onPress={() => router.navigate({ pathname: '/browse', params: { category: 'movie' } })} />
      <Pill label="Series" icon="tv-outline" iconColor={colors.teal} onPress={() => router.navigate({ pathname: '/browse', params: { category: 'tv' } })} />
      <Pill label="Anime" icon="sparkles-outline" iconColor={colors.purple} onPress={() => router.navigate({ pathname: '/browse', params: { category: 'anime' } })} />
      <Pill label="HLS Studio" icon="radio-outline" iconColor={colors.green} onPress={() => router.navigate({ pathname: '/library', params: { section: 'Streams' } })} />
    </ScrollView>
  );

  return (
    <ScrollView style={ui.screen} contentContainerStyle={s.content}>
      {hasCatalog ? <Hero items={hero} saved={ids} onToggle={toggle} /> : null}
      <View style={s.pillsWrap}>{pills}</View>

      {history.length > 0 ? (
        <View style={s.section}>
          <SectionHeader title="Continue watching" onPress={() => router.navigate({ pathname: '/library', params: { section: 'History' } })} />
          <FlatList
            horizontal showsHorizontalScrollIndicator={false}
            data={history}
            keyExtractor={(item) => item.mediaId}
            contentContainerStyle={s.rail}
            renderItem={({ item }) => (
              <WideCard
                title={item.media.title}
                label={remainingLabel(item)}
                imageUrl={item.media.backdropUrl ?? item.media.posterUrl}
                progress={item.durationSeconds > 0 ? Math.min(100, Math.max(4, Math.round((item.progressSeconds / item.durationSeconds) * 100))) : 18}
                onPress={() => router.push({ pathname: '/watch', params: { mediaId: item.mediaId, season: item.season, episode: item.episode } })}
                onRemove={() => { library.removeHistory(item.mediaId); setHistory(library.snapshot().history.slice(0, 10)); }}
              />
            )}
          />
        </View>
      ) : null}

      <Shelf title="Top trending movies" category="movie" items={movieItems} saved={ids} onToggle={toggle} />
      <Shelf title="Trending TV series" category="tv" items={seriesItems} saved={ids} onToggle={toggle} />
      <Shelf title="Trending anime" category="anime" items={animeItems} saved={ids} onToggle={toggle} />

      {!hasCatalog ? (
        <View style={s.message}>
          {restoring ? <CatalogMessage loading message="Opening the saved catalog…" />
            : !online ? <CatalogMessage message="You’re offline and nothing has been saved yet. Go online to load titles." />
            : movies.isError ? <CatalogMessage message={movies.error.message} onRetry={() => { void movies.refetch(); void series.refetch(); void anime.refetch(); }} />
            : <CatalogMessage loading message="Loading titles…" />}
        </View>
      ) : null}

      <View style={s.footer}>
        <View style={s.pills}>
          <Pill label="Check API connection" icon="pulse-outline" onPress={checkConnection} />
          <Pill label="HLS playback check" icon="play-circle-outline" onPress={() => router.push('/playback-check')} />
        </View>
        {apiStatus ? <Text accessibilityLiveRegion="polite" style={s.status}>{apiStatus}</Text> : null}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: 28, gap: 28 },
  pillsWrap: { marginTop: -8 },
  pills: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  section: { gap: 14 },
  rail: { gap: 14, paddingHorizontal: 16 },
  message: { paddingHorizontal: 16 },
  heroText: { position: 'absolute', left: 20, right: 20, bottom: 36, alignItems: 'center', gap: 10 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: {
    color: colors.white, fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase',
    backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, overflow: 'hidden',
  },
  heroSub: { color: colors.sub, fontSize: 12.5, fontWeight: '500' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  heroTitle: { color: colors.white, fontSize: 34, fontWeight: '700', letterSpacing: -1, lineHeight: 38, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 14 },
  heroOverview: { color: colors.sub, fontSize: 13.5, lineHeight: 19, textAlign: 'center', maxWidth: 340 },
  heroActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  play: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 28, borderRadius: 24, backgroundColor: colors.white },
  playText: { color: colors.onWhite, fontSize: 15, fontWeight: '600' },
  dots: { position: 'absolute', bottom: 14, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dotBase: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotOn: { width: 20, backgroundColor: colors.white },
  footer: { paddingHorizontal: 0, gap: 10 },
  status: { color: colors.sub, fontSize: 13, paddingHorizontal: 16 },
});
