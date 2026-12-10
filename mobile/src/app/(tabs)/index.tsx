import { Ionicons } from '@expo/vector-icons';
import { useIsRestoring, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { MediaItem, MediaType } from '@shared/types';
import { CatalogMessage } from '@/components/catalog-ui';
import { PosterCard, WideCard } from '@/components/media-cards';
import { PressScale, Reveal, Skeleton } from '@/components/motion';
import { toast } from '@/components/toast';
import { CircleButton, Pill, Scrim, SectionHeader, useUi } from '@/components/ui';
import { useLibrary } from '@/db/connection';
import { catalogQuery, useCatalogOnline } from '@/lib/catalog-queries';
import { mediaLabels } from '@/lib/media';
import { useWatchlist } from '@/lib/use-watchlist';
import { themed, useTheme } from '@/theme';

const trending = (category: MediaType) => catalogQuery({ category, sort: 'trending', q: '', page: 1 });

const useStyles = themed((c) => ({
  content: { paddingBottom: 28, gap: 28 },
  pillsWrap: { marginTop: -8 },
  pills: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  pillsCenter: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, flexGrow: 1, justifyContent: 'center' },
  section: { gap: 14 },
  rail: { gap: 14, paddingHorizontal: 16 },
  message: { paddingHorizontal: 16 },
  heroFrame: { borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden', backgroundColor: '#000' },
  heroText: { position: 'absolute', left: 20, right: 20, bottom: 40, alignItems: 'center', gap: 10 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: {
    color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase',
    backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, overflow: 'hidden',
  },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12.5, fontWeight: '500' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  heroTitle: { color: '#fff', fontSize: 34, fontWeight: '700', letterSpacing: -1, lineHeight: 38, textAlign: 'center' },
  heroOverview: { color: 'rgba(255,255,255,0.8)', fontSize: 13.5, lineHeight: 19, textAlign: 'center', maxWidth: 340 },
  heroActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  play: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 28, borderRadius: 24, backgroundColor: c.primary },
  playText: { color: c.onPrimary, fontSize: 15, fontWeight: '600' },
  dots: { position: 'absolute', bottom: 14, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dotBase: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
  dotOn: { width: 20, backgroundColor: '#fff' },
  heroPlay: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 28, borderRadius: 24, backgroundColor: '#fff' },
  heroPlayText: { color: '#0b1626', fontSize: 15, fontWeight: '700' },
  heroCircle: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
}));

const HERO_INTERVAL_MS = 6000;

/** Looping carousel: [last, ...items, first] with silent jumps at the ends, plus gentle auto-advance. */
function Hero({ items, saved, onToggle }: { items: MediaItem[]; saved: Set<string>; onToggle: (item: MediaItem) => void }) {
  const { width } = useWindowDimensions();
  const { colors, motion } = useTheme();
  const s = useStyles();
  const router = useRouter();
  const list = useRef<FlatList<MediaItem>>(null);
  const n = items.length;
  const loop = n > 1;
  const data = useMemo(() => (loop ? [items[n - 1], ...items, items[0]] : items), [items, n, loop]);
  const raw = useRef(loop ? 1 : 0);
  const dragging = useRef(false);
  const [index, setIndex] = useState(0);
  const height = Math.min(Math.round(width * 1.22), 520);

  const settle = useCallback((offset: number) => {
    let i = Math.round(offset / width);
    if (loop) {
      if (i === 0) { i = n; list.current?.scrollToOffset({ offset: n * width, animated: false }); }
      else if (i === n + 1) { i = 1; list.current?.scrollToOffset({ offset: width, animated: false }); }
    }
    raw.current = i;
    setIndex(loop ? i - 1 : i);
  }, [loop, n, width]);

  useEffect(() => {
    if (!loop) return;
    const id = setInterval(() => {
      if (dragging.current) return;
      list.current?.scrollToOffset({ offset: (raw.current + 1) * width, animated: true });
    }, HERO_INTERVAL_MS);
    return () => clearInterval(id);
  }, [loop, width]);

  return (
    <View style={s.heroFrame}>
      <FlatList
        ref={list}
        horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        data={data}
        extraData={saved}
        keyExtractor={(item, i) => `${item.id}:${i}`}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        contentOffset={{ x: loop ? width : 0, y: 0 }}
        onScrollBeginDrag={() => { dragging.current = true; }}
        onScrollEndDrag={() => { dragging.current = false; }}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}
        windowSize={3}
        initialNumToRender={2}
        renderItem={({ item }) => {
          const image = item.posterUrl ?? item.backdropUrl;
          const open = () => router.push({ pathname: '/media/[type]/[id]', params: { type: item.mediaType, id: item.externalId } });
          return (
            <View style={{ width, height }}>
              {image ? <Image source={image} contentFit="cover" cachePolicy="memory-disk" transition={motion.enabled ? 320 : 0} style={StyleSheet.absoluteFill} /> : null}
              {/* Hero imagery is always darkened so the white text stays readable in every theme. */}
              <Scrim from="top" color="#000" steps={36} style={{ height: 120, opacity: 0.7 }} />
              <Scrim color="#000" steps={56} style={{ height: '72%' }} />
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
                  <PressScale accessibilityRole="button" onPress={open} style={s.heroPlay}>
                    <Ionicons name="play" size={16} color="#0b1626" />
                    <Text style={s.heroPlayText}>Details</Text>
                  </PressScale>
                  <PressScale
                    accessibilityRole="button"
                    accessibilityLabel={saved.has(item.id) ? 'Remove from Up next' : 'Add to Up next'}
                    onPress={() => onToggle(item)}
                    style={s.heroCircle}
                  >
                    <Ionicons name={saved.has(item.id) ? 'checkmark' : 'add'} size={23} color="#fff" />
                  </PressScale>
                </View>
              </View>
            </View>
          );
        }}
      />
      <View pointerEvents="none" style={s.dots}>
        {items.map((item, i) => <View key={item.id} style={[s.dotBase, i === index && s.dotOn]} />)}
      </View>
    </View>
  );
}

function RecentSkeleton() {
  const s = useStyles();
  return (
    <View style={s.section}>
      <Skeleton style={{ width: 170, height: 22, marginLeft: 16, borderRadius: 8 }} />
      <View style={s.rail}>
        {[0, 1].map((i) => <Skeleton key={i} style={{ width: 280, aspectRatio: 16 / 9, borderRadius: 20 }} />)}
      </View>
    </View>
  );
}

function ShelfSkeleton() {
  const s = useStyles();
  return (
    <View style={s.section}>
      <Skeleton style={{ width: 180, height: 22, marginLeft: 16, borderRadius: 8 }} />
      <View style={s.rail}>
        {[0, 1, 2].map((i) => <Skeleton key={i} style={{ width: 132, aspectRatio: 2 / 3 }} />)}
      </View>
    </View>
  );
}

function Shelf({ title, category, items, saved, onToggle }: {
  title: string; category: MediaType; items: MediaItem[]; saved: Set<string>; onToggle: (item: MediaItem) => void;
}) {
  const router = useRouter();
  const s = useStyles();
  if (items.length === 0) return null;
  return (
    <Reveal style={s.section}>
      <SectionHeader title={title} onPress={() => router.navigate({ pathname: '/browse', params: { category } })} />
      <FlatList
        horizontal showsHorizontalScrollIndicator={false}
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={s.rail}
        renderItem={({ item, index }) => <PosterCard item={item} index={index} width={132} saved={saved.has(item.id)} onToggleSaved={onToggle} />}
      />
    </Reveal>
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
  const { colors } = useTheme();
  const s = useStyles();
  const ui = useUi();
  const online = useCatalogOnline();
  const restoring = useIsRestoring();
  const { ids, toggle } = useWatchlist();
  const [history, setHistory] = useState(() => library.snapshot().history);
  const [warm, setWarm] = useState(false);
  useEffect(() => { const id = setTimeout(() => setWarm(true), 1500); return () => clearTimeout(id); }, []);
  const movies = useQuery(trending('movie'));
  const series = useQuery(trending('tv'));
  const anime = useQuery(trending('anime'));

  useFocusEffect(useCallback(() => { setHistory(library.snapshot().history); }, [library]));

  const movieItems = useMemo(() => movies.data?.items.slice(0, 10) ?? [], [movies.data]);
  const seriesItems = useMemo(() => series.data?.items.slice(0, 10) ?? [], [series.data]);
  const animeItems = useMemo(() => anime.data?.items.slice(0, 10) ?? [], [anime.data]);
  const hero = useMemo(
    () => [movieItems[0], movieItems[1], animeItems[0], seriesItems[0], movieItems[2]].filter(Boolean) as MediaItem[],
    [movieItems, seriesItems, animeItems],
  );
  const hasCatalog = hero.length > 0;
  const loading = !hasCatalog && !movies.isError && online;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={s.content}>
      {hasCatalog ? <Hero items={hero} saved={ids} onToggle={toggle} /> : null}
      <View style={s.pillsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.pillsCenter}>
          <Pill label="Movies" icon="film-outline" onPress={() => router.navigate({ pathname: '/browse', params: { category: 'movie' } })} />
          <Pill label="Series" icon="tv-outline" iconColor={colors.teal} onPress={() => router.navigate({ pathname: '/browse', params: { category: 'tv' } })} />
          <Pill label="Anime" icon="sparkles-outline" iconColor={colors.purple} onPress={() => router.navigate({ pathname: '/browse', params: { category: 'anime' } })} />
        </ScrollView>
      </View>

      {history.length > 0 && (restoring || loading || !warm) ? <RecentSkeleton /> : history.length > 0 ? (
        <Reveal style={s.section}>
          <SectionHeader title="Recently watched" onPress={() => router.navigate({ pathname: '/library', params: { section: 'Recent' } })} />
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
                onRemove={() => {
                  library.removeHistory(item.mediaId);
                  setHistory(library.snapshot().history);
                  toast.info('Removed from recently watched', item.media.title);
                }}
              />
            )}
          />
        </Reveal>
      ) : null}

      <Shelf title="Top trending movies" category="movie" items={movieItems} saved={ids} onToggle={toggle} />
      <Shelf title="Trending TV series" category="tv" items={seriesItems} saved={ids} onToggle={toggle} />
      <Shelf title="Trending anime" category="anime" items={animeItems} saved={ids} onToggle={toggle} />

      {loading || restoring ? <><ShelfSkeleton /><ShelfSkeleton /></> : null}
      {!hasCatalog && !loading && !restoring ? (
        <View style={s.message}>
          {!online ? <CatalogMessage message="You’re offline and nothing has been saved yet. Go online to load titles." />
            : <CatalogMessage message={movies.error?.message ?? 'Could not load titles.'} onRetry={() => { void movies.refetch(); void series.refetch(); void anime.refetch(); }} />}
        </View>
      ) : null}

    </ScrollView>
  );
}
