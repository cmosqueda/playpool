import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { LocalBackupBundle } from './storage';

export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;

export class BackupFileError extends Error {}

export interface SanitizedBackup {
  bundle: LocalBackupBundle;
  /** Entries that were dropped because they were malformed. */
  skipped: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isKind = (v: unknown): boolean => v === 'movie' || v === 'tv' || v === 'anime';

type Check = (e: Record<string, unknown>) => boolean;

const checks: Record<string, Check> = {
  watchlist: (e) => isStr(e.id) && isKind(e.mediaType) && isStr(e.title) && isNum(e.addedAt),
  playlists: (e) => isStr(e.id) && isStr(e.name) && Array.isArray(e.items) && isNum(e.updatedAt),
  watchHistory: (e) => isStr(e.id) && isKind(e.mediaType) && isStr(e.title) && isNum(e.updatedAt),
  episodePlayback: (e) => isStr(e.mediaId) && isNum(e.season) && isNum(e.episode) && isNum(e.progressSeconds),
  savedEpisodes: (e) => isStr(e.mediaId) && isNum(e.season) && isNum(e.episode) && isNum(e.savedAt),
  savedHlsStreams: (e) => isStr(e.id) && isStr(e.streamUrl) && /^https?:\/\//i.test(String(e.streamUrl)),
};

/**
 * Validates an imported backup before anything is written. Throws for a file that isn't a PlayPool v1/v2
 * backup; drops (and counts) individual entries with missing or wrong-typed fields so one bad row can't
 * poison the local database.
 */
export function sanitizeBackup(text: string): SanitizedBackup {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupFileError('This file is too large to be a PlayPool backup.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupFileError('This file is not valid JSON.');
  }
  if (!isRecord(raw) || (raw.version !== 1 && raw.version !== 2)) {
    throw new BackupFileError('Unsupported backup. Expected a PlayPool v1 or v2 backup.');
  }

  let skipped = 0;
  const bundle: Record<string, unknown> = { version: raw.version, app: 'PlayPool', exportedAt: String(raw.exportedAt ?? '') };
  if (isRecord(raw.preferences)) bundle.preferences = raw.preferences;

  for (const [key, ok] of Object.entries(checks)) {
    const list = raw[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw new BackupFileError(`Backup field "${key}" is not a list.`);
    const valid = list.filter((e) => isRecord(e) && ok(e));
    skipped += list.length - valid.length;
    bundle[key] = valid;
  }
  return { bundle: bundle as unknown as LocalBackupBundle, skipped };
}

/** Saves a backup: the share sheet in the Android app (a blob download does nothing in a WebView), a download in a browser. */
export async function saveBackupFile(filename: string, json: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const written = await Filesystem.writeFile({ path: filename, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: 'PlayPool backup', url: written.uri, dialogTitle: 'Save PlayPool backup' });
}
