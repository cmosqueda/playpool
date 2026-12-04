import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Download, FolderPlus, ListVideo, Play, Plus, Trash2, Upload, X } from 'lucide-react';
import {
  clearAllLocalData,
  createPlaylist,
  deletePlaylist,
  exportLocalData,
  importLocalData,
  listPlaylists,
  listWatchHistory,
  listWatchlist,
  removeHistoryItem,
  removeItemFromPlaylist,
  type LocalBackupBundle,
  type PlaylistEntry,
  type WatchHistoryEntry,
  type WatchlistEntry,
} from '@/lib/storage';
import { MediaCard } from '@/components/MediaCard';
import { toast } from '@/lib/toast';

export function LibraryPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistEntry[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [history, setHistory] = useState<WatchHistoryEntry[]>([]);

  const loadAll = async () => {
    const [wl, pls, hist] = await Promise.all([
      listWatchlist(),
      listPlaylists(),
      listWatchHistory(40),
    ]);
    setWatchlist(wl);
    setPlaylists(pls);
    setHistory(hist);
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

  const handleExport = async () => {
    const bundle = await exportLocalData();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `playpool-bookmarks-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Backup Exported', 'Saved playlists, bookmarks, and history to JSON.');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LocalBackupBundle;
      const summary = await importLocalData(parsed);
      await loadAll();
      toast.success(
        'Backup Restored',
        `${summary.playlistsCount} playlist(s), ${summary.watchlistCount} bookmark(s), ${summary.historyCount} history item(s).`
      );
    } catch {
      toast.error('Import Failed', 'Please choose a valid PlayPool JSON backup file.');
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
    toast.warning('Local Data Cleared', 'All browser bookmarks, playlists, and history reset.');
  };

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) ?? playlists[0] ?? null;

  return (
    <div className="space-y-10 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#ebebf5]/45">
            Saved in Your Browser
          </p>
          <h1 className="mt-1 text-[32px] font-bold tracking-[-0.03em] text-white">Library</h1>
          <p className="mt-0.5 text-[14px] text-[#ebebf5]/55">
            Organize movies, series, and anime into playlists and back them up anytime as JSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-black transition hover:bg-white/90"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="hig-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium text-white"
          >
            <Upload className="h-3.5 w-3.5" />
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={(e) => void handleImport(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => void handleClearAll()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#ff453a]/15 px-4 py-2 text-[13px] font-medium text-[#ff453a] transition hover:bg-[#ff453a]/25"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Custom Playlists Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[22px] font-semibold tracking-[-0.02em] text-white">
            <ListVideo className="h-5 w-5 text-[#0a84ff]" />
            Playlists ({playlists.length})
          </h2>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: Playlist List + Create Form */}
          <div className="space-y-3 lg:col-span-4">
            <form
              onSubmit={handleCreatePlaylist}
              className="hig-frosted space-y-2.5 rounded-[18px] p-4"
            >
              <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/50">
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
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-[12px] bg-white px-4 py-2 text-[13px] font-semibold text-black transition hover:bg-white/90 disabled:opacity-35"
              >
                <Plus className="h-4 w-4" />
                Create Playlist
              </button>
            </form>

            <div className="hig-frosted divide-y divide-white/[0.08] overflow-hidden rounded-[18px]">
              {playlists.map((pl) => {
                const isSelected = activePlaylist?.id === pl.id;
                return (
                  <div
                    key={pl.id}
                    className={`flex items-center justify-between gap-2 px-4 py-3 transition ${
                      isSelected ? 'bg-white/[0.12]' : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActivePlaylistId(pl.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-[14px] font-medium text-white">{pl.name}</p>
                      <p className="text-[12px] text-[#ebebf5]/50">
                        {pl.items.length} {pl.items.length === 1 ? 'title' : 'titles'}
                      </p>
                    </button>
                    {playlists.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void handleDeletePlaylist(pl)}
                        aria-label={`Delete ${pl.name}`}
                        className="rounded-full p-1.5 text-[#ebebf5]/40 transition hover:bg-white/[0.08] hover:text-[#ff453a]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Active Playlist Contents */}
          <div className="hig-frosted rounded-[18px] p-5 lg:col-span-8">
            {activePlaylist ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.08] pb-3">
                  <div>
                    <h3 className="text-[18px] font-semibold text-white">{activePlaylist.name}</h3>
                    {activePlaylist.description && (
                      <p className="text-[13px] text-[#ebebf5]/55">{activePlaylist.description}</p>
                    )}
                  </div>
                  <span className="rounded-full bg-white/[0.08] px-3 py-1 text-[12px] font-medium text-[#ebebf5]/75">
                    {activePlaylist.items.length}{' '}
                    {activePlaylist.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                {activePlaylist.items.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-[#ebebf5]/50">
                    This playlist is empty. Open any movie, series, or anime and click{' '}
                    <strong className="text-white">Playlist</strong> to add it here.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                    {activePlaylist.items.map((item) => (
                      <div key={item.id} className="group relative">
                        <MediaCard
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
                          className="absolute left-2.5 top-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white/90 opacity-0 backdrop-blur-md transition hover:bg-[#ff453a] group-hover:opacity-100"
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

      {/* Bookmarked / Up Next */}
      <section className="space-y-4">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-white">
          Bookmarked / Up Next ({watchlist.length})
        </h2>
        {watchlist.length === 0 ? (
          <div className="hig-frosted rounded-[18px] p-8 text-center text-[13px] text-[#ebebf5]/50">
            Click the bookmark icon on any movie, series, or anime to save it here.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {watchlist.map((item) => (
              <MediaCard
                key={item.id}
                bookmarked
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
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-white">
          Recently Watched ({history.length})
        </h2>
        {history.length === 0 ? (
          <div className="hig-frosted rounded-[18px] p-8 text-center text-[13px] text-[#ebebf5]/50">
            Titles you watch appear here automatically.
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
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
                  <div className="flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-[#1c1c1e] ring-1 ring-white/[0.08]">
                    {item.posterUrl ? (
                      <img
                        src={item.posterUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Play className="h-3.5 w-3.5 text-[#ebebf5]/35" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-white">{item.title}</p>
                    <p className="text-[12px] text-[#ebebf5]/50">
                      {item.mediaType === 'tv'
                        ? `S${item.season}, E${item.episode}`
                        : item.mediaType === 'anime'
                          ? `Ep ${item.episode} · ${item.audio.toUpperCase()}`
                          : 'Movie'}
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
                  className="rounded-full p-2 text-[#ebebf5]/40 transition hover:bg-white/[0.08] hover:text-[#ff453a]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
