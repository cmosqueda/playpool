import { useIsRestoring, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MediaType } from '@shared/types';
import { CatalogMessage, CatalogTimestamp } from '@/components/catalog-ui';
import { CircleButton, Pill, Scrim } from '@/components/ui';
import { colors, radius } from '@/theme';
import { styles } from '@/components/library-ui';
import { useLibrary } from '@/db/connection';
import { findCachedCatalogTitle, mediaQuery, useCatalogOnline } from '@/lib/catalog-queries';
import { mediaLabels } from '@/lib/media';

function isMediaType(value: string | undefined): value is MediaType {
  return value === 'movie' || value === 'tv' || value === 'anime';
}

export default function TitleRoute() {
  const { type, id } = useLocalSearchParams<{ type: string; id: string }>();
  if (!isMediaType(type) || !id || !/^[a-zA-Z0-9_-]{1,32}$/.test(id)) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.content}><CatalogMessage message="This title link is invalid." /></View>
      </SafeAreaView>
    );
  }
  return <TitleScreen key={`${type}:${id}`} type={type} id={id} />;
}

function TitleScreen({ type, id }: { type: MediaType; id: string }) {
  const client = useQueryClient();
  const library = useLibrary();
  const router = useRouter();
  const [season, setSeason] = useState(1);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const online = useCatalogOnline();
  const restoring = useIsRestoring();
  const query = useQuery(mediaQuery(type, id, season));
  const cachedFirstSeason = client.getQueryState(mediaQuery(type, id, 1).queryKey);
  const preview = query.data || cachedFirstSeason?.data ? undefined : findCachedCatalogTitle(client, type, id);
  const detail = query.data ?? cachedFirstSeason?.data;
  const media = detail ?? preview?.media;
  const mediaId = media?.id ?? `${type}:${id}`;
  const updatedAt = query.dataUpdatedAt || cachedFirstSeason?.dataUpdatedAt || preview?.updatedAt || 0;

  useFocusEffect(useCallback(() => {
    setSaved(library.hasWatchlistTitle(mediaId));
  }, [library, mediaId]));

  function toggleWatchlist() {
    if (!media) return;
    setSaveError('');
    try {
      if (saved) {
        library.removeWatchlistTitle(media.id);
      } else {
        library.saveTitle(media);
      }
      setSaved(!saved);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not update the watchlist.');
    }
  }

  // Playback progress is stored against a library title, so watching saves the title to the watchlist.
  function play(episodeNumber: number) {
    if (!media) return;
    setSaveError('');
    try {
      library.saveTitle(media);
      setSaved(true);
      router.push({
        pathname: '/watch',
        params: { mediaId: media.id, season: type === 'movie' ? 1 : season, episode: type === 'movie' ? 1 : episodeNumber },
      });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not start playback.');
    }
  }

  const retry = () => { void query.refetch(); };
  const unavailable = restoring
    ? <CatalogMessage loading message="Opening saved details…" />
    : !online
      ? <CatalogMessage message="These details haven’t been saved. Go online to load them." />
      : query.isError
        ? <CatalogMessage message={query.error.message} onRetry={retry} />
        : <CatalogMessage loading message="Loading title details…" />;

  const { width } = useWindowDimensions();
  const heroHeight = Math.round(width * 0.62);
  const backdrop = media?.backdropUrl ?? media?.posterUrl ?? null;
  const meta = media ? [mediaLabels[media.mediaType], media.releaseYear].filter(Boolean).join(' · ') : '';

  const header = media ? (
    <View>
      <View style={{ width, height: heroHeight, backgroundColor: colors.surface }}>
        {backdrop ? <Image source={backdrop} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : null}
        <Scrim from="top" style={{ height: 110 }} />
        <Scrim />
      </View>
      <View style={visuals.header}>
        <Text accessibilityRole="header" style={visuals.title}>{media.title}</Text>
        <View style={visuals.metaRow}>
          <Text style={visuals.meta}>{meta}</Text>
          {media.rating && media.rating > 0 ? (
            <View style={visuals.metaRow}>
              <Ionicons name="star" size={13} color={colors.star} />
              <Text style={visuals.meta}>{media.rating.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
        {media.genres.length > 0 ? <Text style={visuals.genres}>{media.genres.join(' · ')}</Text> : null}
        <View style={visuals.actions}>
          {type === 'movie' ? (
            <Pressable accessibilityRole="button" onPress={() => play(1)} style={({ pressed }) => [visuals.play, pressed && { opacity: 0.8 }]}>
              <Ionicons name="play" size={16} color={colors.onWhite} />
              <Text style={visuals.playText}>Play</Text>
            </Pressable>
          ) : null}
          <CircleButton
            icon={saved ? 'checkmark' : 'add'}
            label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
            size={48}
            active={saved}
            onPress={toggleWatchlist}
          />
        </View>
        <CatalogTimestamp updatedAt={updatedAt} online={online} refreshFailed={query.isError} />
        {saveError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{saveError}</Text> : null}
        {media.overview ? <Text style={visuals.overview}>{media.overview}</Text> : null}
        {detail && detail.seasons.length > 1 ? (
          <ScrollView horizontal contentContainerStyle={visuals.seasons} showsHorizontalScrollIndicator={false}>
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
        {query.data?.episodes.length ? <Text accessibilityRole="header" style={visuals.section}>Episodes</Text> : null}
      </View>
    </View>
  ) : undefined;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{
        title: '',
        headerTransparent: true,
        headerLeft: () => <CircleButton icon="chevron-back" label="Go back" onPress={() => router.back()} />,
      }} />
      <FlatList
        key={season}
        data={query.data?.episodes ?? []}
        keyExtractor={(item) => `${item.seasonNumber}:${item.episodeNumber}`}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={`Play episode ${item.episodeNumber}, ${item.title}`} onPress={() => play(item.episodeNumber)} style={({ pressed }) => [visuals.episode, pressed && { opacity: 0.75 }]}>
            <View style={visuals.still}>
              {item.stillUrl ? <Image source={item.stillUrl} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : (
                <Text style={visuals.stillNumber}>{item.episodeNumber}</Text>
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={2} style={styles.label}>{item.episodeNumber}. {item.title}</Text>
              <Text style={visuals.meta}>
                {[item.durationMinutes ? `${item.durationMinutes} min` : null, item.airDate].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <View style={visuals.episodePlay}><Ionicons name="play" size={14} color={colors.onWhite} style={{ marginLeft: 1 }} /></View>
          </Pressable>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View style={visuals.pad}>
            {!query.data ? unavailable : type === 'movie' ? null : (
              <CatalogMessage message="No episode details are available for this season." />
            )}
          </View>
        }
        ItemSeparatorComponent={EpisodeGap}
        refreshControl={<RefreshControl
          refreshing={online && query.isRefetching}
          onRefresh={() => { if (online) retry(); }}
          tintColor={colors.accent}
          colors={[colors.deep]}
          progressViewOffset={90}
        />}
        contentContainerStyle={{ paddingBottom: 32 }}
      />
    </View>
  );
}

function EpisodeGap() {
  return <View style={visuals.gap} />;
}

const visuals = StyleSheet.create({
  header: { gap: 12, paddingHorizontal: 20, marginTop: -44, marginBottom: 16 },
  title: { color: colors.white, fontSize: 32, fontWeight: '700', letterSpacing: -0.9, lineHeight: 36 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { color: colors.tertiary, fontSize: 13 },
  genres: { color: colors.sub, fontSize: 13.5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  play: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 30, borderRadius: 24, backgroundColor: colors.white },
  playText: { color: colors.onWhite, fontSize: 15, fontWeight: '600' },
  overview: { color: colors.sub, fontSize: 14.5, lineHeight: 21 },
  seasons: { gap: 8 },
  section: { color: colors.text, fontSize: 19, fontWeight: '600', letterSpacing: -0.4, marginTop: 6 },
  pad: { paddingHorizontal: 20 },
  episode: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, padding: 10, borderRadius: radius.card,
    backgroundColor: colors.frosted, borderWidth: 1, borderColor: colors.hairline,
  },
  still: { width: 96, aspectRatio: 16 / 9, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  stillNumber: { color: colors.tertiary, fontSize: 18, fontWeight: '600' },
  episodePlay: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  gap: { height: 8 },
});
