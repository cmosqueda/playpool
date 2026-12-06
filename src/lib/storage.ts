import Dexie, { type EntityTable } from 'dexie';
import type { AdShieldMode, AudioTrack, EmbedProviderId, MediaItem, MediaType } from '@shared/types';

export interface WatchlistEntry {
  id: string; // e.g. "movie:157336"
  mediaType: MediaType;
  externalId: string;
  title: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  releaseYear: number | null;
  rating: number | null;
  genres: string[];
  addedAt: number;
}

export interface WatchHistoryEntry {
  id: string; // e.g. "tv:1396"
  mediaType: MediaType;
  externalId: string;
  title: string;
  posterUrl: string | null;
  backdropUrl?: string | null;
  season: number;
  episode: number;
  audio: AudioTrack;
  progressSeconds: number;
  durationSeconds: number;
  provider: EmbedProviderId | 'hls';
  updatedAt: number;
}

export interface SavedHlsEntry {
  id: string;
  title: string;
  streamUrl: string;
  addedAt: number;
}

export interface PlaylistMediaItem {
  id: string;
  mediaType: MediaType;
  externalId: string;
  title: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  releaseYear: number | null;
  rating: number | null;
  genres: string[];
  addedAt: number;
}

export interface PlaylistEntry {
  id: string;
  name: string;
  description: string;
  items: PlaylistMediaItem[];
  createdAt: number;
  updatedAt: number;
}

import { applyTheme, isThemeId, type ThemeId } from './theme';

export type RenderQuality = 'high' | 'balanced' | 'performance';

export interface UserPreferences {
  adShieldMode: AdShieldMode;
  preferredProvider: EmbedProviderId;
  preferredAudio: AudioTrack;
  blockUnloadRedirects: boolean;
  credentiallessEmbeds: boolean;
  showSecurityTips: boolean;
  fluidAnimations: boolean;
  renderQuality: RenderQuality;
  theme: ThemeId;
}

const PREFS_STORAGE_KEY = 'playpool:preferences:v1';
const RECENT_SEARCHES_KEY = 'playpool:recent-searches:v1';
const BOOKMARKS_MIRROR_KEY = 'playpool:bookmarks-mirror:v1';
const CONSENT_STORAGE_KEY = 'playpool:consent:v1';
const MEDIA_HLS_MAP_KEY = 'playpool:media-hls-map:v1';
const DEFAULT_PLAYLIST_ID = 'playlist-to-watch';

export interface BoundMediaHlsRecord {
  mediaKey: string;
  title: string;
  url: string;
  referer?: string;
  capturedAt: number;
}

function readMediaHlsMap(): Record<string, BoundMediaHlsRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(MEDIA_HLS_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, BoundMediaHlsRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getMediaHlsStream(mediaKey: string): BoundMediaHlsRecord | null {
  const map = readMediaHlsMap();
  const hit = map[mediaKey];
  if (!hit || typeof hit.url !== 'string' || !hit.url) return null;
  return hit;
}

export function saveMediaHlsStream(
  mediaKey: string,
  title: string,
  url: string,
  referer?: string
): BoundMediaHlsRecord {
  const map = readMediaHlsMap();
  const record: BoundMediaHlsRecord = {
    mediaKey,
    title: title.trim() || 'HLS Stream',
    url: url.trim(),
    referer: referer?.trim() || undefined,
    capturedAt: Date.now(),
  };
  map[mediaKey] = record;

  // Keep most recent 80 title streams
  const entries = Object.entries(map)
    .sort((a, b) => (b[1]?.capturedAt ?? 0) - (a[1]?.capturedAt ?? 0))
    .slice(0, 80);

  try {
    localStorage.setItem(MEDIA_HLS_MAP_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore quota errors
  }
  return record;
}

export function clearMediaHlsStream(mediaKey: string): void {
  const map = readMediaHlsMap();
  if (!(mediaKey in map)) return;
  delete map[mediaKey];
  try {
    localStorage.setItem(MEDIA_HLS_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function listBoundMediaHlsStreams(): BoundMediaHlsRecord[] {
  return Object.values(readMediaHlsMap()).sort((a, b) => b.capturedAt - a.capturedAt);
}

export const CONSENT_POLICY_VERSION = '1.0';

export interface UserConsentRecord {
  accepted: boolean;
  version: string;
  acceptedAt: number;
}

export function getUserConsent(): UserConsentRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserConsentRecord>;
    if (
      parsed.accepted === true &&
      parsed.version === CONSENT_POLICY_VERSION &&
      typeof parsed.acceptedAt === 'number'
    ) {
      return {
        accepted: true,
        version: parsed.version,
        acceptedAt: parsed.acceptedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasAcceptedUserConsent(): boolean {
  return Boolean(getUserConsent()?.accepted);
}

export function acceptUserConsent(): UserConsentRecord {
  const record: UserConsentRecord = {
    accepted: true,
    version: CONSENT_POLICY_VERSION,
    acceptedAt: Date.now(),
  };
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
  return record;
}

export function revokeUserConsent(): void {
  try {
    localStorage.removeItem(CONSENT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  adShieldMode: 'strict',
  preferredProvider: 'vidlink',
  preferredAudio: 'sub',
  blockUnloadRedirects: true,
  credentiallessEmbeds: false,
  showSecurityTips: true,
  fluidAnimations: true,
  renderQuality: 'balanced',
  theme: 'opal',
};

class PlayPoolDb extends Dexie {
  watchlist!: EntityTable<WatchlistEntry, 'id'>;
  watchHistory!: EntityTable<WatchHistoryEntry, 'id'>;
  savedHlsStreams!: EntityTable<SavedHlsEntry, 'id'>;
  playlists!: EntityTable<PlaylistEntry, 'id'>;

  constructor() {
    super('PlayPoolLocalDB');
    this.version(1).stores({
      watchlist: 'id, mediaType, addedAt',
      watchHistory: 'id, mediaType, updatedAt',
      savedHlsStreams: 'id, addedAt',
    });
    this.version(2).stores({
      watchlist: 'id, mediaType, addedAt',
      watchHistory: 'id, mediaType, updatedAt',
      savedHlsStreams: 'id, addedAt',
      playlists: 'id, updatedAt',
    });
  }
}

export const localDb = new PlayPoolDb();

function syncBookmarksMirror(watchlist: WatchlistEntry[], playlists: PlaylistEntry[]): void {
  try {
    localStorage.setItem(
      BOOKMARKS_MIRROR_KEY,
      JSON.stringify({ updatedAt: Date.now(), watchlist, playlists })
    );
  } catch {
    // ignore localStorage quota limits for large libraries (IndexedDB remains source of truth)
  }
}

async function refreshBookmarksMirror(): Promise<void> {
  try {
    const [wl, pls] = await Promise.all([
      localDb.watchlist.toArray(),
      localDb.playlists.toArray(),
    ]);
    syncBookmarksMirror(wl, pls);
  } catch {
    // ignore
  }
}

export function getRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

export function addRecentSearch(query: string): string[] {
  const clean = query.trim();
  if (!clean) return getRecentSearches();
  const next = [
    clean,
    ...getRecentSearches().filter((q) => q.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 6);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearRecentSearches(): void {
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // ignore
  }
}

function detectDefaultRenderQuality(prefersReduced: boolean): RenderQuality {
  if (prefersReduced) return 'performance';
  if (typeof navigator === 'undefined') return 'balanced';
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
  const mem =
    typeof (navigator as Navigator & { deviceMemory?: number }).deviceMemory === 'number'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory!
      : 8;
  const isTouchSmall =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(pointer: coarse) and (max-width: 768px)').matches;

  if (cores <= 4 || mem <= 3) return 'performance';
  if (isTouchSmall || mem <= 4) return 'balanced';
  return 'high';
}

export function applyMotionPreference(enabled: boolean, quality?: RenderQuality): void {
  if (typeof document === 'undefined') return;
  const effectiveQuality: RenderQuality = quality ?? (enabled ? 'high' : 'performance');
  const reducedMotion = !enabled || effectiveQuality === 'performance';
  document.documentElement.dataset.motion = reducedMotion ? 'reduced' : 'fluid';
  document.documentElement.dataset.quality = effectiveQuality;
}

export function getPreferences(): UserPreferences {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const detectedQuality = detectDefaultRenderQuality(Boolean(prefersReduced));

  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PREFERENCES,
        fluidAnimations: detectedQuality !== 'performance',
        renderQuality: detectedQuality,
      };
    }
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    const fluidAnimations = parsed.fluidAnimations ?? !prefersReduced;
    const renderQuality: RenderQuality =
      parsed.renderQuality === 'high' ||
      parsed.renderQuality === 'balanced' ||
      parsed.renderQuality === 'performance'
        ? parsed.renderQuality
        : fluidAnimations
          ? detectedQuality === 'performance'
            ? 'balanced'
            : detectedQuality
          : 'performance';

    return {
      adShieldMode: parsed.adShieldMode === 'balanced' ? 'balanced' : 'strict',
      preferredProvider:
        parsed.preferredProvider === 'vidfast' ||
        parsed.preferredProvider === 'cinesrc' ||
        parsed.preferredProvider === 'vidcore' ||
        parsed.preferredProvider === 'megaplay' ||
        parsed.preferredProvider === 'twoembed' ||
        parsed.preferredProvider === 'vidsrcme' ||
        parsed.preferredProvider === 'vidsrcto' ||
        parsed.preferredProvider === 'vidsrcsh'
          ? parsed.preferredProvider
          : 'vidlink',
      preferredAudio: parsed.preferredAudio === 'dub' ? 'dub' : 'sub',
      blockUnloadRedirects: parsed.blockUnloadRedirects ?? true,
      credentiallessEmbeds: parsed.credentiallessEmbeds ?? false,
      showSecurityTips: parsed.showSecurityTips ?? true,
      fluidAnimations,
      renderQuality,
      theme: isThemeId(parsed.theme) ? parsed.theme : 'opal',
    };
  } catch {
    return {
      ...DEFAULT_PREFERENCES,
      fluidAnimations: detectedQuality !== 'performance',
      renderQuality: detectedQuality,
    };
  }
}

export function savePreferences(patch: Partial<UserPreferences>): UserPreferences {
  const current = getPreferences();
  const next: UserPreferences = { ...current, ...patch };
  // Keep legacy fluidAnimations and renderQuality mutually consistent
  if (patch.renderQuality !== undefined && patch.fluidAnimations === undefined) {
    next.fluidAnimations = patch.renderQuality !== 'performance';
  } else if (patch.fluidAnimations !== undefined && patch.renderQuality === undefined) {
    if (!patch.fluidAnimations) {
      next.renderQuality = 'performance';
    } else if (next.renderQuality === 'performance') {
      next.renderQuality = 'balanced';
    }
  }
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  applyMotionPreference(next.fluidAnimations, next.renderQuality);
  applyTheme(next.theme);
  return next;
}

export async function toggleWatchlist(item: MediaItem): Promise<boolean> {
  const existing = await localDb.watchlist.get(item.id);
  if (existing) {
    await localDb.watchlist.delete(item.id);
    await refreshBookmarksMirror();
    return false;
  }
  await localDb.watchlist.put({
    id: item.id,
    mediaType: item.mediaType,
    externalId: item.externalId,
    title: item.title,
    posterUrl: item.posterUrl,
    backdropUrl: item.backdropUrl,
    releaseYear: item.releaseYear,
    rating: item.rating,
    genres: item.genres,
    addedAt: Date.now(),
  });
  await refreshBookmarksMirror();
  return true;
}

export async function isInWatchlist(id: string): Promise<boolean> {
  return Boolean(await localDb.watchlist.get(id));
}

export async function listWatchlist(): Promise<WatchlistEntry[]> {
  return localDb.watchlist.orderBy('addedAt').reverse().toArray();
}

// ===== Playlists (Custom Bookmarks & Watchlists) =====

export async function ensureDefaultPlaylist(): Promise<PlaylistEntry> {
  const existing = await localDb.playlists.get(DEFAULT_PLAYLIST_ID);
  if (existing) return existing;

  const now = Date.now();
  const starter: PlaylistEntry = {
    id: DEFAULT_PLAYLIST_ID,
    name: 'Movies to Watch',
    description: 'Saved titles queued up for later',
    items: [],
    createdAt: now,
    updatedAt: now,
  };
  await localDb.playlists.put(starter);
  await refreshBookmarksMirror();
  return starter;
}

export async function listPlaylists(): Promise<PlaylistEntry[]> {
  const all = await localDb.playlists.orderBy('updatedAt').reverse().toArray();
  if (all.length === 0) {
    const starter = await ensureDefaultPlaylist();
    return [starter];
  }
  return all;
}

export async function createPlaylist(name: string, description = ''): Promise<PlaylistEntry> {
  const cleanName = name.trim();
  if (!cleanName) {
    throw new Error('Playlist name is required.');
  }
  const now = Date.now();
  const entry: PlaylistEntry = {
    id: `pl-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName.slice(0, 60),
    description: description.trim().slice(0, 140),
    items: [],
    createdAt: now,
    updatedAt: now,
  };
  await localDb.playlists.put(entry);
  await refreshBookmarksMirror();
  return entry;
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  await localDb.playlists.delete(playlistId);
  await refreshBookmarksMirror();
}

export async function toggleItemInPlaylist(
  playlistId: string,
  item: MediaItem
): Promise<{ playlist: PlaylistEntry; added: boolean }> {
  const pl = await localDb.playlists.get(playlistId);
  if (!pl) throw new Error('Playlist not found.');

  const exists = pl.items.some((x) => x.id === item.id);
  const nextItems: PlaylistMediaItem[] = exists
    ? pl.items.filter((x) => x.id !== item.id)
    : [
        {
          id: item.id,
          mediaType: item.mediaType,
          externalId: item.externalId,
          title: item.title,
          posterUrl: item.posterUrl,
          backdropUrl: item.backdropUrl,
          releaseYear: item.releaseYear,
          rating: item.rating,
          genres: item.genres,
          addedAt: Date.now(),
        },
        ...pl.items,
      ];

  const updated: PlaylistEntry = {
    ...pl,
    items: nextItems,
    updatedAt: Date.now(),
  };
  await localDb.playlists.put(updated);
  await refreshBookmarksMirror();
  return { playlist: updated, added: !exists };
}

export async function removeItemFromPlaylist(playlistId: string, mediaId: string): Promise<void> {
  const pl = await localDb.playlists.get(playlistId);
  if (!pl) return;
  await localDb.playlists.put({
    ...pl,
    items: pl.items.filter((x) => x.id !== mediaId),
    updatedAt: Date.now(),
  });
  await refreshBookmarksMirror();
}

// ===== Watch History & Custom HLS =====

/**
 * Stores where the viewer stopped (IndexedDB, on this device). With keepExisting, a bookkeeping save
 * (opening a title, switching server) never lowers the position already recorded for the same episode.
 */
export async function saveWatchProgress(
  entry: Omit<WatchHistoryEntry, 'updatedAt'>,
  options?: { keepExisting?: boolean }
): Promise<void> {
  let next = entry;
  if (options?.keepExisting) {
    const existing = await localDb.watchHistory.get(entry.id);
    if (existing && existing.season === entry.season && existing.episode === entry.episode) {
      next = {
        ...entry,
        progressSeconds: Math.max(existing.progressSeconds, entry.progressSeconds),
        durationSeconds: existing.durationSeconds || entry.durationSeconds,
      };
    }
  }
  await localDb.watchHistory.put({
    ...next,
    updatedAt: Date.now(),
  });
}

/** "Start over": forgets the saved position but keeps the title in Continue watching. */
export async function resetWatchProgress(id: string): Promise<void> {
  await localDb.watchHistory.update(id, { progressSeconds: 0, updatedAt: Date.now() });
}

export async function listWatchHistory(limit = 24): Promise<WatchHistoryEntry[]> {
  return localDb.watchHistory.orderBy('updatedAt').reverse().limit(limit).toArray();
}

export async function getWatchHistoryItem(id: string): Promise<WatchHistoryEntry | undefined> {
  return localDb.watchHistory.get(id);
}

export async function removeHistoryItem(id: string): Promise<void> {
  await localDb.watchHistory.delete(id);
}

export async function listSavedHlsStreams(): Promise<SavedHlsEntry[]> {
  return localDb.savedHlsStreams.orderBy('addedAt').reverse().toArray();
}

export async function saveCustomHlsStream(title: string, streamUrl: string): Promise<SavedHlsEntry> {
  const entry: SavedHlsEntry = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: title.trim() || 'Custom HLS Stream',
    streamUrl: streamUrl.trim(),
    addedAt: Date.now(),
  };
  await localDb.savedHlsStreams.put(entry);
  return entry;
}

export async function deleteSavedHlsStream(id: string): Promise<void> {
  await localDb.savedHlsStreams.delete(id);
}

// ===== JSON Export / Import Backup =====

export interface LocalBackupBundle {
  version: 1 | 2;
  app?: string;
  exportedAt: string;
  preferences?: UserPreferences;
  watchlist?: WatchlistEntry[];
  playlists?: PlaylistEntry[];
  watchHistory?: WatchHistoryEntry[];
  savedHlsStreams?: SavedHlsEntry[];
}

export async function exportLocalData(): Promise<LocalBackupBundle> {
  const [watchlist, playlists, watchHistory, savedHlsStreams] = await Promise.all([
    localDb.watchlist.toArray(),
    localDb.playlists.toArray(),
    localDb.watchHistory.toArray(),
    localDb.savedHlsStreams.toArray(),
  ]);
  return {
    version: 2,
    app: 'PlayPool',
    exportedAt: new Date().toISOString(),
    preferences: getPreferences(),
    watchlist,
    playlists,
    watchHistory,
    savedHlsStreams,
  };
}

export async function importLocalData(bundle: LocalBackupBundle): Promise<{
  watchlistCount: number;
  playlistsCount: number;
  historyCount: number;
}> {
  if (!bundle || (bundle.version !== 1 && bundle.version !== 2)) {
    throw new Error('Invalid PlayPool backup file.');
  }
  if (bundle.preferences) {
    savePreferences(bundle.preferences);
  }

  const watchlist = Array.isArray(bundle.watchlist) ? bundle.watchlist : [];
  const playlists = Array.isArray(bundle.playlists) ? bundle.playlists : [];
  const watchHistory = Array.isArray(bundle.watchHistory) ? bundle.watchHistory : [];
  const savedHlsStreams = Array.isArray(bundle.savedHlsStreams) ? bundle.savedHlsStreams : [];

  await localDb.transaction(
    'rw',
    localDb.watchlist,
    localDb.playlists,
    localDb.watchHistory,
    localDb.savedHlsStreams,
    async () => {
      if (watchlist.length > 0) await localDb.watchlist.bulkPut(watchlist);
      if (playlists.length > 0) await localDb.playlists.bulkPut(playlists);
      if (watchHistory.length > 0) await localDb.watchHistory.bulkPut(watchHistory);
      if (savedHlsStreams.length > 0) await localDb.savedHlsStreams.bulkPut(savedHlsStreams);
    }
  );

  await refreshBookmarksMirror();

  return {
    watchlistCount: watchlist.length,
    playlistsCount: playlists.length,
    historyCount: watchHistory.length,
  };
}

export async function clearAllLocalData(): Promise<void> {
  await Promise.all([
    localDb.watchlist.clear(),
    localDb.playlists.clear(),
    localDb.watchHistory.clear(),
    localDb.savedHlsStreams.clear(),
  ]);
  localStorage.removeItem(PREFS_STORAGE_KEY);
  localStorage.removeItem(RECENT_SEARCHES_KEY);
  localStorage.removeItem(BOOKMARKS_MIRROR_KEY);
}

// ===== Browser Storage Consumption / Status =====

export interface BrowserStorageStats {
  indexedDbSupported: boolean;
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  localStorageBytes: number;
  counts: {
    watchlist: number;
    playlists: number;
    playlistItems: number;
    watchHistory: number;
    savedHlsStreams: number;
  };
}

export async function getBrowserStorageStats(): Promise<BrowserStorageStats> {
  const [watchlist, playlists, watchHistory, savedHlsStreams] = await Promise.all([
    localDb.watchlist.count(),
    localDb.playlists.toArray(),
    localDb.watchHistory.count(),
    localDb.savedHlsStreams.count(),
  ]);

  const playlistItems = playlists.reduce((sum, p) => sum + p.items.length, 0);

  let localStorageBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('playpool:')) continue;
      const val = localStorage.getItem(key) ?? '';
      localStorageBytes += (key.length + val.length) * 2;
    }
  } catch {
    // ignore
  }

  let usageBytes = localStorageBytes;
  let quotaBytes = 0;

  try {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      const estimate = await navigator.storage.estimate();
      usageBytes = estimate.usage ?? localStorageBytes;
      quotaBytes = estimate.quota ?? 0;
    }
  } catch {
    // ignore
  }

  const usagePercent =
    quotaBytes > 0 ? Math.min(100, Number(((usageBytes / quotaBytes) * 100).toFixed(2))) : 0;

  return {
    indexedDbSupported: typeof indexedDB !== 'undefined',
    usageBytes,
    quotaBytes,
    usagePercent,
    localStorageBytes,
    counts: {
      watchlist,
      playlists: playlists.length,
      playlistItems,
      watchHistory,
      savedHlsStreams,
    },
  };
}
