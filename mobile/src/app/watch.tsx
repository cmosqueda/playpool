import { useEvent } from 'expo';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, Row, styles } from '@/components/library-ui';
import { useLibrary } from '@/db/connection';
import type { SavedStream } from '@/db/library';

const SAVE_INTERVAL_MS = 5_000;
const LOAD_TIMEOUT_MS = 20_000;
const FINISHED_MARGIN_SECONDS = 10;

type ProgressStore = {
  read: () => number;
  write: (progressSeconds: number, durationSeconds: number) => void;
};

const positiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : fallback;
};

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export default function WatchRoute() {
  const params = useLocalSearchParams<{ streamId?: string; mediaId?: string; season?: string; episode?: string }>();
  const router = useRouter();
  const library = useLibrary();
  const season = positiveInt(params.season, 1);
  const episode = positiveInt(params.episode, 1);
  const media = useMemo(() => (params.mediaId ? library.getTitle(params.mediaId) : undefined), [library, params.mediaId]);
  const stream = useMemo(() => (params.streamId ? library.getStream(params.streamId) : undefined), [library, params.streamId]);
  const streams = useMemo(() => library.snapshot().streams, [library]);

  if (params.mediaId && !media) {
    return <Message title="Title not found" body="This title is no longer in your library." onBack={() => router.back()} />;
  }

  if (!stream) {
    return (
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        <Stack.Screen options={{ title: 'Choose a stream' }} />
        <ScrollView contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={styles.heading}>
            {media ? `Play ${media.title}` : 'Choose a stream'}
          </Text>
          <Text style={styles.body}>
            Only direct HTTPS HLS (.m3u8) streams you are authorized to play are supported.
          </Text>
          {streams.length === 0 ? (
            <>
              <Text style={styles.body}>You have no saved streams yet. Add one in Library → Streams.</Text>
              <View style={styles.actions}>
                <Action label="Open library" onPress={() => router.push('/library')} />
              </View>
            </>
          ) : streams.map((item) => (
            <Row key={item.id} title={item.title} detail={new URL(item.streamUrl).host}>
              <Action label="Play" onPress={() => router.setParams({ streamId: item.id })} />
            </Row>
          ))}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const label = media
    ? media.mediaType === 'movie' ? media.title : `${media.title} · S${season} E${episode}`
    : stream.title;
  const target = media ? { mediaId: media.id, season: media.mediaType === 'movie' ? 1 : season, episode: media.mediaType === 'movie' ? 1 : episode } : null;
  return <WatchScreen key={`${stream.id}:${media?.id}:${season}:${episode}`} stream={stream} label={label} target={target} />;
}

function Message({ title, body, onBack }: { title: string; body: string; onBack: () => void }) {
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <View style={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
        <View style={styles.actions}><Action label="Go back" onPress={onBack} /></View>
      </View>
    </SafeAreaView>
  );
}

function WatchScreen({ stream, label, target }: {
  stream: SavedStream;
  label: string;
  target: { mediaId: string; season: number; episode: number } | null;
}) {
  const library = useLibrary();
  const store = useMemo<ProgressStore>(() => {
    if (target) {
      return {
        read: () => library.getPosition(target)?.progressSeconds ?? 0,
        write: (progressSeconds, durationSeconds) => library.saveProgress({
          ...target,
          audio: library.getPreferences().preferredAudio,
          provider: 'hls',
          progressSeconds,
          durationSeconds,
        }),
      };
    }
    const key = `playpool:stream-position:${stream.id}`;
    return {
      read: () => {
        const value = Number(Storage.getItemSync(key));
        return Number.isFinite(value) && value > 0 ? value : 0;
      },
      write: (progressSeconds) => {
        if (progressSeconds > 0) Storage.setItemSync(key, String(progressSeconds));
        else Storage.removeItemSync(key);
      },
    };
  }, [library, stream.id, target]);

  const source = useMemo(() => ({ uri: stream.streamUrl, contentType: 'hls' as const }), [stream.streamUrl]);
  const player = useVideoPlayer(source, (p) => { p.timeUpdateEventInterval = 1; });
  const { status, error } = useEvent(player, 'statusChange', { status: player.status });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });

  const startAt = useRef(0);
  if (startAt.current === 0) startAt.current = store.read();
  const ready = useRef(false);
  const last = useRef({ time: 0, duration: 0 });
  const lastSaved = useRef(0);
  const [resumedFrom, setResumedFrom] = useState(0);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [stalled, setStalled] = useState(false);

  const persist = useCallback(() => {
    const { time, duration: total } = last.current;
    if (!ready.current || !(total > 0) || !Number.isFinite(time) || time < 1) return;
    try {
      store.write(time >= total - FINISHED_MARGIN_SECONDS ? 0 : Math.floor(Math.min(time, total)), total);
    } catch (cause) {
      console.warn('Could not save playback progress', cause);
    }
  }, [store]);

  // Seek to the saved position once the stream is ready, then start playing.
  useEffect(() => {
    if (status !== 'readyToPlay' || ready.current) return;
    ready.current = true;
    const total = player.duration;
    setDuration(total);
    const resume = startAt.current;
    if (resume > 0 && (!(total > 0) || resume < total - FINISHED_MARGIN_SECONDS)) {
      player.currentTime = resume;
      last.current = { time: resume, duration: total };
      setResumedFrom(resume);
      setPosition(resume);
    }
    player.play();
  }, [status, player, attempt]);

  useEffect(() => {
    const progress = player.addListener('timeUpdate', ({ currentTime }) => {
      if (!ready.current) return;
      last.current = { time: currentTime, duration: player.duration };
      setPosition(currentTime);
      setDuration(player.duration);
      if (Date.now() - lastSaved.current >= SAVE_INTERVAL_MS) {
        lastSaved.current = Date.now();
        persist();
      }
    });
    const end = player.addListener('playToEnd', () => {
      try {
        if (last.current.duration > 0) store.write(0, last.current.duration);
      } catch (cause) {
        console.warn('Could not reset playback progress', cause);
      }
      last.current.time = 0;
      startAt.current = 0;
    });
    return () => { progress.remove(); end.remove(); };
  }, [player, persist, store]);

  useEffect(() => { if (!isPlaying) persist(); }, [isPlaying, persist]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') persist(); });
    return () => { sub.remove(); persist(); };
  }, [persist]);

  const loading = status === 'idle' || status === 'loading';
  useEffect(() => {
    if (!loading) { setStalled(false); return; }
    const id = setTimeout(() => setStalled(true), LOAD_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [loading, attempt]);

  function retry() {
    startAt.current = last.current.time > 0 ? last.current.time : startAt.current;
    ready.current = false;
    setStalled(false);
    setAttempt((n) => n + 1);
    player.replace(source);
  }

  function startOver() {
    player.currentTime = 0;
    last.current.time = 0;
    startAt.current = 0;
    setResumedFrom(0);
    player.play();
  }

  const failed = status === 'error' || stalled;
  const failure = status === 'error'
    ? `This stream is unavailable.${error?.message ? ` ${error.message}` : ''}`
    : 'This stream is taking too long to load. It may be offline or unavailable.';

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: label }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>{label}</Text>
        <VideoView player={player} nativeControls style={visuals.video} />
        {failed ? (
          <View style={visuals.panel}>
            <Text accessibilityLiveRegion="polite" style={styles.error}>{failure}</Text>
            <View style={styles.actions}><Action label="Try again" onPress={retry} /></View>
          </View>
        ) : loading ? (
          <Text accessibilityLiveRegion="polite" style={styles.body}>Loading stream…</Text>
        ) : null}
        {!failed && resumedFrom > 0 ? (
          <View style={visuals.panel}>
            <Text style={styles.body}>Resumed from {formatTime(resumedFrom)}.</Text>
            <View style={styles.actions}><Action label="Start over" onPress={startOver} /></View>
          </View>
        ) : null}
        <Text style={styles.body}>{formatTime(position)}{duration > 0 ? ` / ${formatTime(duration)}` : ''}</Text>
        <View style={styles.actions}>
          <Action label="Back 10s" onPress={() => player.seekBy(-10)} />
          <Action label={isPlaying ? 'Pause' : 'Play'} onPress={() => (isPlaying ? player.pause() : player.play())} />
          <Action label="Forward 10s" onPress={() => player.seekBy(10)} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const visuals = StyleSheet.create({
  video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000000' },
  panel: { backgroundColor: '#0b1727', borderRadius: 14, padding: 14, gap: 10 },
});
