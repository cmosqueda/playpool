import { useEvent } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const demoStream = {
  uri: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
  contentType: 'hls',
} as const;

export default function PlaybackCheckScreen() {
  const player = useVideoPlayer(demoStream);
  const { status, error } = useEvent(player, 'statusChange', { status: player.status });
  const feedback = error?.message ?? (status === 'readyToPlay' ? null : 'Loading the test stream…');

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>HLS test stream</Text>
        <VideoView player={player} nativeControls style={styles.video} />
        {feedback ? (
          <Text accessibilityLiveRegion="polite" style={styles.description}>{feedback}</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, gap: 16, width: '100%', maxWidth: 720, alignSelf: 'center' },
  title: { color: '#f0f7ff', fontSize: 24, fontWeight: '700' },
  video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000000' },
  description: { color: '#b8cde2', fontSize: 15, lineHeight: 22 },
});
