import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { MediaItem } from '@shared/types';
import { useLibrary } from '@/db/connection';

/** Watchlist IDs for bookmark buttons, refreshed whenever the screen regains focus. */
export function useWatchlist() {
  const library = useLibrary();
  const [ids, setIds] = useState<Set<string>>(() => new Set());

  useFocusEffect(useCallback(() => {
    setIds(new Set(library.snapshot().watchlist.map((item) => item.id)));
  }, [library]));

  const toggle = useCallback((item: MediaItem) => {
    try {
      const saved = library.hasWatchlistTitle(item.id);
      if (saved) library.removeWatchlistTitle(item.id);
      else library.saveTitle(item);
      setIds((prev) => {
        const next = new Set(prev);
        if (saved) next.delete(item.id);
        else next.add(item.id);
        return next;
      });
    } catch {
      // The library stays unchanged; the button keeps its previous state.
    }
  }, [library]);

  return { ids, toggle };
}
