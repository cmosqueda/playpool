import { useFocusEffect, useLocalSearchParams, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackupPanel } from '@/components/backup-panel';
import { LibraryEditor, type Editor } from '@/components/library-editor';
import { Action, Row, styles } from '@/components/library-ui';
import { useLibrary } from '@/db/connection';
import { mediaLabels } from '@/lib/media';

const sections = ['Watchlist', 'Playlists', 'Episodes', 'History', 'Streams', 'Preferences', 'Backup'] as const;
type Section = typeof sections[number];

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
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

export default function LibraryScreen() {
  const library = useLibrary();
  const router = useRouter();
  const [data, setData] = useState(library.snapshot);
  const params = useLocalSearchParams<{ section?: string }>();
  const [section, setSection] = useState<Section>('Watchlist');
  useEffect(() => {
    const next = sections.find((name) => name === params.section);
    if (next) setSection(next);
  }, [params.section]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const activePlaylist = data.playlists.find((playlist) => playlist.id === activePlaylistId);
  const activeItems = data.playlistItems.filter((item) => item.playlistId === activePlaylistId);
  const activeHistory = data.history.find((item) => item.mediaId === activeHistoryId);

  useFocusEffect(useCallback(() => {
    setData(library.snapshot());
  }, [library]));

  function update(action: () => void) {
    setError('');
    try {
      action();
      setData(library.snapshot());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the library.');
    }
  }

  function confirmRemoval(name: string, action: () => void, message?: string) {
    Alert.alert(`Remove ${name}?`, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => update(action) },
    ]);
  }

  function handleSaved() {
    setData(library.snapshot());
    if (editor?.kind === 'episode') setSection('Episodes');
    if (editor?.kind === 'progress') setSection('History');
    setError('');
    setEditor(null);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Library sections" contentContainerStyle={styles.segments}>
          {sections.map((name) => (
            <Action key={name} label={name} selected={section === name} onPress={() => { setSection(name); setError(''); }} />
          ))}
        </ScrollView>
        <Text accessibilityRole="header" style={styles.heading}>{section}</Text>
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}

        {section === 'Watchlist' ? (
          <>
            <View style={styles.actions}><Action label="Add title" onPress={() => setEditor({ kind: 'title' })} /></View>
            {data.watchlist.length === 0 ? <Text style={styles.body}>Your watchlist is empty.</Text> : null}
            {data.watchlist.map((item) => (
              <Row key={item.id} title={item.title} detail={mediaLabels[item.mediaType]}>
                <Action label="Edit" onPress={() => setEditor({ kind: 'title', item })} />
                {item.mediaType !== 'movie' ? (
                  <Action label="Save episode" onPress={() => setEditor({ kind: 'episode', mediaId: item.id, mediaTitle: item.title })} />
                ) : null}
                <Action label="Log progress" onPress={() => {
                  const previous = data.history.find((entry) => entry.mediaId === item.id);
                  setEditor({ kind: 'progress', media: item, item: previous });
                }} />
                <Action
                  label="Remove" danger
                  onPress={() => confirmRemoval(item.title, () => library.removeWatchlistTitle(item.id))}
                />
              </Row>
            ))}
          </>
        ) : null}

        {section === 'Playlists' ? (
          <>
            <View style={styles.actions}><Action label="New playlist" onPress={() => setEditor({ kind: 'playlist' })} /></View>
            {data.playlists.length === 0 ? <Text style={styles.body}>You have no playlists yet.</Text> : null}
            {data.playlists.map((item) => (
              <Row key={item.id} title={item.name} detail={item.description}>
                <Action label="Edit" onPress={() => setEditor({ kind: 'playlist', item })} />
                <Action
                  label={activePlaylistId === item.id ? 'Hide titles' : 'Manage titles'}
                  selected={activePlaylistId === item.id}
                  onPress={() => setActivePlaylistId(activePlaylistId === item.id ? null : item.id)}
                />
                <Action
                  label="Remove" danger
                  onPress={() => confirmRemoval(item.name, () => library.removePlaylist(item.id))}
                />
              </Row>
            ))}
            {activePlaylist ? (
              <>
                <Text accessibilityRole="header" style={styles.label}>{activePlaylist.name} titles</Text>
                {activeItems.length === 0 ? <Text style={styles.body}>This playlist is empty.</Text> : null}
                {activeItems.map((item) => (
                  <Row key={item.id} title={item.title} detail={mediaLabels[item.mediaType]}>
                    <Action label="Remove from playlist" onPress={() => update(() => library.setPlaylistMembership(activePlaylist.id, item.id, false))} />
                  </Row>
                ))}
                <Text accessibilityRole="header" style={styles.label}>Add from watchlist</Text>
                {data.watchlist.filter((item) => !activeItems.some((active) => active.id === item.id)).map((item) => (
                  <Row key={item.id} title={item.title} detail={mediaLabels[item.mediaType]}>
                    <Action label="Add to playlist" onPress={() => update(() => library.setPlaylistMembership(activePlaylist.id, item.id, true))} />
                  </Row>
                ))}
              </>
            ) : null}
          </>
        ) : null}

        {section === 'Episodes' ? (
          <>
            {data.episodes.length === 0 ? <Text style={styles.body}>Choose a TV series or anime in your watchlist to save an episode.</Text> : null}
            {data.episodes.map((item) => (
              <Row
                key={`${item.mediaId}:${item.season}:${item.episode}`}
                title={item.title}
                detail={`${item.mediaTitle} · Season ${item.season}, episode ${item.episode}`}
              >
                <Action label="Edit" onPress={() => setEditor({ kind: 'episode', mediaId: item.mediaId, mediaTitle: item.mediaTitle, item })} />
                <Action label="Remove" danger onPress={() => confirmRemoval(item.title, () => library.removeEpisode(item))} />
              </Row>
            ))}
          </>
        ) : null}

        {section === 'History' ? (
          <>
            {data.history.length === 0 ? <Text style={styles.body}>Choose a title in your watchlist to log its playback position.</Text> : null}
            {data.history.map((item) => {
              const episode = item.media.mediaType === 'movie' ? '' : `Season ${item.season}, episode ${item.episode} · `;
              const duration = item.durationSeconds ? ` of ${item.durationSeconds}` : '';
              return (
                <Row key={item.mediaId} title={item.media.title} detail={`${episode}${item.progressSeconds}${duration} seconds`}>
                  <Action label="Resume" onPress={() => router.push({
                    pathname: '/watch',
                    params: { mediaId: item.mediaId, season: item.season, episode: item.episode },
                  })} />
                  <Action label="Edit" onPress={() => setEditor({ kind: 'progress', media: item.media, item })} />
                  {item.media.mediaType !== 'movie' ? (
                    <Action
                      label={activeHistoryId === item.mediaId ? 'Hide episode positions' : 'Episode positions'}
                      selected={activeHistoryId === item.mediaId}
                      onPress={() => setActiveHistoryId(activeHistoryId === item.mediaId ? null : item.mediaId)}
                    />
                  ) : null}
                  <Action
                    label="Remove" danger
                    onPress={() => confirmRemoval(
                      `${item.media.title} from history`,
                      () => library.removeHistory(item.mediaId),
                      'This clears the saved playback positions for this title.',
                    )}
                  />
                </Row>
              );
            })}
            {activeHistory ? (
              <>
                <Text accessibilityRole="header" style={styles.label}>{activeHistory.media.title} episode positions</Text>
                {data.positions.filter((position) => position.mediaId === activeHistory.mediaId).map((position) => (
                  <Row
                    key={`${position.season}:${position.episode}`}
                    title={`Season ${position.season}, episode ${position.episode}`}
                    detail={`${position.progressSeconds} seconds`}
                  >
                    <Action
                      label="Edit position"
                      onPress={() => setEditor({
                        kind: 'progress',
                        media: activeHistory.media,
                        item: { ...activeHistory, ...position },
                      })}
                    />
                  </Row>
                ))}
              </>
            ) : null}
          </>
        ) : null}

        {section === 'Streams' ? (
          <>
            <View style={styles.actions}><Action label="Add stream" onPress={() => setEditor({ kind: 'stream' })} /></View>
            {data.streams.length === 0 ? <Text style={styles.body}>You have no saved HLS streams.</Text> : null}
            {data.streams.map((item) => (
              <Row key={item.id} title={item.title}>
                <Action label="Play" onPress={() => router.push({ pathname: '/watch', params: { streamId: item.id } })} />
                <Action label="Edit" onPress={() => setEditor({ kind: 'stream', item })} />
                <Action label="Remove" danger onPress={() => confirmRemoval(item.title, () => library.removeStream(item.id))} />
              </Row>
            ))}
          </>
        ) : null}

        {section === 'Backup' ? <BackupPanel library={library} onImported={() => setData(library.snapshot())} /> : null}

        {section === 'Preferences' ? (
          <>
            <Row title="Preferred anime audio">
              <Action label="Subtitled" selected={data.preferences.preferredAudio === 'sub'} onPress={() => update(() => library.savePreferences({ preferredAudio: 'sub' }))} />
              <Action label="Dubbed" selected={data.preferences.preferredAudio === 'dub'} onPress={() => update(() => library.savePreferences({ preferredAudio: 'dub' }))} />
            </Row>
            <Row title="Automatically play the next episode">
              <Switch
                accessibilityLabel="Automatically play the next episode"
                value={data.preferences.autoNextEpisode}
                onValueChange={(value) => update(() => library.savePreferences({ autoNextEpisode: value }))}
              />
            </Row>
          </>
        ) : null}
      </ScrollView>
      {editor ? <LibraryEditor editor={editor} library={library} onClose={() => setEditor(null)} onSaved={handleSaved} /> : null}
    </SafeAreaView>
  );
}
