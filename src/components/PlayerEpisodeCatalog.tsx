import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { liveQuery } from 'dexie';
import { Clapperboard, Play, X } from 'lucide-react';
import type { MediaDetail } from '@shared/types';
import { fetchMediaDetail } from '@/lib/api';
import { EPISODES_PER_PAGE, episodeKey, filterEpisodes, paginateEpisodes, sortEpisodes, type EpisodeOrder } from '@/lib/episodes';
import { listEpisodePlayback, type EpisodePlaybackEntry } from '@/lib/storage';
import { EpisodeBookmarkButton } from './EpisodeBookmarkButton';
import { EpisodeOrderSelect } from './EpisodeOrderSelect';
import { EpisodePagination } from './EpisodePagination';
import { EpisodeSearch } from './EpisodeSearch';

interface PlayerEpisodeCatalogProps {
  id: string;
  media: MediaDetail;
  routeId: string;
  season: number;
  episode: number;
  open: boolean;
  order: EpisodeOrder;
  onOrderChange: (order: EpisodeOrder) => void;
  savedEpisodeKeys: ReadonlySet<string>;
  onClose: () => void;
  onClosed: () => void;
  onSelect: (season: number, episode: number, detail: MediaDetail, position?: EpisodePlaybackEntry) => void;
}

function formatPosition(seconds: number): string {
  const wholeSeconds = Math.floor(seconds);
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor(wholeSeconds / 60) % 60;
  const remainder = String(wholeSeconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
}

function EpisodeThumbnail({ still, backdrop, poster }: {
  still?: string | null;
  backdrop: string | null;
  poster: string | null;
}) {
  const images = [...new Set([still, backdrop, poster].filter((url): url is string => Boolean(url)))];
  return (
    <span className="relative grid aspect-video w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/[0.07] @min-[640px]:w-24">
      <Clapperboard aria-hidden="true" className="size-5 text-(--c-label)/55" />
      {images[0] && (
        <img
          src={images[0]}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover"
          onError={({ currentTarget }) => {
            const fallback = images[images.indexOf(currentTarget.getAttribute('src') ?? '') + 1];
            if (fallback) currentTarget.src = fallback;
            else currentTarget.hidden = true;
          }}
        />
      )}
    </span>
  );
}

export function PlayerEpisodeCatalog({
  id,
  media,
  routeId,
  season,
  episode,
  open,
  order,
  onOrderChange,
  savedEpisodeKeys,
  onClose,
  onClosed,
  onSelect,
}: PlayerEpisodeCatalogProps) {
  const headingId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [browsedSeason, setBrowsedSeason] = useState(season);
  const [search, setSearch] = useState('');
  const [requestedPage, setRequestedPage] = useState<number | null>(null);
  const [seasons, setSeasons] = useState<Record<number, MediaDetail>>({});
  const [failedSeason, setFailedSeason] = useState<number | null>(null);
  const [playback, setPlayback] = useState<{
    season: number;
    positions: Map<number, EpisodePlaybackEntry>;
  } | null>(null);
  const browsedDetail = browsedSeason === season ? media : seasons[browsedSeason];
  const failed = failedSeason === browsedSeason;
  const positions = playback?.season === browsedSeason ? playback.positions : undefined;
  const results = browsedDetail ? sortEpisodes(filterEpisodes(browsedDetail.episodes, search), order) : [];
  const searching = Boolean(search.trim());
  const currentIndex = !searching && browsedSeason === season
    ? results.findIndex((item) => item.episodeNumber === episode)
    : -1;
  const initialPage = Math.floor(Math.max(0, currentIndex) / EPISODES_PER_PAGE) + 1;
  const { page, pageCount, items } = paginateEpisodes(results, requestedPage ?? initialPage);

  useEffect(() => {
    if (open) {
      closeRef.current?.focus({ preventScroll: true });
      return;
    }
    const [slide] = panelRef.current?.getAnimations?.() ?? [];
    if (!slide) {
      onClosed();
      return;
    }
    let closing = true;
    const finish = () => {
      if (closing) onClosed();
    };
    void slide.finished.then(finish, finish);
    return () => {
      closing = false;
    };
  }, [open, onClosed]);

  useEffect(() => {
    const list = listRef.current;
    const current = requestedPage === null && !searching ? currentRef.current : null;
    if (!list) return;
    list.scrollTop = current ? Math.max(0, current.offsetTop + current.offsetHeight - list.clientHeight) : 0;
  }, [browsedSeason, order, page, requestedPage, search, searching]);

  useEffect(() => {
    const subscription = liveQuery(() => listEpisodePlayback(media.id, browsedSeason)).subscribe({
      next: (entries) => setPlayback({
        season: browsedSeason,
        positions: new Map(entries.map((entry) => [entry.episode, entry])),
      }),
      error: () => setPlayback(null),
    });
    return () => subscription.unsubscribe();
  }, [media.id, browsedSeason]);

  useEffect(() => {
    if (browsedDetail || failed) return;
    const controller = new AbortController();
    fetchMediaDetail(media.mediaType, routeId, browsedSeason, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) {
          setSeasons((previous) => ({ ...previous, [browsedSeason]: detail }));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedSeason(browsedSeason);
      });
    return () => controller.abort();
  }, [browsedDetail, browsedSeason, failed, media.mediaType, routeId]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    if (event.key === 'Tab') {
      const controls = event.currentTarget.querySelectorAll<HTMLElement>('button, input, select');
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div
      data-open={open}
      inert={!open}
      className="hig-episode-catalog @container absolute inset-x-0 top-0 z-40 h-[var(--pp-vh,100dvh)] overflow-clip data-[open=false]:pointer-events-none"
    >
      <div
        className="flex h-full items-end justify-end @min-[640px]:items-stretch"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <section
          ref={panelRef}
          id={id}
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
          onKeyDown={onKeyDown}
          className="hig-episode-catalog-panel flex max-h-[85%] w-full flex-col overflow-hidden rounded-t-[24px] border border-white/10 bg-(--c-ink) pb-[env(safe-area-inset-bottom)] text-(--c-white) shadow-2xl @min-[640px]:max-h-full @min-[640px]:w-[min(25rem,50%)] @min-[640px]:rounded-none @min-[640px]:pr-[env(safe-area-inset-right)] @min-[640px]:pt-[env(safe-area-inset-top)] @min-[640px]:[--episode-slide:translateX(100%)]"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3">
            <div className="min-w-0">
              <h2 id={headingId} className="text-[16px] font-semibold">Episodes</h2>
              <p className="truncate text-[13px] text-(--c-label)/70">{media.title}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <EpisodeOrderSelect
                value={order}
                onChange={(nextOrder) => {
                  setRequestedPage(1);
                  onOrderChange(nextOrder);
                }}
              />
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Close episodes"
                className="hig-pill hig-press grid size-11 shrink-0 place-items-center rounded-full"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          </div>
          <div className="mx-4 mt-3 flex shrink-0 items-center gap-2">
            <div className="min-w-0 flex-1">
              <EpisodeSearch
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setRequestedPage(null);
                }}
              />
            </div>
            {media.mediaType === 'tv' && media.seasons.length > 1 && (
              <select
                value={browsedSeason}
                aria-label="Season"
                onChange={(event) => {
                  setBrowsedSeason(Number(event.target.value));
                  setRequestedPage(null);
                }}
                className="hig-input h-11 w-[clamp(5.75rem,30%,7.5rem)] shrink-0 rounded-[10px] px-2 text-[13px]"
              >
                {media.seasons.map((item) => (
                  <option key={item.seasonNumber} value={item.seasonNumber} className="bg-(--c-ink)">
                    {item.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <p aria-live="polite" className="sr-only">
            {searching && browsedDetail ? `${results.length} matching episodes` : ''}
          </p>
          <div
            ref={listRef}
            className="relative mt-2 min-h-0 touch-pan-y overflow-y-auto overscroll-contain px-3 pb-3"
          >
            {browsedDetail ? (
              results.length ? (
                <ul key={browsedSeason} className="space-y-1">
                  {items.map((item) => {
                    const current = browsedSeason === season && item.episodeNumber === episode;
                    const position = positions?.get(item.episodeNumber);
                    return (
                      <li key={item.episodeNumber} className="flex min-w-0 items-center">
                        <button
                          ref={current ? currentRef : undefined}
                          type="button"
                          aria-current={current ? 'true' : undefined}
                          onClick={() => onSelect(browsedSeason, item.episodeNumber, browsedDetail, position)}
                          className={`flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-[12px] border px-2 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--c-accent) ${
                            current ? 'border-(--c-primary)/30 bg-(--c-primary)/15' : 'border-transparent hover:bg-white/[0.08]'
                          }`}
                        >
                          <EpisodeThumbnail
                            still={item.stillUrl}
                            backdrop={browsedDetail.backdropUrl}
                            poster={browsedDetail.posterUrl}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-baseline gap-1.5">
                              <span className="shrink-0 text-[12px] tabular-nums text-(--c-label)/75">
                                E{item.episodeNumber}
                              </span>
                              <span className="truncate text-[14px] font-medium" title={item.title}>
                                {item.title || `Episode ${item.episodeNumber}`}
                              </span>
                            </span>
                            {position && (
                              <span className="block text-[12px] tabular-nums text-(--c-label)/75">
                                Last position {formatPosition(position.progressSeconds)}
                              </span>
                            )}
                            {current && <span className="block text-[12px] text-(--c-accent)">Now playing</span>}
                          </span>
                          {!current && <Play aria-hidden="true" className="size-4 shrink-0 text-(--c-label)/70" />}
                        </button>
                        <EpisodeBookmarkButton
                          media={browsedDetail}
                          routeId={routeId}
                          item={item}
                          season={browsedSeason}
                          saved={savedEpisodeKeys.has(episodeKey(browsedSeason, item.episodeNumber))}
                        />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-2 py-4 text-[14px] text-(--c-label)/75">
                  {searching ? 'No episodes match your search.' : 'No episodes are available.'}
                </p>
              )
            ) : failed ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-3">
                <p role="status" className="text-[14px] text-(--c-label)/75">Could not load this season.</p>
                <button
                  type="button"
                  onClick={() => {
                    closeRef.current?.focus({ preventScroll: true });
                    setFailedSeason(null);
                  }}
                  className="hig-pill hig-press min-h-11 rounded-full px-4 text-[13px] font-semibold"
                >
                  Retry
                </button>
              </div>
            ) : (
              <p role="status" className="px-2 py-4 text-[14px] text-(--c-label)/75">Loading episodes…</p>
            )}
          </div>
          {pageCount > 1 && (
            <div className="shrink-0 border-t border-white/10 px-3 py-2">
              <EpisodePagination page={page} pageCount={pageCount} onPageChange={setRequestedPage} />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
