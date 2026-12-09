import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MediaItem } from '@shared/types';
import { mediaLabels } from '@/lib/media';
import { colors, radius } from '@/theme';
import { Scrim } from './ui';

export function PosterCard({ item, saved, onToggleSaved, width }: {
  item: MediaItem;
  saved: boolean;
  onToggleSaved: (item: MediaItem) => void;
  width?: number | `${number}%`;
}) {
  const meta = [mediaLabels[item.mediaType], item.releaseYear].filter(Boolean).join(' · ');
  return (
    <View style={{ width }}>
      <Link href={{ pathname: '/media/[type]/[id]', params: { type: item.mediaType, id: item.externalId } }} asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${item.title}, ${meta}`}
          style={({ pressed }) => [s.card, pressed && s.pressed]}
        >
          <View style={s.poster}>
            {item.posterUrl ? <Image source={item.posterUrl} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : (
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
        </Pressable>
      </Link>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? `Remove ${item.title} from watchlist` : `Add ${item.title} to watchlist`}
        onPress={() => onToggleSaved(item)}
        hitSlop={6}
        style={[s.bookmark, saved && s.bookmarkSaved]}
      >
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={15} color={saved ? colors.onWhite : colors.sub} />
      </Pressable>
    </View>
  );
}

/** Wide 16:9 "continue watching" card with a progress track underneath. */
export function WideCard({ title, label, imageUrl, progress, onPress, onRemove }: {
  title: string;
  label: string;
  imageUrl: string | null;
  progress: number;
  onPress: () => void;
  onRemove: () => void;
}) {
  return (
    <View style={s.wide}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Continue ${title}`} onPress={onPress} style={({ pressed }) => pressed && s.pressed}>
        <View style={s.wideImage}>
          {imageUrl ? <Image source={imageUrl} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : null}
          <Scrim color="#040a12" />
          <View style={s.wideText}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={s.wideLabel}>{label}</Text>
              <Text numberOfLines={1} style={s.wideTitle}>{title}</Text>
            </View>
            <View style={s.wideButton}><Ionicons name="play" size={16} color={colors.onWhite} style={{ marginLeft: 2 }} /></View>
          </View>
        </View>
        <View style={s.track}><View style={[s.trackFill, { width: `${progress}%` }]} /></View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${title}`} onPress={onRemove} hitSlop={6} style={s.remove}>
        <Ionicons name="trash-outline" size={14} color={colors.sub} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 6 },
  pressed: { opacity: 0.75 },
  poster: {
    aspectRatio: 2 / 3, borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.hairline,
  },
  noPoster: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10 },
  noPosterText: { color: colors.tertiary, fontSize: 11, fontWeight: '500', textAlign: 'center' },
  title: { color: colors.text, fontSize: 13.5, fontWeight: '500', letterSpacing: -0.2, paddingHorizontal: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  meta: { color: colors.tertiary, fontSize: 12, flexShrink: 1 },
  bookmark: {
    position: 'absolute', top: 6, right: 6, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(6, 18, 34, 0.78)', borderWidth: 1, borderColor: colors.hairline,
  },
  bookmarkSaved: { backgroundColor: colors.blue, borderColor: colors.accent },
  wide: { width: 280 },
  wideImage: {
    aspectRatio: 16 / 9, borderRadius: radius.wide, overflow: 'hidden', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.hairline,
  },
  wideText: { position: 'absolute', left: 14, right: 14, bottom: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  wideLabel: { color: colors.sub, fontSize: 11.5, fontWeight: '500' },
  wideTitle: { color: colors.white, fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  wideButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  track: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.15)', marginTop: 8, overflow: 'hidden' },
  trackFill: { height: 3, borderRadius: 2, backgroundColor: colors.white },
  remove: {
    position: 'absolute', top: 10, right: 10, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(5, 11, 20, 0.85)', borderWidth: 1, borderColor: colors.hairlineStrong,
  },
});
