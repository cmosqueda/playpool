import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { EpisodeItem } from '@shared/types';
import { EmbedPlayer } from '@/components/embed-player';
import { EpisodeBrowser } from '@/components/episode-browser';
import { Action, useLibraryStyles } from '@/components/library-ui';
import { Pill } from '@/components/ui';
import { toast } from '@/components/toast';
import { CircleButton } from '@/components/ui';
import { useLibrary } from '@/db/connection';
import { mediaQuery } from '@/lib/catalog-queries';
import { adjacentEpisode, episodeKey, type EpisodeProgress } from '@/lib/episodes';
import { useProgressStore, type PlaybackTarget } from '@/lib/use-progress';
import { themed, useTheme } from '@/theme';

const positiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : fallback;
};

const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.hairline },
  heading: { color: c.text, fontSize: 16, fontWeight: '700', letterSpacing: -0.3 },
  sub: { color: c.tertiary, fontSize: 12.5, marginTop: 1 },
  player: { paddingHorizontal: 16, paddingTop: 12, gap: 10, width: '100%', maxWidth: 960, alignSelf: 'center' },
  fullscreen: { ...(StyleSheet.absoluteFill as object), zIndex: 50, backgroundColor: '#000' },
  body: { padding: 16, gap: 14, width: '100%', maxWidth: 960, alignSelf: 'center' },
  section: { color: c.text, fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  seasons: { flexDirection: 'row', gap: 8, paddingRight: 8 },
}));

export default function WatchRoute() {
  const params = useLocalSearchParams<{ mediaId?: string; season?: string; episode?: string }>();
  const router = useRouter();
  const library = useLibrary();
  const styles = useLibraryStyles();
  const s = useStyles();
  const { colors } = useTheme();
  const media = useMemo(() => (params.mediaId ? library.getTitle(params.mediaId) : undefined), [library, params.mediaId]);
  const isMovie = media?.mediaType === 'movie';
  const season = isMovie ? 1 : positiveInt(params.season, 1);
  const episode = isMovie ? 1 : positiveInt(params.episode, 1);
  const target = useMemo<PlaybackTarget>(() => (media ? { mediaId: media.id, season, episode } : null), [media, season, episode]);
  const store = useProgressStore(library, target);
  const [preferences, setPreferences] = useState(() => library.getPreferences());
  const [rev, setRev] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    if (!fullscreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setFullscreen(false); return true; });
    return () => sub.remove();
  }, [fullscreen]);

  const detail = useQuery({ ...mediaQuery(media?.mediaType ?? 'movie', media?.externalId ?? '', season), enabled: !!media && !isMovie });
  const full = detail.data;

  const bookmarks = useMemo(() => {
    void rev;
    if (!media) return { saved: new Set<string>(), progress: new Map<string, EpisodeProgress>() };
    const snap = library.snapshot();
    return {
      saved: new Set(snap.episodes.filter((e) => e.mediaId === media.id).map((e) => episodeKey(e.season, e.episode))),
      progress: new Map(snap.positions.filter((p) => p.mediaId === media.id).map((p) => [episodeKey(p.season, p.episode), p] as const)),
    };
  }, [library, media, rev, episode]);

  const go = useCallback((nextSeason: number, nextEpisode: number) => {
    router.setParams({ season: String(nextSeason), episode: String(nextEpisode) });
  }, [router]);

  const stepTo = useCallback((direction: 'previous' | 'next') => {
    if (!full) return undefined;
    const step = adjacentEpisode(full, season, episode, direction);
    if (!step) return undefined;
    // Crossing into another season: start at its first (or last) known episode.
    if (step.episode !== null) return () => go(step.season, step.episode as number);
    return () => {
      const list = full.episodes.filter((e) => e.seasonNumber === step.season).map((e) => e.episodeNumber);
      go(step.season, list.length ? (direction === 'next' ? Math.min(...list) : Math.max(...list)) : 1);
    };
  }, [full, season, episode, go]);
  const onPrev = isMovie ? undefined : stepTo('previous');
  const onNext = isMovie ? undefined : stepTo('next');

  function toggleBookmark(item: EpisodeItem) {
    if (!media) return;
    const ref = { mediaId: media.id, season: item.seasonNumber, episode: item.episodeNumber };
    try {
      if (bookmarks.saved.has(episodeKey(item.seasonNumber, item.episodeNumber))) {
        library.removeEpisode(ref);
        toast.info('Bookmark removed', `S${item.seasonNumber} E${item.episodeNumber}`);
      } else {
        library.saveEpisode(ref, item.title, item.stillUrl ?? null);
        toast.success('Episode bookmarked', `S${item.seasonNumber} E${item.episodeNumber}`);
      }
      setRev((n) => n + 1);
    } catch (error) {
      toast.error('Could not update bookmark', error instanceof Error ? error.message : undefined);
    }
  }

  const label = media ? media.title : 'Watch';
  const sublabel = media && !isMovie ? `Season ${season} · Episode ${episode}` : 'Movie';

  if (params.mediaId && !media) {
    return (
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.heading}>Title not found</Text>
          <Text style={styles.body}>This title is no longer in your library.</Text>
          <View style={styles.actions}><Action label="Go back" onPress={() => router.back()} /></View>
        </View>
      </SafeAreaView>
    );
  }

  const episodeKeyNow = episodeKey(season, episode);

  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right', 'bottom']}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar hidden={fullscreen} />
      <View style={[s.top, fullscreen && { display: 'none' }]}>
        <CircleButton icon="chevron-back" label="Go back" onPress={() => router.back()} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} accessibilityRole="header" style={s.heading}>{label}</Text>
          <Text numberOfLines={1} style={s.sub}>{sublabel}</Text>
        </View>
        {media && !isMovie ? (
          <CircleButton
            icon={bookmarks.saved.has(episodeKeyNow) ? 'bookmark' : 'bookmark-outline'}
            label={bookmarks.saved.has(episodeKeyNow) ? 'Remove episode bookmark' : 'Bookmark this episode'}
            active={bookmarks.saved.has(episodeKeyNow)}
            onPress={() => {
              const item = full?.episodes.find((e) => e.seasonNumber === season && e.episodeNumber === episode)
                ?? { seasonNumber: season, episodeNumber: episode, title: `Episode ${episode}` } as EpisodeItem;
              toggleBookmark(item);
            }}
          />
        ) : null}
      </View>

      {/* The player lives outside the scroll view so touches on it are never mistaken for page scrolls. */}
      <View style={fullscreen ? s.fullscreen : s.player}>
        {media ? (
          <EmbedPlayer
            key={`${media.id}:${season}:${episode}`}
            type={media.mediaType}
            externalId={media.externalId}
            season={season}
            episode={episode}
            audio={preferences.preferredAudio}
            store={store}
            autoNext={preferences.autoNextEpisode}
            onAudioChange={(audio) => { library.savePreferences({ preferredAudio: audio }); setPreferences(library.getPreferences()); }}
            onPrev={onPrev}
            onNext={onNext}
            fullscreen={fullscreen}
            onFullscreen={setFullscreen}
          />
        ) : null}
      </View>

      <ScrollView style={fullscreen ? { display: 'none' } : undefined} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {media && !isMovie ? (
          <View style={{ gap: 12 }}>
            <Text style={s.section}>Episodes</Text>
            {full && full.seasons.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.seasons}>
                {full.seasons.map((item) => (
                  <Pill key={item.seasonNumber} label={item.name || `Season ${item.seasonNumber}`} selected={season === item.seasonNumber}
                    onPress={() => { const first = full.episodes.find((e) => e.seasonNumber === item.seasonNumber); go(item.seasonNumber, first?.episodeNumber ?? 1); }} />
                ))}
              </ScrollView>
            ) : null}
            {full ? (
              <EpisodeBrowser
                episodes={full.episodes}
                saved={bookmarks.saved}
                progress={bookmarks.progress}
                currentKey={episodeKeyNow}
                resetKey={String(season)}
                onPlay={(item) => go(item.seasonNumber, item.episodeNumber)}
                onToggleBookmark={toggleBookmark}
              />
            ) : (
              <Text style={styles.body}>{detail.isError ? 'Episodes could not be loaded.' : 'Loading episodes…'}</Text>
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
