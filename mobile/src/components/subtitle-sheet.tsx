import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SubtitleOption } from '@shared/types';
import { radius, themed, useTheme } from '@/theme';
import { PressScale } from './motion';
import { CircleButton, Dots, Pill } from './ui';

export const subtitleLanguages = [
  { code: 'en', label: 'English' }, { code: 'tl', label: 'Filipino' }, { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' }, { code: 'pt', label: 'Portuguese' }, { code: 'de', label: 'German' },
  { code: 'it', label: 'Italian' }, { code: 'id', label: 'Indonesian' }, { code: 'ar', label: 'Arabic' },
  { code: 'ja', label: 'Japanese' }, { code: 'ko', label: 'Korean' }, { code: 'zh', label: 'Chinese' },
];

const useStyles = themed((c) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%', maxWidth: 560, maxHeight: '82%', backgroundColor: c.frosted, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
    borderWidth: 1, borderColor: c.hairlineStrong, paddingHorizontal: 20, paddingTop: 12, gap: 12,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.hairlineStrong },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: c.text, fontSize: 19, fontWeight: '700', letterSpacing: -0.4 },
  sub: { color: c.tertiary, fontSize: 13 },
  langs: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16,
    backgroundColor: c.frostedStrong, borderWidth: 1, borderColor: c.hairline,
  },
  rowOn: { borderColor: c.accent },
  rowName: { color: c.text, fontSize: 15.5, fontWeight: '600' },
  rowMeta: { color: c.tertiary, fontSize: 12.5, marginTop: 1 },
  offset: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  offsetValue: { color: c.text, fontSize: 15, fontWeight: '600', minWidth: 64, textAlign: 'center' },
  message: { color: c.sub, fontSize: 14, lineHeight: 20, paddingVertical: 8 },
}));

/** Online subtitle picker: language, track list and timing offset. */
export function SubtitleSheet({ open, onClose, lang, onLang, options, loading, error, configured, active, loadingId, onSelect, offset, onOffset }: {
  open: boolean;
  onClose: () => void;
  lang: string;
  onLang: (code: string) => void;
  options: SubtitleOption[];
  loading: boolean;
  error: string;
  configured: boolean;
  active: string;
  loadingId: string;
  onSelect: (id: string) => void;
  offset: number;
  onOffset: (seconds: number) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close subtitles" style={s.backdrop} onPress={onClose}>
        <Pressable style={[s.sheet, { paddingBottom: Math.max(20, insets.bottom) }]} onPress={() => {}}>
          <View style={s.grabber} />
          <View style={s.top}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={s.title}>Subtitles</Text>
              <Text style={s.sub}>Online tracks drawn on the video</Text>
            </View>
            <CircleButton icon="close" label="Close" size={32} onPress={onClose} />
          </View>

          <PressScale accessibilityRole="radio" accessibilityState={{ selected: active === 'off' }} onPress={() => onSelect('off')} style={[s.row, active === 'off' && s.rowOn]} scale={0.98}>
            <Ionicons name="close-circle-outline" size={20} color={colors.accent} />
            <Text style={[s.rowName, { flex: 1 }]}>Off</Text>
            {active === 'off' ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
          </PressScale>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.langs}>
            {subtitleLanguages.map((l) => <Pill key={l.code} label={l.label} selected={lang === l.code} onPress={() => onLang(l.code)} />)}
          </ScrollView>

          <ScrollView contentContainerStyle={{ gap: 8 }}>
            {loading ? <View style={{ paddingVertical: 12 }}><Dots /></View> : null}
            {!loading && !configured ? <Text style={s.message}>Subtitle search isn’t set up on this PlayPool server.</Text> : null}
            {!loading && configured && error ? <Text style={s.message}>{error}</Text> : null}
            {!loading && configured && !error && options.length === 0 ? <Text style={s.message}>No subtitles found for this language. Try another language.</Text> : null}
            {options.map((item) => (
              <PressScale
                key={item.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: active === item.id }}
                onPress={() => onSelect(item.id)}
                style={[s.row, active === item.id && s.rowOn]}
                scale={0.98}
              >
                <Ionicons name="text-outline" size={20} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={s.rowName}>{item.label}</Text>
                  {item.hearingImpaired ? <Text style={s.rowMeta}>Hearing impaired</Text> : null}
                </View>
                {loadingId === item.id ? <Dots /> : active === item.id ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
              </PressScale>
            ))}
          </ScrollView>

          {active !== 'off' ? (
            <View style={s.offset}>
              <Text style={s.rowName}>Timing</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <CircleButton icon="remove" label="Show subtitles earlier" size={36} onPress={() => onOffset(-0.5)} />
                <Text style={s.offsetValue}>{offset > 0 ? '+' : ''}{offset.toFixed(1)}s</Text>
                <CircleButton icon="add" label="Show subtitles later" size={36} onPress={() => onOffset(0.5)} />
              </View>
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
