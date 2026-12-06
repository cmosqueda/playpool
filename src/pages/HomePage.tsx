import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Film, Play, Radio, Sparkles, Trash2, Tv } from 'lucide-react';
import type { HlsStreamItem, MediaItem } from '@shared/types';
import { fetchCatalog, fetchHlsStreams } from '@/lib/api';
import {
  listBoundMediaHlsStreams,
  listWatchHistory,
  listWatchlist,
  removeHistoryItem,
  toggleWatchlist,
  type BoundMediaHlsRecord,
  type WatchHistoryEntry,
} from '@/lib/storage';
import { toast } from '@/lib/toast';
import { MediaCard } from '@/components/MediaCard';
import { HeroSpotlightCarousel } from '@/components/HeroSpotlightCarousel';

function formatRemainingLabel(item: WatchHistoryEntry): string {
  if (item.durationSeconds > 60 && item.progressSeconds > 0) {
    const leftMin = Math.max(1, Math.round((item.durationSeconds - item.progressSeconds) / 60));
    if (leftMin < 600) return `${leftMin} min left`;
  }
  if (item.mediaType === 'tv') return `S${item.season} · E${item.episode}`;
  if (item.mediaType === 'anime') return `Ep ${item.episode} · ${item.audio.toUpperCase()}`;
  return 'Continue watching';
}

export function HomePage() {
  const [movies, setMovies] = useState<MediaItem[]>([]);
  const [series, setSeries] = useState<MediaItem[]>([]);
  const [anime, setAnime] = useState<MediaItem[]>([]);
  const [hlsStreams, setHlsStreams] = useState<HlsStreamItem[]>([]);
  const [capturedHls, setCapturedHls] = useState<BoundMediaHlsRecord[]>(() =>
    listBoundMediaHlsStreams()
  );
  const [history, setHistory] = useState<WatchHistoryEntry[]>([]);
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());
  const [loadingMovies, setLoadingMovies] = useState(true);
  const [loadingSeries, setLoadingSeries] = useState(true);
  const [loadingAnime, setLoadingAnime] = useState(true);

  // Every source loads independently: each shelf appears as soon as its own data arrives,
  // and a slow or failing source can never hold back (or blank) the rest of the page.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const loadShelf = (
      category: 'movie' | 'tv' | 'anime',
      setItems: (items: MediaItem[]) => void,
      setBusy: (busy: boolean) => void
    ) => {
      fetchCatalog({ category, sort: 'trending' }, signal)
        .then((res) => {
          if (!signal.aborted) setItems(res.items.slice(0, 10));
        })
        .catch(() => {})
        .finally(() => {
          if (!signal.aborted) setBusy(false);
        });
    };

    loadShelf('movie', setMovies, setLoadingMovies);
    loadShelf('tv', setSeries, setLoadingSeries);
    loadShelf('anime', setAnime, setLoadingAnime);

    fetchHlsStreams(signal)
      .then((streams) => {
        if (!signal.aborted) setHlsStreams(streams);
      })
      .catch(() => {});

    void Promise.all([listWatchHistory(10), listWatchlist()])
      .then(([hist, wl]) => {
        if (signal.aborted) return;
        setHistory(hist);
        setWatchlistIds(new Set(wl.map((w) => w.id)));
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  const heroPool = [movies[0], movies[1], anime[0], series[0], movies[2]].filter(
    Boolean
  ) as MediaItem[];

  const categoryPills = (
    <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-0.5 hide-scrollbar sm:-mx-6 sm:px-6 [mask-image:linear-gradient(to_right,transparent,black_22px,black_calc(100%-22px),transparent)]">
      <Link
        to="/browse/$category"
        params={{ category: 'movie' }}
        className="hig-pill hig-press inline-flex shrink-0 backdrop-blur-md items-center gap-1.5 rounded-[14px] px-3.5 py-2 text-[13px] font-semibold text-(--c-text)"
      >
        <Film className="h-3.5 w-3.5 text-(--c-accent)" />
        Movies
      </Link>
      <Link
        to="/browse/$category"
        params={{ category: 'tv' }}
        className="hig-pill hig-press inline-flex shrink-0 backdrop-blur-md items-center gap-1.5 rounded-[14px] px-3.5 py-2 text-[13px] font-semibold text-(--c-text)"
      >
        <Tv className="h-3.5 w-3.5 text-[#99f6e4]" />
        Series
      </Link>
      <Link
        to="/browse/$category"
        params={{ category: 'anime' }}
        className="hig-pill hig-press inline-flex shrink-0 backdrop-blur-md items-center gap-1.5 rounded-[14px] px-3.5 py-2 text-[13px] font-semibold text-(--c-text)"
      >
        <Sparkles className="h-3.5 w-3.5 text-(--c-purple)" />
        Anime
      </Link>
      <Link
        to="/hls"
        className="hig-pill hig-press inline-flex shrink-0 backdrop-blur-md items-center gap-1.5 rounded-[14px] px-3.5 py-2 text-[13px] font-semibold text-(--c-text)"
      >
        <Radio className="h-3.5 w-3.5 text-(--c-green)" />
        HLS Studio
      </Link>
    </div>
  );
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
    toast.info('Removed from Continue Watching', item.title);
  };

  return (
    <div className="pb-6 md:pb-12">
      {/* Full-screen hero: artwork fills the viewport, no cards */}
      {heroPool.length > 0 ? (
        <HeroSpotlightCarousel
          items={heroPool}
          watchlistIds={watchlistIds}
          onToggleWatchlist={handleToggleHeroWatchlist}
          topSlot={categoryPills}
        />
      ) : (
        <div className="px-4 pt-4 sm:px-6 md:hidden">{categoryPills}</div>
      )}

      <div className="mx-auto max-w-[1320px] space-y-8 px-4 pt-8 sm:px-6 md:space-y-12 md:pt-12 lg:px-8">

      {/* Continue Watching / Up Next (Wide 16:9 Netflix/Apple TV+ Cards on Mobile · Compact Grid on Desktop) */}
      {history.length > 0 && (
        <section className="hig-shelf space-y-3.5 md:space-y-4">
          <div className="flex items-center justify-between">
            <Link
              to="/library"
              className="group inline-flex items-center gap-1 text-[19px] font-semibold tracking-[-0.02em] text-(--c-text) md:text-[22px]"
            >
              <span>Continue watching</span>
              <ChevronRight className="h-5 w-5 text-(--c-accent)/70 transition-transform group-hover:translate-x-0.5 md:hidden" />
            </Link>
            <Link
              to="/library"
              className="hidden items-center gap-0.5 text-[14px] font-medium text-(--c-accent) hover:text-(--c-accent-soft) hover:underline md:inline-flex"
            >
              See All
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Mobile: Wide 16:9 Horizontal Snap Carousel (Reference Screen 2!) */}
          <div className="-mx-4 flex scroll-px-4 snap-x snap-mandatory sm:-mx-6 sm:scroll-px-6 sm:px-6 gap-3.5 overflow-x-auto px-4 pb-1 hide-scrollbar md:hidden">
            {history.map((item, idx) => {
              const pct =
                item.durationSeconds > 0
                  ? Math.min(100, Math.max(4, Math.round((item.progressSeconds / item.durationSeconds) * 100)))
                  : 18;
              const imgSrc = item.backdropUrl || item.posterUrl;
              return (
                <div
                  key={item.id}
                  style={{ '--hig-idx': idx } as React.CSSProperties}
                  className="hig-stagger-item relative w-[76vw] max-w-[300px] shrink-0 snap-start"
                >
                  <Link
                    to="/watch/$type/$id"
                    params={{ type: item.mediaType, id: item.externalId }}
                    className="hig-press block"
                  >
                    <div className="hig-media relative aspect-[16/9] w-full overflow-hidden rounded-[20px] bg-(--c-surface) ring-1 ring-(--c-line)/[0.16]">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={item.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-(--c-surface) text-(--c-accent)/40">
                          <Play className="h-8 w-8" />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040a12]/95 via-[#061221]/30 to-transparent" />

                      <div className="absolute inset-x-3.5 bottom-3 flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11.5px] font-medium text-(--c-sub)/80">
                            {formatRemainingLabel(item)}
                          </p>
                          <p className="truncate text-[16px] font-bold tracking-[-0.015em] text-(--c-white)">
                            {item.title}
                          </p>
                        </div>
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-(--c-white)/95 text-[#041320] shadow-md">
                          <Play className="ml-0.5 h-4 w-4 fill-current" />
                        </span>
                      </div>
                    </div>

                    {/* Sleek Reference Screen 2 Progress Track Below Card */}
                    <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-(--c-white)/15">
                      <div
                        className="h-full rounded-full bg-white shadow-[0_0_8px_rgba(125,211,252,0.7)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </Link>

                  <button
                    type="button"
                    onClick={() => void handleRemoveHistory(item)}
                    aria-label={`Remove ${item.title}`}
                    className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-(--c-bg)/75 text-(--c-sub)/80 ring-1 ring-(--c-white)/15 backdrop-blur-md"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Desktop: Clean Frosted Up Next Grid */}
          <div className="hidden grid-cols-2 gap-3.5 md:grid lg:grid-cols-4">
            {history.slice(0, 8).map((item, idx) => {
              const pct =
                item.durationSeconds > 0
                  ? Math.min(100, Math.round((item.progressSeconds / item.durationSeconds) * 100))
                  : 0;
              return (
                <div
                  key={item.id}
                  style={{ '--hig-idx': idx } as React.CSSProperties}
                  className="hig-frosted hig-card-contain hig-stagger-item group relative flex items-center gap-3.5 rounded-[16px] p-3 hover:border-(--c-accent)/28"
                >
                  <Link
                    to="/watch/$type/$id"
                    params={{ type: item.mediaType, id: item.externalId }}
                    className="flex min-w-0 flex-1 items-center gap-3.5"
                  >
                    <div className="h-16 w-12 shrink-0 overflow-hidden rounded-[10px] bg-(--c-surface) ring-1 ring-(--c-line)/[0.14]">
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
                        <div className="flex h-full w-full items-center justify-center text-(--c-accent)/35">
                          <Play className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-(--c-text)">{item.title}</p>
                      <p className="mt-0.5 text-[12px] text-(--c-sub)/60">
                        {item.mediaType === 'tv'
                          ? `S${item.season}, E${item.episode}`
                          : item.mediaType === 'anime'
                            ? `Episode ${item.episode} · ${item.audio.toUpperCase()}`
                            : 'Movie'}
                      </p>
                      {pct > 0 && (
                        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-(--c-accent)/[0.16]">
                          <div className="h-full rounded-full bg-[#38bdf8]" style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleRemoveHistory(item)}
                    aria-label="Remove from Up Next"
                    className="rounded-full p-1.5 text-(--c-label)/40 opacity-0 transition hover:bg-(--c-white)/[0.08] hover:text-(--c-red) group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Shelves: Horizontal Snap Rails on Mobile (Reference Screen 2) · 4-Col Grid on Desktop */}
      <MediaShelf
        title="Top trending movies"
        category="movie"
        items={movies}
        loading={loadingMovies}
        watchlistIds={watchlistIds}
      />
      <MediaShelf
        title="Trending TV series"
        category="tv"
        items={series}
        loading={loadingSeries}
        watchlistIds={watchlistIds}
      />
      <MediaShelf
        title="Anime · SUB & DUB"
        category="anime"
        items={anime}
        loading={loadingAnime}
        watchlistIds={watchlistIds}
      />


      {/* Direct HLS.js Shelf — Prioritizes User's Real Captured Streams, Then Studio Samples */}
      {(capturedHls.length > 0 || hlsStreams.length > 0) && (
        <section className="hig-shelf space-y-3.5 md:space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Link
                to="/hls"
                className="group inline-flex items-center gap-1 text-[19px] font-semibold tracking-[-0.02em] text-(--c-text) md:text-[22px]"
              >
                <span>{capturedHls.length > 0 ? 'Your Direct HLS Streams' : 'HLS.js Direct Studio'}</span>
                <ChevronRight className="h-5 w-5 text-(--c-accent)/70 transition-transform group-hover:translate-x-0.5 md:hidden" />
              </Link>
              <p className="hidden text-[13px] text-(--c-sub)/55 md:block">
                Native adaptive playback in hls.js with zero ad iframes
              </p>
            </div>
            <Link
              to="/hls"
              className="hidden items-center gap-0.5 text-[14px] font-medium text-(--c-accent) hover:text-(--c-accent-soft) hover:underline md:inline-flex"
            >
              HLS Studio
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="-mx-4 flex scroll-px-4 snap-x snap-mandatory sm:-mx-6 sm:scroll-px-6 sm:px-6 gap-3 overflow-x-auto px-4 pb-1 hide-scrollbar md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0">
            {capturedHls.length > 0
              ? capturedHls.slice(0, 3).map((rec) => (
                  <Link
                    key={rec.mediaKey}
                    to="/hls"
                    search={{ stream: rec.url, title: rec.title }}
                    className="hig-frosted hig-card-contain hig-press flex w-[76vw] max-w-[300px] shrink-0 snap-start flex-col justify-between rounded-[18px] p-4 hover:border-(--c-accent)/30 md:w-auto md:max-w-none md:p-5"
                  >
                    <div className="space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-(--c-green)">
                        <Radio className="h-3.5 w-3.5" />
                        Captured Stream
                      </span>
                      <h3 className="line-clamp-1 text-[15px] font-semibold text-(--c-white)">{rec.title}</h3>
                      <p className="truncate font-mono text-[11px] text-(--c-sub)/50">{rec.url}</p>
                    </div>
                  </Link>
                ))
              : hlsStreams.map((stream) => (
                  <Link
                    key={stream.id}
                    to="/hls"
                    search={{ stream: stream.streamUrl, title: stream.title }}
                    className="hig-frosted hig-card-contain hig-press flex w-[76vw] max-w-[300px] shrink-0 snap-start flex-col justify-between rounded-[18px] p-4 hover:border-(--c-accent)/30 md:w-auto md:max-w-none md:p-5"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[12px] text-(--c-label)/55">
                        <span className="inline-flex items-center gap-1.5 font-medium text-(--c-green)">
                          <Radio className="h-3.5 w-3.5" />
                          HLS.js Test
                        </span>
                        {stream.durationLabel && <span>{stream.durationLabel}</span>}
                      </div>
                      <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-(--c-white) md:text-[16px]">
                        {stream.title}
                      </h3>
                      <p className="line-clamp-2 text-[12.5px] leading-relaxed text-(--c-label)/60 md:text-[13px]">
                        {stream.description}
                      </p>
                    </div>
                  </Link>
                ))}
          </div>
        </section>
      )}
      </div>
    </div>
  );
}

function MediaShelf({
  title,
  category,
  items,
  loading = false,
  watchlistIds,
}: {
  title: string;
  category: 'movie' | 'tv' | 'anime';
  items: MediaItem[];
  loading?: boolean;
  watchlistIds: Set<string>;
}) {
  if (items.length === 0) {
    if (!loading) return null;
    return (
      <section aria-busy="true" className="hig-shelf space-y-3.5 md:space-y-4">
        <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-(--c-text) md:text-[22px]">
          {title}
        </h2>
        <div className="-mx-4 flex gap-3 overflow-hidden px-4 md:hidden">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[2/3] w-[38vw] max-w-[154px] shrink-0 animate-pulse rounded-[14px] bg-(--c-white)/[0.06]"
            />
          ))}
        </div>
        <div className="hidden grid-cols-4 gap-x-5 gap-y-7 md:grid">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[2/3] animate-pulse rounded-[16px] bg-(--c-white)/[0.06]"
            />
          ))}
        </div>
      </section>
    );
  }
  return (
    <section className="hig-shelf space-y-3.5 md:space-y-4">
      <div className="flex items-center justify-between">
        <Link
          to="/browse/$category"
          params={{ category }}
          className="group inline-flex items-center gap-1 text-[19px] font-semibold tracking-[-0.02em] text-(--c-text) md:text-[22px]"
        >
          <span>{title}</span>
          <ChevronRight className="h-5 w-5 text-(--c-accent)/70 transition-transform group-hover:translate-x-0.5 md:hidden" />
        </Link>
        <Link
          to="/browse/$category"
          params={{ category }}
          className="hidden items-center gap-0.5 text-[14px] font-medium text-(--c-accent) hover:text-(--c-accent-soft) hover:underline md:inline-flex"
        >
          See All
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Mobile: Horizontal Snap Carousel with Peeking Cards (Reference Screen 2!) */}
      <div className="-mx-4 flex scroll-px-4 snap-x snap-mandatory sm:-mx-6 sm:scroll-px-6 sm:px-6 gap-3 overflow-x-auto px-4 pb-1 hide-scrollbar md:hidden">
        {items.map((item, idx) => (
          <div key={item.id} className="w-[38vw] max-w-[154px] shrink-0 snap-start">
            <MediaCard
              item={item}
              bookmarked={watchlistIds.has(item.id)}
              compact
              staggerIndex={idx}
            />
          </div>
        ))}
      </div>

      {/* Desktop: Crisp 4-Column Shelf */}
      <div className="hidden grid-cols-4 gap-x-5 gap-y-7 md:grid">
        {items.slice(0, 8).map((item, idx) => (
          <MediaCard
            key={item.id}
            item={item}
            bookmarked={watchlistIds.has(item.id)}
            staggerIndex={idx}
          />
        ))}
      </div>
    </section>
  );
}
