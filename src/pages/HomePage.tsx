import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Play, Radio, Trash2 } from 'lucide-react';
import type { HlsStreamItem, MediaItem } from '@shared/types';
import { fetchCatalog, fetchHlsStreams } from '@/lib/api';
import {
  listWatchHistory,
  listWatchlist,
  removeHistoryItem,
  toggleWatchlist,
  type WatchHistoryEntry,
} from '@/lib/storage';
import { toast } from '@/lib/toast';
import { MediaCard } from '@/components/MediaCard';
import { HeroSpotlightCarousel } from '@/components/HeroSpotlightCarousel';

export function HomePage() {
  const [movies, setMovies] = useState<MediaItem[]>([]);
  const [series, setSeries] = useState<MediaItem[]>([]);
  const [anime, setAnime] = useState<MediaItem[]>([]);
  const [hlsStreams, setHlsStreams] = useState<HlsStreamItem[]>([]);
  const [history, setHistory] = useState<WatchHistoryEntry[]>([]);
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [mRes, sRes, aRes, hlsRes, hist, wl] = await Promise.all([
          fetchCatalog({ category: 'movie', sort: 'trending' }),
          fetchCatalog({ category: 'tv', sort: 'trending' }),
          fetchCatalog({ category: 'anime', sort: 'trending' }),
          fetchHlsStreams(),
          listWatchHistory(8),
          listWatchlist(),
        ]);

        if (!active) return;
        setMovies(mRes.items.slice(0, 8));
        setSeries(sRes.items.slice(0, 8));
        setAnime(aRes.items.slice(0, 8));
        setHlsStreams(hlsRes);
        setHistory(hist);
        setWatchlistIds(new Set(wl.map((w) => w.id)));
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  const heroPool = [movies[0], movies[1], anime[0], series[0], movies[2]].filter(
    Boolean
  ) as MediaItem[];

  const handleToggleHeroWatchlist = async (item: MediaItem) => {
    const saved = await toggleWatchlist(item);
    setWatchlistIds((prev) => {
      const next = new Set(prev);
      if (saved) next.add(item.id);
      else next.delete(item.id);
      return next;
    });
    if (saved) {
      toast.success('Added to Up Next', item.title);
    } else {
      toast.info('Removed from Up Next', item.title);
    }
  };

  const handleRemoveHistory = async (item: WatchHistoryEntry) => {
    await removeHistoryItem(item.id);
    setHistory((prev) => prev.filter((x) => x.id !== item.id));
    toast.info('Removed from Up Next', item.title);
  };

  return (
    <div className="space-y-12 pb-12">
      {/* Draggable Apple TV+ Style Featured Spotlight Carousel */}
      {heroPool.length > 0 && (
        <HeroSpotlightCarousel
          items={heroPool}
          watchlistIds={watchlistIds}
          onToggleWatchlist={handleToggleHeroWatchlist}
        />
      )}

      {/* Up Next / Continue Watching (IndexedDB) */}
      {history.length > 0 && (
        <section className="hig-shelf space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f0f7ff]">Up Next</h2>
            <Link
              to="/library"
              className="inline-flex items-center gap-0.5 text-[14px] font-medium text-[#7dd3fc] hover:text-[#bae6fd] hover:underline"
            >
              See All
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {history.map((item) => {
              const pct =
                item.durationSeconds > 0
                  ? Math.min(100, Math.round((item.progressSeconds / item.durationSeconds) * 100))
                  : 0;
              return (
                <div
                  key={item.id}
                  className="hig-frosted hig-card-contain group relative flex items-center gap-3.5 rounded-[16px] p-3 transition-colors hover:border-[#7dd3fc]/28"
                >
                  <Link
                    to="/watch/$type/$id"
                    params={{ type: item.mediaType, id: item.externalId }}
                    className="flex min-w-0 flex-1 items-center gap-3.5"
                  >
                    <div className="h-16 w-12 shrink-0 overflow-hidden rounded-[10px] bg-[#0b1829] ring-1 ring-[#94d8ff]/[0.14]">
                      {item.posterUrl ? (
                        <img
                          src={item.posterUrl}
                          alt={item.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#7dd3fc]/35">
                          <Play className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-[#f0f7ff]">{item.title}</p>
                      <p className="mt-0.5 text-[12px] text-[#c8e3fa]/60">
                        {item.mediaType === 'tv'
                          ? `S${item.season}, E${item.episode}`
                          : item.mediaType === 'anime'
                            ? `Episode ${item.episode} · ${item.audio.toUpperCase()}`
                            : 'Movie'}
                      </p>
                      {pct > 0 && (
                        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#7dd3fc]/[0.16]">
                          <div className="h-full rounded-full bg-[#38bdf8]" style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleRemoveHistory(item)}
                    aria-label="Remove from Up Next"
                    className="rounded-full p-1.5 text-[#ebebf5]/40 opacity-0 transition hover:bg-white/[0.08] hover:text-[#ff453a] group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Shelves */}
      {loading ? (
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[2/3] animate-pulse rounded-[14px] bg-white/[0.06]"
            />
          ))}
        </div>
      ) : (
        <>
          <MediaShelf title="Top Movies" category="movie" items={movies} watchlistIds={watchlistIds} />
          <MediaShelf title="TV Series" category="tv" items={series} watchlistIds={watchlistIds} />
          <MediaShelf
            title="Anime · SUB & DUB"
            category="anime"
            items={anime}
            watchlistIds={watchlistIds}
          />
        </>
      )}

      {/* Direct HLS.js Shelf */}
      {hlsStreams.length > 0 && (
        <section className="hig-shelf space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f0f7ff]">
                Direct HLS Streams
              </h2>
              <p className="text-[13px] text-[#c8e3fa]/55">
                Native adaptive playback in hls.js with zero ad iframes
              </p>
            </div>
            <Link
              to="/hls"
              className="inline-flex items-center gap-0.5 text-[14px] font-medium text-[#7dd3fc] hover:text-[#bae6fd] hover:underline"
            >
              HLS Studio
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {hlsStreams.map((stream) => (
              <Link
                key={stream.id}
                to="/hls"
                search={{ stream: stream.streamUrl, title: stream.title }}
                className="hig-frosted hig-card-contain group flex flex-col justify-between rounded-[18px] p-5 transition-colors hover:border-[#7dd3fc]/30"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[12px] text-[#ebebf5]/55">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#30d158]">
                      <Radio className="h-3.5 w-3.5" />
                      HLS.js
                    </span>
                    {stream.durationLabel && <span>{stream.durationLabel}</span>}
                  </div>
                  <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-white">
                    {stream.title}
                  </h3>
                  <p className="line-clamp-2 text-[13px] leading-relaxed text-[#ebebf5]/60">
                    {stream.description}
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {stream.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-medium text-[#ebebf5]/70"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function MediaShelf({
  title,
  category,
  items,
  watchlistIds,
}: {
  title: string;
  category: 'movie' | 'tv' | 'anime';
  items: MediaItem[];
  watchlistIds: Set<string>;
}) {
  if (items.length === 0) return null;
  return (
    <section className="hig-shelf space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#f0f7ff]">{title}</h2>
        <Link
          to="/browse/$category"
          params={{ category }}
          className="inline-flex items-center gap-0.5 text-[14px] font-medium text-[#7dd3fc] hover:text-[#bae6fd] hover:underline"
        >
          See All
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 md:grid-cols-4">
        {items.map((item) => (
          <MediaCard key={item.id} item={item} bookmarked={watchlistIds.has(item.id)} />
        ))}
      </div>
    </section>
  );
}
