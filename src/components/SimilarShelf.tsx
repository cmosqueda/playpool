import { useEffect, useRef, useState } from 'react';
import type { MediaItem } from '@shared/types';
import { fetchCatalog } from '@/lib/api';
import { REFRESH_EVENT } from '@/lib/refresh';
import { MediaCard } from './MediaCard';

const MAX_ITEMS = 14;
const cache = new Map<string, MediaItem[]>();

if (typeof window !== 'undefined') {
  window.addEventListener(REFRESH_EVENT, () => cache.clear());
}

async function loadSimilar(media: MediaItem, signal: AbortSignal): Promise<MediaItem[]> {
  const genres = media.genres.slice(0, 2);
  // Genre lists are identical for every visitor, so /api/catalog serves them from its shared
  // cache (CDN + in-memory) instead of running a new lookup per title.
  const lists = await Promise.all(
    (genres.length > 0 ? genres : [undefined]).map((genre) =>
      fetchCatalog({ category: media.mediaType, genre, sort: 'popular' }, signal)
        .then((r) => r.items)
        .catch(() => [] as MediaItem[])
    )
  );

  const seen = new Set<string>([media.id]);
  const merged: MediaItem[] = [];
  const longest = Math.max(...lists.map((l) => l.length));
  for (let i = 0; i < longest && merged.length < MAX_ITEMS; i++) {
    for (const list of lists) {
      const item = list[i];
      if (item && !seen.has(item.id) && item.posterUrl) {
        seen.add(item.id);
        merged.push(item);
      }
    }
  }
  return merged.slice(0, MAX_ITEMS);
}

export function SimilarShelf({ media }: { media: MediaItem }) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);
  const [items, setItems] = useState<MediaItem[] | null>(() => cache.get(media.id) ?? null);

  useEffect(() => {
    setNear(false);
    setItems(cache.get(media.id) ?? null);
  }, [media.id]);

  // Nothing is requested until the shelf is about to scroll into view.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || near || items) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '320px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near, items, media.id]);

  useEffect(() => {
    if (!near || items) return;
    const controller = new AbortController();
    loadSimilar(media, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        cache.set(media.id, list);
        setItems(list);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [near, items, media]);

  if (items && items.length === 0) return null;

  return (
    <section ref={sentinelRef} aria-label="You may also like" className="mt-10">
      <h2 className="mb-3.5 text-[19px] font-semibold tracking-[-0.02em] text-(--c-text) md:text-[22px]">
        You may also like
      </h2>
      <div className="-mx-4 flex scroll-px-4 sm:scroll-px-6 snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 hide-scrollbar [mask-image:linear-gradient(to_right,transparent,black_20px,black_calc(100%-20px),transparent)] sm:-mx-6 sm:px-6 md:mx-0 md:gap-4 md:px-0 md:[mask-image:none]">
        {items
          ? items.map((item, idx) => (
              <div key={item.id} className="w-[38vw] max-w-[154px] shrink-0 snap-start md:w-[168px] md:max-w-none">
                <MediaCard item={item} compact staggerIndex={idx} />
              </div>
            ))
          : Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-[2/3] w-[38vw] max-w-[154px] shrink-0 animate-pulse rounded-[14px] bg-(--c-white)/[0.06] md:w-[168px] md:max-w-none"
              />
            ))}
      </div>
    </section>
  );
}
