import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WipeDataAction } from '@/components/storage-panel';
import { LibraryEditor, type Editor } from '@/components/library-editor';
import { Action, useLibraryStyles } from '@/components/library-ui';
import { PressScale, Reveal } from '@/components/motion';
import { toast } from '@/components/toast';
import { CircleButton, Pill } from '@/components/ui';
import { useLibrary } from '@/db/connection';
import type { LibrarySnapshot, LibraryTitle } from '@/db/library';
import { mediaLabels } from '@/lib/media';
import { radius, themed, useTheme } from '@/theme';

const sections = ['Watchlist', 'Playlists', 'Episodes', 'Recent'] as const;
type Section = typeof sections[number];
const sectionLabels: Record<Section, string> = { Watchlist: 'Up next', Playlists: 'Playlists', Episodes: 'Bookmarks', Recent: 'Recently watched' };
const sectionIcons: Record<Section, 'add-circle-outline' | 'albums-outline' | 'bookmark-outline' | 'time-outline'> = {
  Watchlist: 'add-circle-outline', Playlists: 'albums-outline', Episodes: 'bookmark-outline', Recent: 'time-outline',
};

const useStyles = themed((c) => ({
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: radius.card, backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairline },
  thumb: { width: 56, height: 84, borderRadius: 10, overflow: 'hidden', backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  title: { color: c.text, fontSize: 15.5, fontWeight: '600', letterSpacing: -0.2 },
  meta: { color: c.tertiary, fontSize: 12.5, marginTop: 1 },
  track: { height: 3, borderRadius: 2, backgroundColor: c.hairlineStrong, marginTop: 8, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: c.accent },
  play: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: c.primary },
  playText: { color: c.onPrimary, fontSize: 13.5, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  headText: { color: c.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 48, paddingHorizontal: 24 },
  emptyText: { color: c.sub, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  sub: { color: c.accent, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, marginTop: 8 },
}));

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const styles = useLibraryStyles();
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <View style={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>Could not open the library</Text>
        <Text style={styles.error}>{error.message}</Text>
        <View style={styles.actions}><Action label="Try again" onPress={retry} /></View>
      </View>
    </SafeAreaView>
  );
}

type Snapshot = LibrarySnapshot;
type PlayTarget = { mediaId: string; season: number; episode: number };

const MediaRow = memo(function MediaRow({ title, image, detail, progress, playLabel, onPlay, onOpen, onRemove, removeLabel, index }: {
  title: string; image?: string | null; detail?: string; progress?: number; playLabel: string;
  onPlay: () => void; onOpen?: () => void; onRemove?: () => void; removeLabel: string; index: number;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Reveal index={Math.min(index, 6)}>
      <PressScale accessibilityRole="button" accessibilityLabel={`${playLabel} ${title}`} onPress={onOpen ?? onPlay} style={s.card} scale={0.985}>
        <View style={s.thumb}>
          {image ? <Image source={image} contentFit="cover" cachePolicy="memory-disk" recyclingKey={image} style={StyleSheet.absoluteFill} /> : <Ionicons name="film-outline" size={22} color={colors.tertiary} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={s.title}>{title}</Text>
          {detail ? <Text numberOfLines={1} style={s.meta}>{detail}</Text> : null}
          {progress && progress > 0 ? <View style={s.track}><View style={[s.fill, { width: `${progress}%` }]} /></View> : null}
          <View style={s.actions}>
            <PressScale accessibilityRole="button" onPress={onPlay} style={s.play} scale={0.94}>
              <Ionicons name="play" size={13} color={colors.onPrimary} />
              <Text style={s.playText}>{playLabel}</Text>
            </PressScale>
            {onRemove ? <CircleButton icon="trash-outline" label={removeLabel} size={38} onPress={onRemove} /> : null}
          </View>
        </View>
      </PressScale>
    </Reveal>
  );
});

export default function LibraryScreen() {
  const library = useLibrary();
  const router = useRouter();
  const s = useStyles();
  const styles = useLibraryStyles();
  const { colors } = useTheme();
  const [data, setData] = useState<Snapshot>(library.snapshot);
  const params = useLocalSearchParams<{ section?: string }>();
  const [section, setSection] = useState<Section>('Watchlist');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [openPlaylist, setOpenPlaylist] = useState<string | null>(null);

  useEffect(() => {
    const next = sections.find((name) => name === params.section || (params.section === 'History' && name === 'Recent'));
    if (next) setSection(next);
  }, [params.section]);
  useFocusEffect(useCallback(() => { setData(library.snapshot()); }, [library]));

  const historyByMedia = useMemo(() => new Map(data.history.map((h) => [h.mediaId, h])), [data.history]);
  const positionByKey = useMemo(() => new Map(data.positions.map((p) => [`${p.mediaId}:${p.season}:${p.episode}`, p])), [data.positions]);

  const refresh = () => setData(library.snapshot());
  function update(action: () => void, failure = 'Could not update the library') {
    try { action(); refresh(); } catch (cause) { toast.error(failure, cause instanceof Error ? cause.message : undefined); }
  }
  function confirmRemoval(name: string, action: () => void, message?: string) {
    Alert.alert(`Remove ${name}?`, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { update(action); toast.info(`Removed ${name}`); } },
    ]);
  }
  const play = useCallback((t: PlayTarget) => {
    router.push({ pathname: '/watch', params: { mediaId: t.mediaId, season: t.season, episode: t.episode } });
  }, [router]);
  const open = useCallback((t: Pick<LibraryTitle, 'mediaType' | 'externalId'>) => {
    if (t.externalId) router.push({ pathname: '/media/[type]/[id]', params: { type: t.mediaType, id: t.externalId } });
  }, [router]);

  /** Where "Play" should start: the last watched episode, or the beginning. */
  function target(title: Pick<LibraryTitle, 'id' | 'mediaType'>): { to: PlayTarget; label: string; pct: number } {
    const h = historyByMedia.get(title.id);
    if (!h) return { to: { mediaId: title.id, season: 1, episode: 1 }, label: 'Play', pct: 0 };
    const pct = h.durationSeconds > 0 ? Math.min(100, Math.round((h.progressSeconds / h.durationSeconds) * 100)) : 0;
    const label = title.mediaType === 'movie' ? 'Resume' : `Resume S${h.season} E${h.episode}`;
    return { to: { mediaId: title.id, season: h.season, episode: h.episode }, label, pct };
  }

  const empty = (icon: 'add-circle-outline' | 'albums-outline' | 'bookmark-outline' | 'time-outline', text: string) => (
    <View style={s.empty}>
      <Ionicons name={icon} size={36} color={colors.tertiary} />
      <Text style={s.emptyText}>{text}</Text>
    </View>
  );

  const watchlistItems = data.watchlist;
  const renderWatchlist = ({ item, index }: { item: typeof data.watchlist[number]; index: number }) => {
    const t = target(item);
    return (
      <MediaRow
        index={index} title={item.title} image={item.posterUrl ?? item.backdropUrl} detail={mediaLabels[item.mediaType]}
        progress={t.pct} playLabel={t.label} onPlay={() => play(t.to)} onOpen={() => open(item)}
        onRemove={() => confirmRemoval(item.title, () => library.removeWatchlistTitle(item.id))} removeLabel={`Remove ${item.title}`}
      />
    );
  };

  const renderPlaylist = ({ item }: { item: typeof data.playlists[number] }) => {
    const items = data.playlistItems.filter((p) => p.playlistId === item.id);
    const expanded = openPlaylist === item.id;
    return (
      <View style={{ gap: 10 }}>
        <PressScale accessibilityRole="button" onPress={() => setOpenPlaylist(expanded ? null : item.id)} style={s.card} scale={0.985}>
          <View style={[s.thumb, { width: 48, height: 48, borderRadius: 14 }]}><Ionicons name="albums" size={22} color={colors.accent} /></View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={s.title}>{item.name}</Text>
            <Text numberOfLines={1} style={s.meta}>{items.length} title{items.length === 1 ? '' : 's'}{item.description ? ` · ${item.description}` : ''}</Text>
          </View>
          <CircleButton icon="create-outline" label={`Edit ${item.name}`} size={36} onPress={() => setEditor({ kind: 'playlist', item })} />
          <CircleButton icon="trash-outline" label={`Remove ${item.name}`} size={36} onPress={() => confirmRemoval(item.name, () => library.removePlaylist(item.id))} />
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.tertiary} />
        </PressScale>
        {expanded ? (items.length === 0 ? <Text style={styles.body}>This playlist is empty. Add titles from a movie’s details screen.</Text> : items.map((entry, i) => {
          const t = target(entry);
          return (
            <MediaRow
              key={entry.id} index={i} title={entry.title} image={entry.posterUrl ?? entry.backdropUrl} detail={mediaLabels[entry.mediaType]}
              progress={t.pct} playLabel={t.label} onPlay={() => play(t.to)} onOpen={() => open(entry)}
              onRemove={() => update(() => library.setPlaylistMembership(item.id, entry.id, false))} removeLabel={`Remove ${entry.title} from playlist`}
            />
          );
        })) : null}
      </View>
    );
  };

  const renderBookmark = ({ item, index }: { item: typeof data.episodes[number]; index: number }) => {
    const key = `${item.mediaId}:${item.season}:${item.episode}`;
    const p = positionByKey.get(key);
    const pct = p && p.durationSeconds > 0 ? Math.min(100, Math.round((p.progressSeconds / p.durationSeconds) * 100)) : 0;
    const full = data.watchlist.find((w) => w.id === item.mediaId) ?? data.history.find((h) => h.mediaId === item.mediaId)?.media;
    return (
      <MediaRow
        index={index} title={item.title || `Episode ${item.episode}`} image={item.thumbnailUrl ?? full?.backdropUrl ?? full?.posterUrl}
        detail={`${item.mediaTitle} · S${item.season} E${item.episode}`} progress={pct} playLabel={pct > 0 ? 'Resume' : 'Play'}
        onPlay={() => play({ mediaId: item.mediaId, season: item.season, episode: item.episode })} onOpen={full ? () => open(full) : undefined}
        onRemove={() => confirmRemoval(item.title || `episode ${item.episode}`, () => library.removeEpisode(item))} removeLabel="Remove bookmark"
      />
    );
  };

  const renderRecent = ({ item, index }: { item: typeof data.history[number]; index: number }) => {
    const pct = item.durationSeconds > 0 ? Math.min(100, Math.round((item.progressSeconds / item.durationSeconds) * 100)) : 0;
    const where = item.media.mediaType === 'movie' ? '' : `S${item.season} E${item.episode} · `;
    const mins = item.durationSeconds > 0 ? `${Math.max(1, Math.round((item.durationSeconds - item.progressSeconds) / 60))} min left` : 'Continue watching';
    return (
      <MediaRow
        index={index} title={item.media.title} image={item.media.backdropUrl ?? item.media.posterUrl} detail={`${where}${mins}`} progress={pct || 6}
        playLabel="Resume" onPlay={() => play({ mediaId: item.mediaId, season: item.season, episode: item.episode })} onOpen={() => open(item.media)}
        onRemove={() => confirmRemoval(`${item.media.title} from history`, () => library.removeHistory(item.mediaId), 'This clears the saved playback positions for this title.')}
        removeLabel={`Remove ${item.media.title} from history`}
      />
    );
  };

  const header = section === 'Playlists' ? (
    <View style={s.head}>
      <Text style={s.headText}>Your playlists</Text>
      <Pill label="New playlist" icon="add" onPress={() => setEditor({ kind: 'playlist' })} />
    </View>
  ) : undefined;

  const common = {
    contentContainerStyle: s.list, ListHeaderComponent: header,
    ListFooterComponent: <View style={{ marginTop: 24 }}><WipeDataAction library={library} onWiped={refresh} /></View>, keyboardShouldPersistTaps: 'handled' as const,
    initialNumToRender: 8, windowSize: 7, removeClippedSubviews: true,
  };

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      <FlatList
        horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Library sections"
        data={sections as unknown as Section[]} keyExtractor={(name) => name} style={{ flexGrow: 0 }} contentContainerStyle={s.tabs}
        renderItem={({ item }) => <Pill label={sectionLabels[item]} icon={sectionIcons[item]} selected={section === item} onPress={() => setSection(item)} />}
      />
      {section === 'Watchlist' ? (
        <FlatList {...common} data={watchlistItems} keyExtractor={(i) => i.id} renderItem={renderWatchlist}
          ListEmptyComponent={empty('add-circle-outline', 'Nothing in Up next yet. Tap + on any title to save it here.')} />
      ) : null}
      {section === 'Playlists' ? (
        <FlatList {...common} data={data.playlists} keyExtractor={(i) => i.id} renderItem={renderPlaylist}
          ListEmptyComponent={empty('albums-outline', 'No playlists yet. Create one, then add titles from their details screen.')} />
      ) : null}
      {section === 'Episodes' ? (
        <FlatList {...common} data={data.episodes} keyExtractor={(i) => `${i.mediaId}:${i.season}:${i.episode}`} renderItem={renderBookmark}
          ListEmptyComponent={empty('bookmark-outline', 'No bookmarked episodes. Tap the bookmark on an episode to save it.')} />
      ) : null}
      {section === 'Recent' ? (
        <FlatList {...common} data={data.history} keyExtractor={(i) => i.mediaId} renderItem={renderRecent}
          ListEmptyComponent={empty('time-outline', 'Nothing watched yet. Titles you play show up here.')} />
      ) : null}
      {editor ? <LibraryEditor editor={editor} library={library} onClose={() => setEditor(null)} onSaved={() => { refresh(); setEditor(null); }} /> : null}
    </SafeAreaView>
  );
}
