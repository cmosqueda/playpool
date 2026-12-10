import { Ionicons } from '@expo/vector-icons';
import { useIsRestoring, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EpisodeItem, MediaType } from '@shared/types';
import { CatalogMessage, CatalogTimestamp } from '@/components/catalog-ui';
import { EpisodeBrowser } from '@/components/episode-browser';
import { useLibraryStyles } from '@/components/library-ui';
import { PressScale, Reveal, Skeleton } from '@/components/motion';
import { PlaylistSheet } from '@/components/playlist-sheet';
import { toast } from '@/components/toast';
import { CircleButton, Pill, Scrim } from '@/components/ui';
import { useLibrary } from '@/db/connection';
import { findCachedCatalogTitle, mediaQuery, useCatalogOnline } from '@/lib/catalog-queries';
import { episodeKey, type EpisodeProgress } from '@/lib/episodes';
import { mediaLabels } from '@/lib/media';
import { radius, themed, useTheme } from '@/theme';

const CONTENT_WIDTH = 720;
type Tab = 'episodes' | 'cast' | 'details';

const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  column: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20 },
  header: { gap: 12, marginTop: -44 },
  title: { color: c.onImage, fontSize: 32, fontWeight: '700', letterSpacing: -0.9, lineHeight: 36 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  meta: { color: c.tertiary, fontSize: 13 },
  genres: { color: c.sub, fontSize: 13.5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  play: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 26, borderRadius: 24, backgroundColor: c.primary },
  playText: { color: c.onPrimary, fontSize: 15, fontWeight: '600' },
  overview: { color: c.sub, fontSize: 14.5, lineHeight: 21 },
  tabs: { flexDirection: 'row', backgroundColor: c.frostedStrong, borderRadius: 14, padding: 3, gap: 3, marginTop: 8 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 11 },
  tabOn: { backgroundColor: c.primary },
  tabText: { color: c.text, fontSize: 14, fontWeight: '600' },
  tabTextOn: { color: c.onPrimary },
  seasons: { gap: 8, paddingRight: 8 },
  body: { gap: 14, marginTop: 14 },
  castGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  castCard: {
    width: '30.5%', minWidth: 96, alignItems: 'center', gap: 8, padding: 12, borderRadius: radius.card,
    backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairline,
  },
  avatar: { width: 64, height: 64, borderRadius: 32, overflow: 'hidden', backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.hairlineStrong },
  castName: { color: c.text, fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  castRole: { color: c.accent, fontSize: 11, textAlign: 'center' },
  castSub: { color: c.tertiary, fontSize: 10.5, textAlign: 'center' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, columnGap: 20 },
  fact: { minWidth: '45%', flexGrow: 1, flexBasis: '45%' },
  factLabel: { color: c.tertiary, fontSize: 11.5, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  factValue: { color: c.text, fontSize: 15, marginTop: 3, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  chip: { backgroundColor: c.frosted, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: c.hairline },
  chipText: { color: c.sub, fontSize: 12.5, fontWeight: '500' },
}));

function isMediaType(value: string | undefined): value is MediaType {
  return value === 'movie' || value === 'tv' || value === 'anime';
}

export default function TitleRoute() {
  const { type, id } = useLocalSearchParams<{ type: string; id: string }>();
  const library = useLibraryStyles();
  if (!isMediaType(type) || !id || !/^[a-zA-Z0-9_-]{1,32}$/.test(id)) {
    return (
      <SafeAreaView style={library.screen}>
        <View style={library.content}><CatalogMessage message="This title link is invalid." /></View>
      </SafeAreaView>
    );
  }
  return <TitleScreen key={`${type}:${id}`} type={type} id={id} />;
}

function Fact({ label, value }: { label: string; value: string }) {
  const s = useStyles();
  return (
    <View style={s.fact}>
      <Text style={s.factLabel}>{label}</Text>
      <Text style={s.factValue}>{value}</Text>
    </View>
  );
}

function DetailSkeleton({ height }: { height: number }) {
  const s = useStyles();
  return (
    <View>
      <Skeleton style={{ width: '100%', height, borderRadius: 0 }} />
      <View style={[s.column, { gap: 12, marginTop: 20 }]}>
        <Skeleton style={{ width: '70%', height: 30, borderRadius: 8 }} />
        <Skeleton style={{ width: '45%', height: 16, borderRadius: 8 }} />
        <Skeleton style={{ width: '100%', height: 48, borderRadius: 24 }} />
        <Skeleton style={{ width: '100%', height: 70, borderRadius: 12 }} />
      </View>
    </View>
  );
}

function TitleScreen({ type, id }: { type: MediaType; id: string }) {
  const client = useQueryClient();
  const library = useLibrary();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, motion } = useTheme();
  const s = useStyles();
  const { width } = useWindowDimensions();
  const [season, setSeason] = useState(1);
  const [tab, setTab] = useState<Tab | null>(null);
  const [saved, setSaved] = useState(false);
  const [savedEpisodes, setSavedEpisodes] = useState<Set<string>>(() => new Set());
  const [positions, setPositions] = useState<Map<string, EpisodeProgress>>(() => new Map());
  const [lastWatched, setLastWatched] = useState<{ season: number; episode: number } | null>(null);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const online = useCatalogOnline();
  const restoring = useIsRestoring();
  const query = useQuery(mediaQuery(type, id, season));
  const cachedFirstSeason = client.getQueryState(mediaQuery(type, id, 1).queryKey);
  const preview = query.data || cachedFirstSeason?.data ? undefined : findCachedCatalogTitle(client, type, id);
  const detail = query.data ?? cachedFirstSeason?.data;
  const media = detail ?? preview?.media;
  const mediaId = media?.id ?? `${type}:${id}`;
  const updatedAt = query.dataUpdatedAt || cachedFirstSeason?.dataUpdatedAt || preview?.updatedAt || 0;

  const refreshSaved = useCallback(() => {
    const snapshot = library.snapshot();
    setSaved(library.hasWatchlistTitle(mediaId));
    setSavedEpisodes(new Set(snapshot.episodes.filter((e) => e.mediaId === mediaId).map((e) => episodeKey(e.season, e.episode))));
    setPositions(new Map(snapshot.positions.filter((p) => p.mediaId === mediaId).map((p) => [episodeKey(p.season, p.episode), p])));
    const last = snapshot.history.find((h) => h.mediaId === mediaId);
    setLastWatched(last ? { season: last.season, episode: last.episode } : null);
  }, [library, mediaId]);
  useFocusEffect(refreshSaved);

  const fail = (error: unknown, fallback: string) => toast.error(fallback, error instanceof Error ? error.message : undefined);

  function toggleUpNext() {
    if (!media) return;
    try {
      if (saved) library.removeWatchlistTitle(media.id);
      else library.saveTitle(media);
      setSaved(!saved);
      if (saved) toast.info('Removed from Up next', media.title);
      else toast.success('Added to Up next', media.title);
    } catch (error) {
      fail(error, 'Could not update Up next');
    }
  }

  function toggleEpisodeBookmark(item: EpisodeItem) {
    if (!media) return;
    const key = episodeKey(item.seasonNumber, item.episodeNumber);
    const episodeRef = { mediaId: media.id, season: item.seasonNumber, episode: item.episodeNumber };
    try {
      if (savedEpisodes.has(key)) {
        library.removeEpisode(episodeRef);
        toast.info('Bookmark removed', `${media.title} · S${item.seasonNumber} E${item.episodeNumber}`);
      } else {
        library.ensureTitle(media);
        library.saveEpisode(episodeRef, item.title, item.stillUrl ?? null);
        toast.success('Episode bookmarked', `${media.title} · S${item.seasonNumber} E${item.episodeNumber}`);
      }
      refreshSaved();
    } catch (error) {
      fail(error, 'Could not update bookmark');
    }
  }

  function openPlaylists() {
    if (!media) return;
    try {
      library.ensureTitle(media);
      setPlaylistOpen(true);
    } catch (error) {
      fail(error, 'Could not open playlists');
    }
  }

  function play(seasonNumber: number, episodeNumber: number) {
    if (!media) return;
    try {
      library.ensureTitle(media);
      router.push({
        pathname: '/watch',
        params: { mediaId: media.id, season: type === 'movie' ? 1 : seasonNumber, episode: type === 'movie' ? 1 : episodeNumber },
      });
    } catch (error) {
      fail(error, 'Could not start playback');
    }
  }

  const retry = () => { void query.refetch(); };
  const heroHeight = Math.min(Math.max(Math.round(width * 0.62), 220), 380);
  const backdrop = media?.backdropUrl ?? media?.posterUrl ?? null;
  const isAnimeMovie = media?.mediaType === 'anime' && media.format === 'MOVIE' && (detail?.episodes.length ?? 0) <= 1;
  const hasEpisodes = type === 'tv' || (type === 'anime' && !isAnimeMovie);
  const hasCast = Boolean(detail?.cast && detail.cast.length > 0);
  const tabs = useMemo(() => [
    ...(hasEpisodes ? [{ key: 'episodes' as const, label: 'Episodes' }] : []),
    ...(hasCast ? [{ key: 'cast' as const, label: type === 'anime' ? 'Characters' : 'Cast' }] : []),
    { key: 'details' as const, label: 'Details' },
  ], [hasEpisodes, hasCast, type]);
  const activeTab: Tab = tab && tabs.some((t) => t.key === tab) ? tab : tabs[0].key;
  const meta = media ? [mediaLabels[media.mediaType], media.releaseYear, detail && type === 'tv' && detail.seasons.length > 0 ? `${detail.seasons.length} season${detail.seasons.length > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ') : '';
  const firstEpisode = detail?.episodes[0];
  const resumeTarget = lastWatched ?? (firstEpisode ? { season: firstEpisode.seasonNumber, episode: firstEpisode.episodeNumber } : { season: 1, episode: 1 });

  const unavailable = restoring
    ? <CatalogMessage loading message="Opening saved details…" />
    : !online
      ? <CatalogMessage message="These details haven’t been saved. Go online to load them." />
      : query.isError
        ? <CatalogMessage message={query.error.message} onRetry={retry} />
        : null;

  return (
    <View style={s.screen}>
      <Stack.Screen options={{
        title: '',
        headerTransparent: true,
        headerLeft: () => <CircleButton icon="chevron-back" label="Go back" onPress={() => router.back()} />,
      }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) + 36 }}
        refreshControl={<RefreshControl
          refreshing={online && query.isRefetching}
          onRefresh={() => { if (online) retry(); }}
          tintColor={colors.accent}
          colors={[colors.deep]}
          progressViewOffset={90}
        />}
      >
        {!media ? (
          <>
            <DetailSkeleton height={heroHeight} />
            <View style={s.column}>{unavailable}</View>
          </>
        ) : (
          <>
            <View style={{ width, height: heroHeight, backgroundColor: colors.surface }}>
              {backdrop ? <Image source={backdrop} contentFit="cover" cachePolicy="memory-disk" transition={motion.enabled ? 300 : 0} style={StyleSheet.absoluteFill} /> : null}
              <Scrim from="top" style={{ height: 110 }} />
              <Scrim />
            </View>
            <Reveal style={[s.column, s.header]}>
              <Text accessibilityRole="header" style={s.title}>{media.title}</Text>
              <View style={s.metaRow}>
                <Text style={s.meta}>{meta}</Text>
                {media.rating && media.rating > 0 ? (
                  <View style={s.metaRow}>
                    <Ionicons name="star" size={13} color={colors.star} />
                    <Text style={s.meta}>{media.rating.toFixed(1)}</Text>
                  </View>
                ) : null}
              </View>
              {media.genres.length > 0 ? <Text style={s.genres}>{media.genres.join(' · ')}</Text> : null}
              <View style={s.actions}>
                {type === 'movie' || isAnimeMovie || detail ? (
                  <PressScale accessibilityRole="button" onPress={() => play(resumeTarget.season, resumeTarget.episode)} style={s.play}>
                    <Ionicons name="play" size={16} color={colors.onPrimary} />
                    <Text style={s.playText}>
                      {type === 'movie' || isAnimeMovie ? 'Play' : lastWatched ? `Continue S${lastWatched.season} E${lastWatched.episode}` : `Play E${resumeTarget.episode}`}
                    </Text>
                  </PressScale>
                ) : null}
                <CircleButton
                  icon={saved ? 'checkmark' : 'add'}
                  label={saved ? 'Remove from Up next' : 'Add to Up next'}
                  size={48}
                  active={saved}
                  onPress={toggleUpNext}
                />
                <CircleButton icon="albums-outline" label="Add to playlist" size={48} onPress={openPlaylists} />
              </View>
              <CatalogTimestamp updatedAt={updatedAt} online={online} refreshFailed={query.isError} />
              {media.overview ? <Text style={s.overview}>{media.overview}</Text> : null}
              <View accessibilityRole="tablist" style={s.tabs}>
                {tabs.map((item) => (
                  <PressScale
                    key={item.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: activeTab === item.key }}
                    onPress={() => setTab(item.key)}
                    style={[s.tab, activeTab === item.key && s.tabOn]}
                    scale={0.97}
                  >
                    <Text style={[s.tabText, activeTab === item.key && s.tabTextOn]}>{item.label}</Text>
                  </PressScale>
                ))}
              </View>
            </Reveal>

            <View style={[s.column, s.body]}>
              {activeTab === 'episodes' ? (
                <>
                  {detail && detail.seasons.length > 1 ? (
                    <ScrollView horizontal contentContainerStyle={s.seasons} showsHorizontalScrollIndicator={false}>
                      {detail.seasons.map((item) => (
                        <Pill
                          key={item.seasonNumber}
                          label={item.name || `Season ${item.seasonNumber}`}
                          selected={season === item.seasonNumber}
                          onPress={() => setSeason(item.seasonNumber)}
                        />
                      ))}
                    </ScrollView>
                  ) : null}
                  {query.data ? (
                    <EpisodeBrowser
                      episodes={query.data.episodes}
                      saved={savedEpisodes}
                      progress={positions}
                      resetKey={String(season)}
                      onPlay={(item) => play(item.seasonNumber, item.episodeNumber)}
                      onToggleBookmark={toggleEpisodeBookmark}
                    />
                  ) : unavailable ?? <CatalogMessage loading message="Loading episodes…" />}
                </>
              ) : null}

              {activeTab === 'cast' && detail?.cast ? (
                <View style={s.castGrid}>
                  {detail.cast.map((member, index) => (
                    <Reveal key={member.id} index={index % 9} style={s.castCard}>
                      <View style={s.avatar}>
                        {member.profileUrl ? <Image source={member.profileUrl} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : (
                          <Ionicons name="person" size={26} color={colors.accent} style={{ opacity: 0.4 }} />
                        )}
                      </View>
                      <View style={{ gap: 2 }}>
                        <Text numberOfLines={2} style={s.castName}>{member.name}</Text>
                        {member.role ? <Text numberOfLines={1} style={s.castRole}>{member.role}</Text> : null}
                        {member.sublabel ? <Text numberOfLines={1} style={s.castSub}>{member.sublabel}</Text> : null}
                      </View>
                    </Reveal>
                  ))}
                </View>
              ) : null}

              {activeTab === 'details' ? (
                <>
                  {media.genres.length > 0 ? (
                    <View>
                      <Text style={s.factLabel}>Genres</Text>
                      <View style={s.chips}>
                        {media.genres.map((genre) => <View key={genre} style={s.chip}><Text style={s.chipText}>{genre}</Text></View>)}
                      </View>
                    </View>
                  ) : null}
                  <View style={s.facts}>
                    <Fact label="Type" value={mediaLabels[media.mediaType]} />
                    {detail?.director ? <Fact label="Director" value={detail.director} /> : null}
                    {detail?.studios && detail.studios.length > 0 ? <Fact label="Studio" value={detail.studios.slice(0, 3).join(', ')} /> : null}
                    {media.releaseYear ? <Fact label="Released" value={String(media.releaseYear)} /> : null}
                    {media.status ? <Fact label="Status" value={media.status} /> : null}
                    {media.rating && media.rating > 0 ? <Fact label="Rating" value={`${media.rating.toFixed(1)} / 10`} /> : null}
                    {type === 'tv' && detail && detail.seasons.length > 0 ? <Fact label="Seasons" value={String(detail.seasons.length)} /> : null}
                    {type === 'anime' && detail && detail.episodes.length > 0 ? <Fact label="Episodes" value={String(detail.episodes.length)} /> : null}
                    {media.originalTitle && media.originalTitle !== media.title ? <Fact label="Original title" value={media.originalTitle} /> : null}
                  </View>
                  {!detail ? unavailable : null}
                </>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>
      {media ? <PlaylistSheet open={playlistOpen} onClose={() => setPlaylistOpen(false)} library={library} mediaId={media.id} mediaTitle={media.title} /> : null}
    </View>
  );
}
