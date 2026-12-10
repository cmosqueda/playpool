import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Library } from '@/db/library';
import { radius, themed, useTheme } from '@/theme';
import { PressScale } from './motion';
import { toast } from './toast';
import { CircleButton } from './ui';

const useStyles = themed((c) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%', maxWidth: 560, maxHeight: '80%', backgroundColor: c.frosted, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
    borderWidth: 1, borderColor: c.hairlineStrong, paddingHorizontal: 20, paddingTop: 12, gap: 10,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.hairlineStrong, marginBottom: 4 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: c.text, fontSize: 19, fontWeight: '700', letterSpacing: -0.4 },
  sub: { color: c.tertiary, fontSize: 13 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16,
    backgroundColor: c.frostedStrong, borderWidth: 1, borderColor: c.hairline,
  },
  rowName: { color: c.text, fontSize: 15.5, fontWeight: '600' },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: c.hairlineStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { borderColor: c.accent, backgroundColor: c.accent },
  create: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1, color: c.text, backgroundColor: c.elevated, borderColor: c.hairlineStrong, borderWidth: 1,
    borderRadius: 14, minHeight: 46, paddingHorizontal: 14, fontSize: 15.5,
  },
}));

/** Bottom sheet that adds or removes a title from the user's playlists, with quick playlist creation. */
export function PlaylistSheet({ open, onClose, library, mediaId, mediaTitle }: {
  open: boolean;
  onClose: () => void;
  library: Library;
  mediaId: string;
  mediaTitle: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [version, setVersion] = useState(0);
  const [name, setName] = useState('');
  const playlists = open ? library.snapshot().playlists : [];
  const memberOf = new Set(open ? library.playlistIdsFor(mediaId) : []);
  void version;

  function toggle(id: string, playlistName: string) {
    try {
      const included = !memberOf.has(id);
      library.setPlaylistMembership(id, mediaId, included);
      setVersion((v) => v + 1);
      toast[included ? 'success' : 'info'](included ? `Added to ${playlistName}` : `Removed from ${playlistName}`, mediaTitle);
    } catch (error) {
      toast.error('Could not update playlist', error instanceof Error ? error.message : undefined);
    }
  }

  function create() {
    try {
      const id = library.savePlaylist(name, '');
      library.setPlaylistMembership(id, mediaId, true);
      toast.success(`Added to ${name.trim()}`, mediaTitle);
      setName('');
      setVersion((v) => v + 1);
    } catch (error) {
      toast.error('Could not create playlist', error instanceof Error ? error.message : undefined);
    }
  }

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close playlists" style={s.backdrop} onPress={onClose}>
        <Pressable style={[s.sheet, { paddingBottom: Math.max(20, insets.bottom) }]} onPress={() => {}}>
          <View style={s.grabber} />
          <View style={s.top}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={s.title}>Add to playlist</Text>
              <Text numberOfLines={1} style={s.sub}>{mediaTitle}</Text>
            </View>
            <CircleButton icon="close" label="Close" size={32} onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
            {playlists.length === 0 ? <Text style={s.sub}>You have no playlists yet. Create one below.</Text> : null}
            {playlists.map((playlist) => {
              const on = memberOf.has(playlist.id);
              return (
                <PressScale
                  key={playlist.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => toggle(playlist.id, playlist.name)}
                  style={s.row}
                  scale={0.98}
                >
                  <Ionicons name="albums-outline" size={20} color={colors.accent} />
                  <Text numberOfLines={1} style={[s.rowName, { flex: 1 }]}>{playlist.name}</Text>
                  <View style={[s.check, on && s.checkOn]}>{on ? <Ionicons name="checkmark" size={14} color={colors.onPrimary} /> : null}</View>
                </PressScale>
              );
            })}
          </ScrollView>
          <View style={s.create}>
            <TextInput
              accessibilityLabel="New playlist name"
              placeholder="New playlist"
              placeholderTextColor={colors.tertiary}
              value={name}
              onChangeText={setName}
              onSubmitEditing={create}
              maxLength={60}
              style={s.input}
            />
            <CircleButton icon="add" label="Create playlist" size={46} active={name.trim().length > 0} onPress={create} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
