import { Image } from 'expo-image';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { themed, useTheme } from '@/theme';
import { Action, useLibraryStyles } from './library-ui';
import { Dots } from './ui';

const useStyles = themed((c) => ({
  poster: { backgroundColor: c.surface, overflow: 'hidden', aspectRatio: 2 / 3 },
  timestamp: { color: c.tertiary, fontSize: 13, lineHeight: 18 },
  message: { paddingVertical: 40, gap: 14, alignItems: 'center', alignSelf: 'stretch' },
  messageText: { textAlign: 'center' },
}));

export function Poster({ url, style }: { url: string | null; style?: StyleProp<ViewStyle> }) {
  const { motion } = useTheme();
  const s = useStyles();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[s.poster, style]}>
      {url ? <Image source={url} contentFit="cover" cachePolicy="memory-disk" transition={motion.enabled ? 220 : 0} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

export function CatalogTimestamp({ updatedAt, online, refreshFailed }: {
  updatedAt: number;
  online: boolean;
  refreshFailed?: boolean;
}) {
  const s = useStyles();
  if (!updatedAt) return null;
  const when = new Date(updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const label = !online ? 'Offline · Last updated' : refreshFailed ? 'Refresh failed · Last updated' : 'Updated';
  return <Text style={s.timestamp}>{label} {when}</Text>;
}

export function CatalogMessage({ loading, message, onRetry }: {
  loading?: boolean;
  message: string;
  onRetry?: () => void;
}) {
  const s = useStyles();
  const library = useLibraryStyles();
  return (
    <View style={s.message} accessibilityLiveRegion="polite">
      {loading ? <Dots /> : null}
      <Text style={[library.body, s.messageText]}>{message}</Text>
      {onRetry ? <Action label="Try again" onPress={onRetry} /> : null}
    </View>
  );
}
