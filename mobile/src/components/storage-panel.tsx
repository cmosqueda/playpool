import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useSQLiteContext } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import type { Library } from '@/db/library';
import { themed } from '@/theme';
import { Action, Row, useLibraryStyles } from './library-ui';
import { toast } from './toast';

const useStyles = themed((c) => ({
  track: { height: 8, borderRadius: 4, backgroundColor: c.elevated, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: c.accent },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  key: { color: c.sub, fontSize: 14 },
  value: { color: c.text, fontSize: 14, fontWeight: '600' },
}));

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** Every local store PlayPool writes to, so the sizes add up to what Android reports for the app. */
async function readUsage(database: ReturnType<typeof useSQLiteContext>) {
  const pageCount = database.getFirstSync<{ page_count: number }>('PRAGMA page_count')?.page_count ?? 0;
  const pageSize = database.getFirstSync<{ page_size: number }>('PRAGMA page_size')?.page_size ?? 4096;
  let cacheBytes = 0;
  let deviceFree = 0;
  let deviceTotal = 0;
  try {
    const { Paths } = await import('expo-file-system');
    cacheBytes = Paths.cache.size ?? 0;
    deviceFree = Paths.availableDiskSpace;
    deviceTotal = Paths.totalDiskSpace;
  } catch { /* an older development build without the file-system module */ }
  let keyBytes = 0;
  try {
    for (const key of Storage.getAllKeysSync()) keyBytes += key.length + (Storage.getItemSync(key)?.length ?? 0);
  } catch { /* ignore */ }
  return { dbBytes: pageCount * pageSize, cacheBytes, keyBytes, deviceFree, deviceTotal };
}

export function StoragePanel({ library }: { library: Library }) {
  const styles = useLibraryStyles();
  const s = useStyles();
  const database = useSQLiteContext();
  const queryClient = useQueryClient();
  const [clearing, setClearing] = useState(false);
  const usage = useQuery({ queryKey: ['storage', 'usage'], queryFn: () => readUsage(database), staleTime: 0 });
  const counts = useQuery({ queryKey: ['storage', 'counts'], queryFn: () => library.counts(), staleTime: 0 });

  const u = usage.data;
  const total = u ? u.dbBytes + u.cacheBytes + u.keyBytes : 0;
  const share = u && u.deviceTotal > 0 ? Math.max(0.02, Math.min(1, total / u.deviceTotal)) : 0;
  const c = counts.data;

  async function clearCaches() {
    setClearing(true);
    try {
      await Image.clearDiskCache();
      await Image.clearMemoryCache();
      queryClient.clear();
      await Storage.removeItemAsync(`playpool:catalog:${process.env.EXPO_PUBLIC_PLAYPOOL_API_URL ?? 'unconfigured'}`);
      await Promise.all([usage.refetch(), counts.refetch()]);
      toast.success('Caches cleared', 'Posters and the saved catalog will download again as you browse.');
    } catch (cause) {
      toast.error('Could not clear caches', cause instanceof Error ? cause.message : undefined);
    } finally {
      setClearing(false);
    }
  }

  const lines: [string, string][] = c ? [
    ['Watchlist', String(c.watchlist)],
    ['Playlists', `${c.playlists} (${c.playlistItems} titles)`],
    ['Saved episodes', String(c.episodes)],
    ['Watch history', String(c.history)],
  ] : [];

  return (
    <Row title="Local storage" detail="Everything PlayPool keeps on this device. Nothing here is uploaded.">
      <View accessibilityLabel={`PlayPool is using ${formatBytes(total)}`} style={s.track}>
        <View style={[s.fill, { width: `${share * 100}%` }]} />
      </View>
      {u ? (
        <>
          <View style={s.line}><Text style={s.key}>Library &amp; history</Text><Text style={s.value}>{formatBytes(u.dbBytes + u.keyBytes)}</Text></View>
          <View style={s.line}><Text style={s.key}>Image &amp; catalog cache</Text><Text style={s.value}>{formatBytes(u.cacheBytes)}</Text></View>
          <View style={s.line}><Text style={s.key}>Total</Text><Text style={s.value}>{formatBytes(total)}{u.deviceTotal ? ` of ${formatBytes(u.deviceTotal)}` : ''}</Text></View>
        </>
      ) : <Text style={styles.body}>Measuring…</Text>}
      {lines.map(([k, v]) => <View key={k} style={s.line}><Text style={s.key}>{k}</Text><Text style={s.value}>{v}</Text></View>)}
      <View style={styles.actions}>
        <Action label={clearing ? 'Clearing…' : 'Clear caches'} onPress={() => {
          if (clearing) return;
          Alert.alert('Clear caches?', 'Removes downloaded posters and the saved catalog. Your library and history are kept.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Clear', onPress: () => { void clearCaches(); } },
          ]);
        }} />
        <Action label="Refresh" onPress={() => { void usage.refetch(); void counts.refetch(); }} />
      </View>
    </Row>
  );
}

/** Deletes everything PlayPool saved locally, after an explicit confirmation. */
export function WipeDataAction({ library, onWiped }: { library: Library; onWiped: () => void }) {
  const styles = useLibraryStyles();
  const queryClient = useQueryClient();

  function wipe() {
    try {
      library.wipeAll();
      Storage.clearSync();
      queryClient.clear();
      void Image.clearDiskCache();
      onWiped();
      toast.success('All local data deleted', 'Your library, history and progress were removed from this device.');
    } catch (cause) {
      toast.error('Could not delete data', cause instanceof Error ? cause.message : undefined);
    }
  }

  return (
    <Row title="Delete all saved data" detail="Permanently removes your watchlist, playlists, saved episodes, watch history, playback progress and preferences from this device. Export a backup first if you may want it back.">
      <View style={styles.actions}>
        <Action
          danger label="Delete all local data"
          onPress={() => Alert.alert('Delete all local data?', 'This wipes your entire PlayPool library on this device and cannot be undone.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete everything', style: 'destructive', onPress: wipe },
          ])}
        />
      </View>
    </Row>
  );
}
