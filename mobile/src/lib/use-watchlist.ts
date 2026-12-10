import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { MediaItem } from '@shared/types';
import { toast } from '@/components/toast';
import { useLibrary } from '@/db/connection';

/** Watchlist IDs for bookmark buttons, refreshed whenever the screen regains focus. */
export function useWatchlist() {
  const library = useLibrary();
  const [ids, setIds] = useState<Set<string>>(() => new Set());

  useFocusEffect(useCallback(() => {
    setIds(new Set(library.watchlistIds()));
  }, [library]));

  const toggle = useCallback((item: MediaItem) => {
    try {
      const saved = library.hasWatchlistTitle(item.id);
      if (saved) library.removeWatchlistTitle(item.id);
      else library.saveTitle(item);
      if (saved) toast.info('Removed from Up next', item.title);
      else toast.success('Added to Up next', item.title);
      setIds((prev) => {
        const next = new Set(prev);
        if (saved) next.delete(item.id);
        else next.add(item.id);
        return next;
      });
    } catch (error) {
      toast.error('Could not update Up next', error instanceof Error ? error.message : undefined);
    }
  }, [library]);

  return { ids, toggle };
}
