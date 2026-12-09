import { useState } from 'react';
import { Text, View } from 'react-native';
import type { Library } from '@/db/library';
import { BackupError, MAX_BACKUP_BYTES, parseBackup } from '@/lib/backup';
import { Action, Row, styles } from './library-ui';

export function BackupPanel({ library, onImported }: { library: Library; onImported: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  // Loaded on demand so a development build without these native modules can still open Library.
  async function nativeModules() {
    try {
      const [DocumentPicker, FileSystem, Sharing] = await Promise.all([
        import('expo-document-picker'), import('expo-file-system'), import('expo-sharing'),
      ]);
      return { DocumentPicker, File: FileSystem.File, Paths: FileSystem.Paths, Sharing };
    } catch {
      throw new Error('Backup needs a newer development build. Rebuild the app with "npm run android" (or "npm run ios"), then try again.');
    }
  }

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setFailed(false);
    setMessage('');
    try {
      setMessage(await action());
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const importBackup = () => run(async () => {
    const { DocumentPicker, File } = await nativeModules();
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled) return '';
    const asset = picked.assets[0];
    if (asset.size !== undefined && asset.size > MAX_BACKUP_BYTES) {
      throw new BackupError('This file is too large to be a PlayPool backup.');
    }
    const text = await new File(asset.uri).text();
    // Parse and validate everything first; nothing is written unless the whole file is valid.
    const backup = parseBackup(text);
    const result = library.importBackup(backup);
    onImported();
    const skipped = result.skipped > 0 ? ` ${result.skipped} stream(s) were skipped because they are not HTTPS.` : '';
    return `Imported ${result.titles} new title(s), ${result.playlists} playlist(s), ${result.episodes} saved episode(s), ` +
      `${result.history} history item(s) and ${result.streams} stream(s). Existing entries were kept.${skipped}`;
  });

  const exportBackup = () => run(async () => {
    const { File, Paths, Sharing } = await nativeModules();
    if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
    const bundle = library.exportBackup();
    const file = new File(Paths.cache, `playpool-backup-${new Date().toISOString().slice(0, 10)}.json`);
    if (file.exists) file.delete();
    file.create();
    file.write(JSON.stringify(bundle, null, 2));
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Export PlayPool backup', UTI: 'public.json' });
    return 'Backup exported.';
  });

  return (
    <>
      <Text style={styles.body}>
        Import a PlayPool web backup (v1 or v2) or export this library as JSON. Importing merges by title ID and never
        removes or duplicates what you already have.
      </Text>
      <Row title="Import backup" detail="Choose a .json file exported from PlayPool.">
        <Action label={busy ? 'Working…' : 'Choose file'} onPress={() => { if (!busy) void importBackup(); }} />
      </Row>
      <Row title="Export backup" detail="Share or save your library as a PlayPool v2 JSON file.">
        <Action label="Export library" onPress={() => { if (!busy) void exportBackup(); }} />
      </Row>
      {message ? (
        <View accessibilityLiveRegion="polite">
          <Text style={failed ? styles.error : styles.body}>
            {failed ? `${message} Your library was not changed.` : message}
          </Text>
        </View>
      ) : null}
    </>
  );
}
