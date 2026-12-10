import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { memo } from 'react';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MediaItem } from '@shared/types';
import { mediaLabels } from '@/lib/media';
import { radius, themed, useTheme } from '@/theme';
import { PressScale, Reveal } from './motion';
import { Scrim } from './ui';

const useStyles = themed((c) => ({
  card: { gap: 6 },
  poster: {
    aspectRatio: 2 / 3, borderRadius: radius.card, overflow: 'hidden', backgroundColor: c.surface,
    borderWidth: 1, borderColor: c.hairline,
  },
  noPoster: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10 },
  noPosterText: { color: c.tertiary, fontSize: 11, fontWeight: '500', textAlign: 'center' },
  title: { color: c.text, fontSize: 13.5, fontWeight: '500', letterSpacing: -0.2, paddingHorizontal: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  meta: { color: c.tertiary, fontSize: 12, flexShrink: 1 },
  bookmark: {
    position: 'absolute', top: 6, right: 6, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.overlay, borderWidth: 1, borderColor: c.hairline,
  },
  bookmarkSaved: { backgroundColor: c.blue, borderColor: c.accent },
  wide: { width: 280 },
  wideImage: {
    aspectRatio: 16 / 9, borderRadius: radius.wide, overflow: 'hidden', backgroundColor: c.surface,
    borderWidth: 1, borderColor: c.hairline,
  },
  wideText: { position: 'absolute', left: 14, right: 14, bottom: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  wideLabel: { color: 'rgba(212, 234, 255, 0.8)', fontSize: 11.5, fontWeight: '500' },
  wideTitle: { color: c.fixedWhite, fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  wideButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.fixedWhite, alignItems: 'center', justifyContent: 'center' },
  track: { height: 3, borderRadius: 2, backgroundColor: c.hairlineStrong, marginTop: 8, overflow: 'hidden' },
  trackFill: { height: 3, borderRadius: 2, backgroundColor: c.accent },
  remove: {
    position: 'absolute', top: 10, right: 10, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(5, 11, 20, 0.85)', borderWidth: 1, borderColor: 'rgba(165, 226, 255, 0.22)',
  },
}));

function PosterCardBase({ item, saved, onToggleSaved, width, index = 0 }: {
  item: MediaItem;
  saved: boolean;
  onToggleSaved: (item: MediaItem) => void;
  width?: number | `${number}%`;
  index?: number;
}) {
  const { colors, motion } = useTheme();
  const s = useStyles();
  const meta = [mediaLabels[item.mediaType], item.releaseYear].filter(Boolean).join(' · ');
  return (
    <Reveal index={index} style={{ width }}>
      <Link href={{ pathname: '/media/[type]/[id]', params: { type: item.mediaType, id: item.externalId } }} asChild>
        <PressScale accessibilityRole="link" accessibilityLabel={`${item.title}, ${meta}`} style={s.card} scale={0.97}>
          <View style={s.poster}>
            {item.posterUrl ? (
              <Image source={item.posterUrl} recyclingKey={item.id} contentFit="cover" cachePolicy="memory-disk" transition={motion.enabled ? 240 : 0} style={StyleSheet.absoluteFill} />
            ) : (
              <View style={s.noPoster}>
                <Ionicons name="film-outline" size={26} color={colors.accent} style={{ opacity: 0.35 }} />
                <Text numberOfLines={3} style={s.noPosterText}>{item.title}</Text>
              </View>
            )}
          </View>
          <Text numberOfLines={1} style={s.title}>{item.title}</Text>
          <View style={s.metaRow}>
            <Text numberOfLines={1} style={s.meta}>{meta}</Text>
            {item.rating && item.rating > 0 ? (
              <>
                <Ionicons name="star" size={11} color={colors.star} />
                <Text style={s.meta}>{item.rating.toFixed(1)}</Text>
              </>
            ) : null}
          </View>
        </PressScale>
      </Link>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? `Remove ${item.title} from Up next` : `Add ${item.title} to Up next`}
        onPress={() => onToggleSaved(item)}
        hitSlop={6}
        style={[s.bookmark, saved && s.bookmarkSaved]}
      >
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={15} color={saved ? colors.fixedScrim : colors.sub} />
      </Pressable>
    </Reveal>
  );
}

/** Wide 16:9 card with a progress track underneath (recently watched). */
function WideCardBase({ title, label, imageUrl, progress, onPress, onRemove }: {
  title: string;
  label: string;
  imageUrl: string | null;
  progress: number;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { colors, motion } = useTheme();
  const s = useStyles();
  return (
    <View style={s.wide}>
      <PressScale accessibilityRole="button" accessibilityLabel={`Continue ${title}`} onPress={onPress} scale={0.97}>
        <View style={s.wideImage}>
          {imageUrl ? <Image source={imageUrl} contentFit="cover" cachePolicy="memory-disk" transition={motion.enabled ? 240 : 0} style={StyleSheet.absoluteFill} /> : null}
          <Scrim color={colors.fixedScrim} />
          <View style={s.wideText}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={s.wideLabel}>{label}</Text>
              <Text numberOfLines={1} style={s.wideTitle}>{title}</Text>
            </View>
            <View style={s.wideButton}><Ionicons name="play" size={16} color={colors.fixedScrim} style={{ marginLeft: 2 }} /></View>
          </View>
        </View>
        <View style={s.track}><View style={[s.trackFill, { width: `${progress}%` }]} /></View>
      </PressScale>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${title}`} onPress={onRemove} hitSlop={6} style={s.remove}>
        <Ionicons name="trash-outline" size={14} color="#d4eaff" />
      </Pressable>
    </View>
  );
}

export const PosterCard = memo(PosterCardBase);
export const WideCard = memo(WideCardBase);
