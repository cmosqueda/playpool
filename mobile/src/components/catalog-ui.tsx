import { Image } from 'expo-image';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Action, styles } from './library-ui';

export function Poster({ url, style }: { url: string | null; style?: StyleProp<ViewStyle> }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[visuals.poster, style]}>
      {url ? <Image source={url} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

export function CatalogTimestamp({ updatedAt, online, refreshFailed }: {
  updatedAt: number;
  online: boolean;
  refreshFailed?: boolean;
}) {
  if (!updatedAt) return null;
  const when = new Date(updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const label = !online ? 'Offline · Last updated' : refreshFailed ? 'Refresh failed · Last updated' : 'Updated';
  return <Text style={visuals.timestamp}>{label} {when}</Text>;
}

export function CatalogMessage({ loading, message, onRetry }: {
  loading?: boolean;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={visuals.message} accessibilityLiveRegion="polite">
      {loading ? <ActivityIndicator color="#7dd3fc" /> : null}
      <Text style={styles.body}>{message}</Text>
      {onRetry ? <Action label="Try again" onPress={onRetry} /> : null}
    </View>
  );
}

const visuals = StyleSheet.create({
  poster: { backgroundColor: '#122640', overflow: 'hidden', aspectRatio: 2 / 3 },
  timestamp: { color: 'rgba(186, 218, 246, 0.6)', fontSize: 13, lineHeight: 18 },
  message: { paddingVertical: 22, gap: 14, alignItems: 'flex-start' },
});
