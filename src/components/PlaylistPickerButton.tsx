import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistEntry[]>([]);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (!open) return;
    listPlaylists().then(setPlaylists).catch(() => {});
  }, [open]);

  // The popover is portaled and pinned to the button so no sibling stacking context can cover it.
  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const width = 288;
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const spaceBelow = window.innerHeight - rect.bottom;
      setAnchor(
        spaceBelow >= 360 || spaceBelow >= rect.top
          ? { left, top: rect.bottom + 8 }
          : { left, bottom: window.innerHeight - rect.top + 8 }
      );
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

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
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="hig-pill hig-press inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold text-(--c-white)"
      >
        <ListPlus className="h-4 w-4" />
        <span>Playlist{savedCount > 0 ? ` (${savedCount})` : ''}</span>
      </button>

      {open &&
        anchor &&
        createPortal(
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Save to playlist"
          style={{ left: anchor.left, top: anchor.top, bottom: anchor.bottom }}
          className="hig-frosted-popover hig-popover-enter fixed z-[100] w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-[16px] p-3"
        >
          <p className="px-1.5 pb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/50">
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
                      ? 'bg-(--c-white)/[0.14] text-(--c-white)'
                      : 'text-(--c-label)/80 hover:bg-(--c-white)/[0.08]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{pl.name}</p>
                    <p className="text-[11px] text-(--c-label)/45">
                      {pl.items.length} {pl.items.length === 1 ? 'title' : 'titles'}
                    </p>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                      hasItem
                        ? 'bg-(--c-green) text-black'
                        : 'border border-(--c-white)/25 text-transparent'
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
            className="mt-2.5 flex items-center gap-1.5 border-t border-(--c-white)/[0.1] pt-2.5"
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
              className="hig-btn-opal flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] disabled:opacity-35"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>
        </div>,
        (document.fullscreenElement as HTMLElement | null) ?? document.body
      )}
    </div>
  );
}
