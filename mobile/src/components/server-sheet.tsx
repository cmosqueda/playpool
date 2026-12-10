import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EmbedProviderId, ResolvedProvider } from '@shared/types';
import { radius, themed, useTheme } from '@/theme';
import { PressScale } from './motion';
import { CircleButton } from './ui';

const useStyles = themed((c) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%', maxWidth: 560, maxHeight: '80%', backgroundColor: c.frosted, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
    borderWidth: 1, borderColor: c.hairlineStrong, paddingHorizontal: 20, paddingTop: 12, gap: 12,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.hairlineStrong },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: c.text, fontSize: 19, fontWeight: '700', letterSpacing: -0.4 },
  sub: { color: c.tertiary, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.frostedStrong, borderWidth: 1, borderColor: c.hairline },
  rowOn: { borderColor: c.accent },
  name: { color: c.text, fontSize: 15.5, fontWeight: '600' },
  meta: { color: c.tertiary, fontSize: 12.5, marginTop: 1 },
}));

const pressure: Record<string, string> = { low: 'Few ads', medium: 'Some ads', high: 'More ads' };

/** Lists every playback server the API resolved for this title. */
export function ServerSheet({ open, onClose, providers, activeId, recommendedId, onSelect }: {
  open: boolean;
  onClose: () => void;
  providers: ResolvedProvider[];
  activeId?: string;
  recommendedId?: string | null;
  onSelect: (id: EmbedProviderId) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close servers" style={s.backdrop} onPress={onClose}>
        <Pressable style={[s.sheet, { paddingBottom: Math.max(20, insets.bottom) }]} onPress={() => {}}>
          <View style={s.grabber} />
          <View style={s.top}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={s.title}>Servers</Text>
              <Text style={s.sub}>If one doesn’t play, try another</Text>
            </View>
            <CircleButton icon="close" label="Close" size={32} onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ gap: 8 }}>
            {providers.map((p) => (
              <PressScale
                key={p.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: activeId === p.id }}
                onPress={() => { onSelect(p.id); onClose(); }}
                style={[s.row, activeId === p.id && s.rowOn]}
                scale={0.98}
              >
                <Ionicons name="server-outline" size={20} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>{p.name}{recommendedId === p.id ? ' · Recommended' : ''}</Text>
                  <Text style={s.meta}>{[pressure[p.adPressure] ?? null, p.supportsSubDub ? 'Sub / Dub' : null].filter(Boolean).join(' · ')}</Text>
                </View>
                {activeId === p.id ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
              </PressScale>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
