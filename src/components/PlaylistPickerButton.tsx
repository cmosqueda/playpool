import { useEffect, useRef, useState } from 'react';
import { Check, ListPlus, Plus } from 'lucide-react';
import type { MediaItem } from '@shared/types';
import {
  createPlaylist,
  listPlaylists,
  toggleItemInPlaylist,
  type PlaylistEntry,
} from '@/lib/storage';
import { toast } from '@/lib/toast';

interface PlaylistPickerButtonProps {
  media: MediaItem;
}

export function PlaylistPickerButton({ media }: PlaylistPickerButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [playlists, setPlaylists] = useState<PlaylistEntry[]>([]);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (!open) return;
    listPlaylists().then(setPlaylists).catch(() => {});
  }, [open]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const handleToggle = async (playlistId: string) => {
    const { playlist, added } = await toggleItemInPlaylist(playlistId, media);
    setPlaylists((prev) => prev.map((p) => (p.id === playlist.id ? playlist : p)));
    if (added) {
      toast.success(`Added to “${playlist.name}”`, media.title);
    } else {
      toast.info(`Removed from “${playlist.name}”`, media.title);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await createPlaylist(newName);
    const { playlist } = await toggleItemInPlaylist(created.id, media);
    setPlaylists((prev) => [playlist, ...prev]);
    setNewName('');
    toast.success(`Saved to “${playlist.name}”`, media.title);
  };

  const savedCount = playlists.filter((p) => p.items.some((i) => i.id === media.id)).length;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="hig-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-white"
      >
        <ListPlus className="h-3.5 w-3.5" />
        <span>Playlist{savedCount > 0 ? ` (${savedCount})` : ''}</span>
      </button>

      {open && (
        <div className="hig-frosted-popover hig-popover-enter absolute right-0 top-[calc(100%+8px)] z-50 w-72 overflow-hidden rounded-[16px] p-3">
          <p className="px-1.5 pb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/50">
            Save to Playlist
          </p>

          <div className="max-h-52 space-y-1 overflow-y-auto">
            {playlists.map((pl) => {
              const hasItem = pl.items.some((i) => i.id === media.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => void handleToggle(pl.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-[13px] transition ${
                    hasItem
                      ? 'bg-white/[0.14] text-white'
                      : 'text-[#ebebf5]/80 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{pl.name}</p>
                    <p className="text-[11px] text-[#ebebf5]/45">
                      {pl.items.length} {pl.items.length === 1 ? 'title' : 'titles'}
                    </p>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                      hasItem
                        ? 'bg-[#30d158] text-black'
                        : 'border border-white/25 text-transparent'
                    }`}
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleCreateAndAdd}
            className="mt-2.5 flex items-center gap-1.5 border-t border-white/[0.1] pt-2.5"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New playlist name…"
              className="hig-input h-8 flex-1 rounded-[10px] px-2.5 text-[12px]"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              aria-label="Create playlist"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-white text-black disabled:opacity-35"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
