import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, themed } from '@/theme';
import type { MediaType } from '@shared/types';
import type { Library, LibrarySnapshot, LibraryTitle, Playlist } from '@/db/library';
import { mediaLabels } from '@/lib/media';
import { Action, Field, useLibraryStyles } from './library-ui';
import { toast } from './toast';

type SavedEpisode = LibrarySnapshot['episodes'][number];
type HistoryItem = LibrarySnapshot['history'][number];

export type Editor =
  | { kind: 'title'; item?: LibraryTitle }
  | { kind: 'playlist'; item?: Playlist }
  | { kind: 'episode'; mediaId: string; mediaTitle: string; item?: SavedEpisode }
  | { kind: 'progress'; media: LibraryTitle; item?: HistoryItem };

const editorLabels = {
  title: 'Watchlist title',
  playlist: 'Playlist',
  episode: 'Saved episode',
  progress: 'Playback progress',
};

const useSheetStyles = themed((c) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%', maxWidth: 560, maxHeight: '88%', backgroundColor: c.frosted, borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet, borderWidth: 1, borderColor: c.hairlineStrong, paddingTop: 10,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.hairlineStrong, marginBottom: 4 },
  title: { color: c.text, fontSize: 21, fontWeight: '700', letterSpacing: -0.5 },
}));

export function LibraryEditor({ editor, library, onClose, onSaved }: {
  editor: Editor;
  library: Library;
  onClose: () => void;
  onSaved: () => void;
}) {
  const styles = useLibraryStyles();
  const sheet = useSheetStyles();
  const insets = useSafeAreaInsets();
  const item = editor.item;
  const [title, setTitle] = useState(item && 'title' in item ? item.title : '');
  const [name, setName] = useState(editor.kind === 'playlist' ? editor.item?.name ?? '' : '');
  const [description, setDescription] = useState(editor.kind === 'playlist' ? editor.item?.description ?? '' : '');
  const [mediaType, setMediaType] = useState<MediaType>(editor.kind === 'title' ? editor.item?.mediaType ?? 'movie' : 'movie');
  const [externalId, setExternalId] = useState('');
  const [season, setSeason] = useState(item && 'season' in item ? String(item.season) : '1');
  const [episode, setEpisode] = useState(item && 'episode' in item ? String(item.episode) : '1');
  const [position, setPosition] = useState(editor.kind === 'progress' ? String(editor.item?.progressSeconds ?? '') : '');
  const [duration, setDuration] = useState(editor.kind === 'progress' ? String(editor.item?.durationSeconds ?? '') : '');
  const [error, setError] = useState('');

  const isMovieProgress = editor.kind === 'progress' && editor.media.mediaType === 'movie';
  const showEpisodeFields = editor.kind === 'episode' || (editor.kind === 'progress' && !isMovieProgress);
  const editSavedEpisode = editor.kind === 'episode' && editor.item !== undefined;
  const scope = editor.kind === 'episode' ? editor.mediaTitle : editor.kind === 'progress' ? editor.media.title : undefined;

  function save() {
    const episodeKey = { season: isMovieProgress ? 1 : Number(season), episode: isMovieProgress ? 1 : Number(episode) };
    try {
      if (showEpisodeFields && (!/^\d+$/.test(season.trim()) || !/^\d+$/.test(episode.trim()))) {
        throw new Error('Season and episode must be positive whole numbers.');
      }
      switch (editor.kind) {
        case 'title': {
          const catalogId = externalId.trim().replace(/^0+(?=\d)/, '');
          if (catalogId && !/^[1-9]\d*$/.test(catalogId)) throw new Error('Enter a positive catalog ID.');
          library.saveTitle({ ...editor.item, title, mediaType, externalId: editor.item?.externalId ?? catalogId });
          break;
        }
        case 'playlist':
          library.savePlaylist(name, description, editor.item?.id);
          break;
        case 'episode':
          library.saveEpisode({ mediaId: editor.mediaId, ...episodeKey }, title);
          break;
        case 'progress':
          if (!position.trim()) throw new Error('Playback position is required.');
          library.saveProgress({
            mediaId: editor.media.id,
            ...episodeKey,
            progressSeconds: Number(position.replace(',', '.')),
            durationSeconds: Number(duration.replace(',', '.')),
            audio: editor.item?.audio ?? library.getPreferences().preferredAudio,
            provider: editor.item?.provider ?? 'hls',
          });
          break;
      }
      toast.success('Saved to your library');
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the entry.');
    }
  }

  return (
    <Modal transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable accessibilityLabel="Close" style={sheet.backdrop} onPress={onClose}>
          <Pressable style={sheet.sheet} onPress={() => {}}>
            <View style={sheet.grabber} />
            <ScrollView
              contentContainerStyle={[styles.content, { paddingBottom: Math.max(20, insets.bottom + 8) }]}
              keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
            >
          <Text accessibilityRole="header" style={sheet.title}>{editorLabels[editor.kind]}</Text>
          {scope ? <Text style={styles.body}>{scope}</Text> : null}
          {editor.kind === 'title' && !editor.item ? (
            <>
              <Text style={styles.label}>Media type</Text>
              <View style={styles.actions}>
                {(['movie', 'tv', 'anime'] as const).map((type) => (
                  <Action key={type} label={mediaLabels[type]} selected={mediaType === type} onPress={() => setMediaType(type)} />
                ))}
              </View>
              <Field
                label={mediaType === 'anime' ? 'AniList ID (optional)' : 'TMDB ID (optional)'}
                value={externalId} onChangeText={setExternalId} keyboardType="number-pad"
              />
            </>
          ) : null}
          {editor.kind === 'title' || editor.kind === 'episode' ? (
            <Field
              label={editor.kind === 'episode' ? 'Episode title (optional)' : 'Title'}
              value={title} onChangeText={setTitle}
            />
          ) : null}
          {editor.kind === 'playlist' ? (
            <>
              <Field label="Name" value={name} onChangeText={setName} />
              <Field label="Description (optional)" value={description} onChangeText={setDescription} multiline />
            </>
          ) : null}
          {showEpisodeFields ? (
            <>
              <Field label="Season" value={season} onChangeText={setSeason} keyboardType="number-pad" editable={!editSavedEpisode} />
              <Field label="Episode" value={episode} onChangeText={setEpisode} keyboardType="number-pad" editable={!editSavedEpisode} />
            </>
          ) : null}
          {editor.kind === 'progress' ? (
            <>
              <Field label="Position in seconds" value={position} onChangeText={setPosition} keyboardType="decimal-pad" />
              <Field label="Duration in seconds (optional)" value={duration} onChangeText={setDuration} keyboardType="decimal-pad" />
            </>
          ) : null}
          {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Action label="Save" onPress={save} />
            <Action label="Cancel" onPress={onClose} />
          </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
