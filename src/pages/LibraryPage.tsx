import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@tanstack/react-router';
import {
  Bookmark,
  Download,
  Eye,
  FolderPlus,
  ListVideo,
  Play,
  Plus,
  Radio,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  clearAllLocalData,
  createPlaylist,
  deletePlaylist,
  exportLocalData,
  importLocalData,
  listBoundMediaHlsStreams,
  listPlaylists,
  listSavedEpisodes,
  listWatchHistory,
  listWatchlist,
  removeHistoryItem,
  removeItemFromPlaylist,
  removeSavedEpisode,
  type BoundMediaHlsRecord,
  type PlaylistEntry,
  type SavedEpisodeEntry,
  type WatchHistoryEntry,
  type WatchlistEntry,
} from '@/lib/storage';
import { BackupFileError, sanitizeBackup, saveBackupFile } from '@/lib/backupFile';
import { MediaCard } from '@/components/MediaCard';
import { SavedEpisodeList } from '@/components/SavedEpisodeList';
import { toast } from '@/lib/toast';

type MobileLibraryTab = 'recent' | 'favorites' | 'playlists' | 'hls';

function historySubtitle(item: WatchHistoryEntry): string {
  if (item.mediaType === 'tv') return `S${item.season}-E${item.episode}`;
  if (item.mediaType === 'anime') return `Ep ${item.episode} · ${item.audio.toUpperCase()}`;
  return 'Movie';
}

export function LibraryPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [savedEpisodes, setSavedEpisodes] = useState<SavedEpisodeEntry[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistEntry[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [history, setHistory] = useState<WatchHistoryEntry[]>([]);
  const [capturedHls, setCapturedHls] = useState<BoundMediaHlsRecord[]>(() =>
    listBoundMediaHlsStreams()
  );

  // Mobile-specific Reference Screen 3 state
  const [mobileTab, setMobileTab] = useState<MobileLibraryTab>('recent');
  const [mobileActionSheetOpen, setMobileActionSheetOpen] = useState(false);

  const loadAll = async () => {
    const [wl, pls, hist, episodes] = await Promise.all([
      listWatchlist(),
      listPlaylists(),
      listWatchHistory(),
      listSavedEpisodes(),
    ]);
    setWatchlist(wl);
    setSavedEpisodes(episodes);
    setPlaylists(pls);
    setHistory(hist);
    setCapturedHls(listBoundMediaHlsStreams());
    setActivePlaylistId((prev) =>
      prev && pls.some((p) => p.id === prev) ? prev : (pls[0]?.id ?? null)
    );
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const created = await createPlaylist(newPlaylistName, newPlaylistDesc);
    setPlaylists((prev) => [created, ...prev]);
    setActivePlaylistId(created.id);
    setNewPlaylistName('');
    setNewPlaylistDesc('');
    setMobileActionSheetOpen(false);
    setMobileTab('playlists');
    toast.success('Playlist Created', `“${created.name}” is ready to use.`);
  };

  const handleDeletePlaylist = async (pl: PlaylistEntry) => {
    if (!window.confirm(`Delete playlist “${pl.name}”?`)) return;
    await deletePlaylist(pl.id);
    await loadAll();
    toast.info('Playlist Deleted', `Removed “${pl.name}”.`);
  };

  const handleRemoveFromPlaylist = async (playlistId: string, mediaId: string) => {
    await removeItemFromPlaylist(playlistId, mediaId);
    await loadAll();
    toast.info('Removed from Playlist');
  };

  const handleRemoveSavedEpisode = async (item: SavedEpisodeEntry) => {
    try {
      await removeSavedEpisode(item);
      setSavedEpisodes(await listSavedEpisodes());
      toast.info('Episode removed from Library');
    } catch {
      toast.error('Could not remove the saved episode');
    }
  };

  const handleExport = async () => {
    try {
      const bundle = await exportLocalData();
      await saveBackupFile(
        `playpool-bookmarks-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(bundle, null, 2)
      );
      toast.success('Backup Exported', 'Saved playlists, bookmarks, and history to JSON.');
    } catch {
      // Dismissing the share sheet rejects too; nothing was lost, so a quiet message is enough.
      toast.info('Backup not saved', 'The export was cancelled or could not be written.');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { bundle, skipped } = sanitizeBackup(text);
      const summary = await importLocalData(bundle);
      await loadAll();
      setMobileActionSheetOpen(false);
      toast.success(
        'Backup Restored',
        `${summary.playlistsCount} playlist(s), ${summary.watchlistCount} bookmark(s), ${summary.savedEpisodesCount} saved episode(s), ${summary.historyCount} history item(s).${skipped ? ` ${skipped} invalid entr${skipped === 1 ? 'y was' : 'ies were'} skipped.` : ''}`
      );
    } catch (err) {
      toast.error('Import Failed', err instanceof BackupFileError ? err.message : 'Please choose a valid PlayPool JSON backup file.');
    }
    e.target.value = '';
  };

  const handleClearAll = async () => {
    if (
      !window.confirm(
        'Clear all local playlists, bookmarks, watch history, and preferences in this browser?'
      )
    ) {
      return;
    }
    await clearAllLocalData();
    await loadAll();
    setMobileActionSheetOpen(false);
    toast.warning('Local Data Cleared', 'All browser bookmarks, playlists, and history reset.');
  };

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) ?? playlists[0] ?? null;

  const mobileTabs: Array<{ id: MobileLibraryTab; label: string; icon: typeof Eye }> = [
    { id: 'recent', label: 'Recently watched', icon: Eye },
    { id: 'favorites', label: 'Favorites', icon: Bookmark },
    { id: 'playlists', label: 'Playlists', icon: ListVideo },
    { id: 'hls', label: 'HLS Links', icon: Radio },
  ];

  return (
    <div className="pb-6 md:pb-12">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json"
        onChange={(e) => void handleImport(e)}
        className="hidden"
      />

      {/* =====================================================================
       * MOBILE-FIRST LIBRARY LAYOUT (< 768px)
       * Directly inspired by Reference Mockup Screen 3 (Title + '+', Filter Pills, 3-Col Grid)
       * ===================================================================== */}
      <div className="space-y-5 md:hidden">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[30px] font-bold tracking-[-0.03em] text-(--c-white)">Library</h1>
          <button
            type="button"
            onClick={() => setMobileActionSheetOpen(true)}
            aria-label="New playlist or backup options"
            className="hig-pill hig-press flex h-10 w-10 items-center justify-center rounded-full text-(--c-white)"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        {/* High-Contrast Pill Segment Filter Strip (Screen 3!) */}
        <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-0.5 hide-scrollbar">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileTab(tab.id)}
                className={`hig-press inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold transition ${
                  active
                    ? 'bg-white text-(--c-bg) shadow-[0_6px_18px_rgba(255,255,255,0.16)]'
                    : 'bg-(--c-surface)/85 text-(--c-sub)/75 ring-1 ring-(--c-line)/[0.14]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Mobile Active Section Content */}
        {mobileTab === 'recent' && (
          <section key="mobile-recent" className="hig-view-fade space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-(--c-white)">
                Recently watched
              </h2>
              <span className="text-[12px] text-(--c-sub)/50">{history.length} titles</span>
            </div>

            {history.length === 0 ? (
              <div className="hig-frosted rounded-[20px] p-8 text-center text-[13px] text-(--c-sub)/55">
                Titles you watch appear here automatically.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-x-2.5 gap-y-4">
                {history.map((item, idx) => (
                  <div key={item.id} className="relative">
                    <MediaCard
                      compact
                      staggerIndex={idx}
                      subtitleOverride={historySubtitle(item)}
                      item={{
                        id: item.id,
                        externalId: item.externalId,
                        source: 'mock',
                        mediaType: item.mediaType,
                        title: item.title,
                        overview: '',
                        posterUrl: item.posterUrl,
                        backdropUrl: item.backdropUrl ?? null,
                        releaseYear: null,
                        rating: null,
                        genres: [],
                        popularity: 0,
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {mobileTab === 'favorites' && (
          <section key="mobile-favorites" className="hig-view-fade space-y-3.5">
            <SavedEpisodeList items={savedEpisodes} onRemove={(item) => void handleRemoveSavedEpisode(item)} />
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-(--c-white)">
                Favorites &amp; Up Next
              </h2>
              <span className="text-[12px] text-(--c-sub)/50">{watchlist.length} saved</span>
            </div>

            {watchlist.length === 0 ? (
              <div className="hig-frosted rounded-[20px] p-8 text-center text-[13px] text-(--c-sub)/55">
                Tap the bookmark icon on any movie, series, or anime to save it here.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-x-2.5 gap-y-4">
                {watchlist.map((item, idx) => (
                  <MediaCard
                    key={item.id}
                    bookmarked
                    compact
                    staggerIndex={idx}
                    item={{
                      id: item.id,
                      externalId: item.externalId,
                      source: 'mock',
                      mediaType: item.mediaType,
                      title: item.title,
                      overview: '',
                      posterUrl: item.posterUrl,
                      backdropUrl: item.backdropUrl,
                      releaseYear: item.releaseYear,
                      rating: item.rating,
                      genres: item.genres,
                      popularity: 0,
                    }}
                    onBookmarkToggle={(id, saved) => {
                      if (!saved) {
                        setWatchlist((prev) => prev.filter((x) => x.id !== id));
                      }
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {mobileTab === 'playlists' && (
          <section key="mobile-playlists" className="hig-view-fade space-y-4">
            <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 hide-scrollbar">
              {playlists.map((pl) => {
                const isSelected = activePlaylist?.id === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => setActivePlaylistId(pl.id)}
                    className={`hig-press shrink-0 rounded-[14px] px-3.5 py-2 text-[13px] font-semibold transition ${
                      isSelected
                        ? 'bg-(--c-primary)/22 text-(--c-text) ring-1 ring-(--c-accent)/40'
                        : 'bg-(--c-white)/[0.06] text-(--c-sub)/70'
                    }`}
                  >
                    {pl.name} <span className="opacity-60">({pl.items.length})</span>
                  </button>
                );
              })}
            </div>

            {activePlaylist && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-[18px] font-semibold text-(--c-white)">{activePlaylist.name}</h2>
                    {activePlaylist.description && (
                      <p className="text-[12px] text-(--c-sub)/55">{activePlaylist.description}</p>
                    )}
                  </div>
                  {playlists.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleDeletePlaylist(activePlaylist)}
                      aria-label={`Delete ${activePlaylist.name}`}
                      className="hig-press rounded-full bg-(--c-red)/15 p-2 text-(--c-red)"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {activePlaylist.items.length === 0 ? (
                  <div className="hig-frosted rounded-[20px] p-8 text-center text-[13px] text-(--c-sub)/55">
                    This playlist is empty. Open any title and tap{' '}
                    <strong className="text-(--c-white)">Playlist</strong> to add it here.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-x-2.5 gap-y-4">
                    {activePlaylist.items.map((item, idx) => (
                      <div key={item.id} className="relative">
                        <MediaCard
                          compact
                          staggerIndex={idx}
                          item={{
                            id: item.id,
                            externalId: item.externalId,
                            source: 'mock',
                            mediaType: item.mediaType,
                            title: item.title,
                            overview: '',
                            posterUrl: item.posterUrl,
                            backdropUrl: item.backdropUrl,
                            releaseYear: item.releaseYear,
                            rating: item.rating,
                            genres: item.genres,
                            popularity: 0,
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => void handleRemoveFromPlaylist(activePlaylist.id, item.id)}
                          aria-label={`Remove ${item.title}`}
                          className="absolute left-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-(--c-ink)/85 text-(--c-white) ring-1 ring-(--c-white)/20"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {mobileTab === 'hls' && (
          <section key="mobile-hls" className="hig-view-fade space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold text-(--c-white)">Captured HLS Links</h2>
              <Link to="/hls" className="text-[13px] font-medium text-(--c-accent)">
                Open Studio
              </Link>
            </div>
            {capturedHls.length === 0 ? (
              <div className="hig-frosted rounded-[20px] p-8 text-center text-[13px] text-(--c-sub)/55">
                Captured or pasted direct .m3u8 streams from your watched titles appear here.
              </div>
            ) : (
              <div className="hig-frosted divide-y divide-(--c-white)/[0.08] overflow-hidden rounded-[18px]">
                {capturedHls.map((rec) => (
                  <Link
                    key={rec.mediaKey}
                    to="/hls"
                    search={{ stream: rec.url, title: rec.title }}
                    className="hig-press flex items-center justify-between gap-3 p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-(--c-white)">{rec.title}</p>
                      <p className="truncate font-mono text-[11px] text-(--c-sub)/50">{rec.url}</p>
                    </div>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--c-primary)/20 text-(--c-accent)">
                      <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Mobile iOS Detent Bottom Sheet (+ Create Playlist / Backup / Reset) */}
      {mobileActionSheetOpen &&
        createPortal(
          <div
            className="hig-backdrop-enter fixed inset-0 z-[100] flex items-end bg-black/65 backdrop-blur-sm md:hidden"
            onClick={() => setMobileActionSheetOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="hig-frosted-popover hig-sheet-enter w-full rounded-t-[28px] px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-3"
            >
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-(--c-white)/25" />

              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[18px] font-bold text-(--c-white)">Library Actions</h2>
                <button
                  type="button"
                  onClick={() => setMobileActionSheetOpen(false)}
                  aria-label="Close sheet"
                  className="hig-pill flex h-8 w-8 items-center justify-center rounded-full text-(--c-sub)"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreatePlaylist} className="space-y-2.5">
                <p className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.07em] text-(--c-line)/65">
                  <FolderPlus className="h-3.5 w-3.5" />
                  Create New Playlist
                </p>
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Playlist name (e.g. Weekend Sci-Fi)"
                  className="hig-input w-full rounded-[13px] px-3.5 py-2.5 text-[14px]"
                />
                <input
                  type="text"
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  placeholder="Optional description…"
                  className="hig-input w-full rounded-[13px] px-3.5 py-2.5 text-[14px]"
                />
                <button
                  type="submit"
                  disabled={!newPlaylistName.trim()}
                  className="hig-btn-opal inline-flex w-full items-center justify-center gap-1.5 rounded-[13px] px-4 py-2.5 text-[14px] font-semibold disabled:opacity-35"
                >
                  <Plus className="h-4 w-4" />
                  Create Playlist
                </button>
              </form>

              <div className="mt-5 grid grid-cols-3 gap-2 border-t border-(--c-white)/[0.09] pt-4">
                <button
                  type="button"
                  onClick={() => void handleExport()}
                  className="hig-pill hig-press flex flex-col items-center gap-1.5 rounded-[14px] py-3 text-[12px] font-medium text-(--c-white)"
                >
                  <Download className="h-4 w-4 text-(--c-accent)" />
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="hig-pill hig-press flex flex-col items-center gap-1.5 rounded-[14px] py-3 text-[12px] font-medium text-(--c-white)"
                >
                  <Upload className="h-4 w-4 text-(--c-accent)" />
                  Import
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearAll()}
                  className="hig-press flex flex-col items-center gap-1.5 rounded-[14px] bg-(--c-red)/15 py-3 text-[12px] font-medium text-(--c-red)"
                >
                  <Trash2 className="h-4 w-4" />
                  Reset
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* =====================================================================
       * DESKTOP / TABLET LIBRARY LAYOUT (>= 768px)
       * ===================================================================== */}
      <div className="hidden space-y-10 md:block">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-(--c-label)/45">
              Saved in Your Browser
            </p>
            <h1 className="mt-1 text-[32px] font-bold tracking-[-0.03em] text-(--c-white)">Library</h1>
            <p className="mt-0.5 text-[14px] text-(--c-label)/55">
              Organize movies, series, and anime into playlists and back them up anytime as JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExport()}
              className="hig-btn-opal inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hig-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium text-(--c-white)"
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </button>
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className="hig-press inline-flex items-center gap-1.5 rounded-full bg-(--c-red)/15 px-4 py-2 text-[13px] font-medium text-(--c-red) transition hover:bg-(--c-red)/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Custom Playlists Section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-[22px] font-semibold tracking-[-0.02em] text-(--c-text)">
              <ListVideo className="h-5 w-5 text-(--c-accent)" />
              Playlists ({playlists.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-4">
              <form
                onSubmit={handleCreatePlaylist}
                className="hig-frosted space-y-2.5 rounded-[18px] p-4"
              >
                <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/50">
                  <FolderPlus className="h-3.5 w-3.5" />
                  New Playlist
                </p>
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="e.g. Weekend Sci-Fi"
                  className="hig-input w-full rounded-[12px] px-3 py-2 text-[13px]"
                />
                <input
                  type="text"
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  placeholder="Optional note…"
                  className="hig-input w-full rounded-[12px] px-3 py-2 text-[13px]"
                />
                <button
                  type="submit"
                  disabled={!newPlaylistName.trim()}
                  className="hig-btn-opal inline-flex w-full items-center justify-center gap-1.5 rounded-[12px] px-4 py-2 text-[13px] font-semibold disabled:opacity-35"
                >
                  <Plus className="h-4 w-4" />
                  Create Playlist
                </button>
              </form>

              <div className="hig-frosted divide-y divide-(--c-white)/[0.08] overflow-hidden rounded-[18px]">
                {playlists.map((pl) => {
                  const isSelected = activePlaylist?.id === pl.id;
                  return (
                    <div
                      key={pl.id}
                      className={`flex items-center justify-between gap-2 px-4 py-3 transition ${
                        isSelected ? 'bg-(--c-white)/[0.12]' : 'hover:bg-(--c-white)/[0.05]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActivePlaylistId(pl.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-[14px] font-medium text-(--c-white)">{pl.name}</p>
                        <p className="text-[12px] text-(--c-label)/50">
                          {pl.items.length} {pl.items.length === 1 ? 'title' : 'titles'}
                        </p>
                      </button>
                      {playlists.length > 1 && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePlaylist(pl)}
                          aria-label={`Delete ${pl.name}`}
                          className="rounded-full p-1.5 text-(--c-label)/40 transition hover:bg-(--c-white)/[0.08] hover:text-(--c-red)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="hig-frosted rounded-[18px] p-5 lg:col-span-8">
              {activePlaylist ? (
                <div key={activePlaylist.id} className="hig-view-fade space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-(--c-white)/[0.08] pb-3">
                    <div>
                      <h3 className="text-[18px] font-semibold text-(--c-white)">{activePlaylist.name}</h3>
                      {activePlaylist.description && (
                        <p className="text-[13px] text-(--c-label)/55">{activePlaylist.description}</p>
                      )}
                    </div>
                    <span className="rounded-full bg-(--c-white)/[0.08] px-3 py-1 text-[12px] font-medium text-(--c-label)/75">
                      {activePlaylist.items.length}{' '}
                      {activePlaylist.items.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  {activePlaylist.items.length === 0 ? (
                    <div className="py-10 text-center text-[13px] text-(--c-label)/50">
                      This playlist is empty. Open any movie, series, or anime and click{' '}
                      <strong className="text-(--c-white)">Playlist</strong> to add it here.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-4 md:grid-cols-4">
                      {activePlaylist.items.map((item, idx) => (
                        <div key={item.id} className="group relative">
                          <MediaCard
                            staggerIndex={idx}
                            item={{
                              id: item.id,
                              externalId: item.externalId,
                              source: 'mock',
                              mediaType: item.mediaType,
                              title: item.title,
                              overview: '',
                              posterUrl: item.posterUrl,
                              backdropUrl: item.backdropUrl,
                              releaseYear: item.releaseYear,
                              rating: item.rating,
                              genres: item.genres,
                              popularity: 0,
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => void handleRemoveFromPlaylist(activePlaylist.id, item.id)}
                            aria-label={`Remove ${item.title} from ${activePlaylist.name}`}
                            className="absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-(--c-ink)/85 text-(--c-text) opacity-0 ring-1 ring-(--c-line)/25 transition hover:bg-(--c-red) group-hover:opacity-100"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </section>

        <SavedEpisodeList items={savedEpisodes} onRemove={(item) => void handleRemoveSavedEpisode(item)} />

        {/* Bookmarked / Up Next */}
        <section className="space-y-4">
          <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-(--c-white)">
            Bookmarked / Up Next ({watchlist.length})
          </h2>
          {watchlist.length === 0 ? (
            <div className="hig-frosted rounded-[18px] p-8 text-center text-[13px] text-(--c-label)/50">
              Click the bookmark icon on any movie, series, or anime to save it here.
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-x-5 gap-y-7 md:grid-cols-4 lg:grid-cols-5">
              {watchlist.map((item, idx) => (
                <MediaCard
                  key={item.id}
                  bookmarked
                  staggerIndex={idx}
                  item={{
                    id: item.id,
                    externalId: item.externalId,
                    source: 'mock',
                    mediaType: item.mediaType,
                    title: item.title,
                    overview: '',
                    posterUrl: item.posterUrl,
                    backdropUrl: item.backdropUrl,
                    releaseYear: item.releaseYear,
                    rating: item.rating,
                    genres: item.genres,
                    popularity: 0,
                  }}
                  onBookmarkToggle={(id, saved) => {
                    if (!saved) {
                      setWatchlist((prev) => prev.filter((x) => x.id !== id));
                    }
                  }}
                />
              ))}
            </div>
          )}
        </section>

        {/* Recently Watched */}
        <section className="space-y-3">
          <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-(--c-white)">
            Recently Watched ({history.length})
          </h2>
          {history.length === 0 ? (
            <div className="hig-frosted rounded-[18px] p-8 text-center text-[13px] text-(--c-label)/50">
              Titles you watch appear here automatically.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="hig-frosted flex items-center justify-between gap-3 rounded-[16px] p-3"
                >
                  <Link
                    to="/watch/$type/$id"
                    params={{ type: item.mediaType, id: item.externalId }}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <div className="flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-(--c-surface) ring-1 ring-(--c-white)/[0.08]">
                      {item.posterUrl ? (
                        <img
                          src={item.posterUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Play className="h-3.5 w-3.5 text-(--c-label)/35" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium text-(--c-white)">{item.title}</p>
                      <p className="text-[12px] text-(--c-label)/50">
                        {historySubtitle(item)}
                        {' · '}
                        {new Date(item.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      await removeHistoryItem(item.id);
                      setHistory((prev) => prev.filter((x) => x.id !== item.id));
                    }}
                    aria-label="Remove item"
                    className="rounded-full p-2 text-(--c-label)/40 transition hover:bg-(--c-white)/[0.08] hover:text-(--c-red)"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
