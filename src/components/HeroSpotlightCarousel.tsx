import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Check, ChevronLeft, ChevronRight, Info, Play, Plus, Star } from 'lucide-react';
import type { MediaItem } from '@shared/types';
import { sharpenPoster } from '@/lib/images';
import { getPreferences } from '@/lib/storage';

interface HeroSpotlightCarouselProps {
  items: MediaItem[];
  watchlistIds: Set<string>;
  onToggleWatchlist: (item: MediaItem) => Promise<void>;
  /** Rendered over the artwork on phones (e.g. category pills). */
  topSlot?: React.ReactNode;
}

const SWIPE_DISTANCE = 56;
const SWIPE_FLICK_DISTANCE = 22;
const SWIPE_FLICK_VELOCITY = 0.32;
const AUTO_ADVANCE_MS = 8500;

function getTypeLabel(hero: MediaItem): string {
  if (hero.mediaType === 'tv') return 'Series';
  if (hero.mediaType === 'anime') return hero.format === 'MOVIE' ? 'Anime Film' : 'Anime';
  return 'Movie';
}

/** Full-bleed artwork for one slide. Landscape viewports get the backdrop, portrait ones the poster. */
const HeroArtwork = memo(function HeroArtwork({
  hero,
  active,
}: {
  hero: MediaItem;
  active: boolean;
}) {
  const wide = hero.backdropUrl ?? hero.posterUrl;
  const tall = sharpenPoster(hero.posterUrl) ?? hero.backdropUrl ?? undefined;
  if (!wide && !tall) return null;
  return (
    <picture>
      {wide && <source media="(min-aspect-ratio: 1/1)" srcSet={wide} />}
      <img
        src={tall}
        alt=""
        decoding="async"
        fetchPriority={active ? 'high' : 'low'}
        draggable={false}
        referrerPolicy="no-referrer"
        className={`hig-hero-art pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_22%] ${
          active ? 'hig-hero-art-active' : ''
        }`}
      />
    </picture>
  );
});

export function HeroSpotlightCarousel({
  items,
  watchlistIds,
  onToggleWatchlist,
  topSlot,
}: HeroSpotlightCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [inView, setInView] = useState(true);
  const sectionRef = useRef<HTMLElement | null>(null);

  const pointerStartXRef = useRef<number | null>(null);
  const pointerStartTimeRef = useRef<number>(0);
  const dragMovedRef = useRef<boolean>(false);

  const count = items.length;
  const safeIndex = count > 0 ? ((activeIndex % count) + count) % count : 0;

  const goTo = useCallback(
    (nextIndex: number) => {
      if (count <= 1) return;
      setActiveIndex(((nextIndex % count) + count) % count);
    },
    [count]
  );

  const goNext = useCallback(() => goTo(safeIndex + 1), [goTo, safeIndex]);
  const goPrev = useCallback(() => goTo(safeIndex - 1), [goTo, safeIndex]);

  // Off-screen heroes stop cross-fading and re-rendering while the user scrolls the shelves below.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), {
      threshold: 0.2,
    });
    io.observe(el);
    return () => io.disconnect();
  }, [count]);

  useEffect(() => {
    if (count <= 1 || isHovered || isDragging || !inView) return;
    const prefs = getPreferences();
    if (!prefs.fluidAnimations || prefs.renderQuality === 'performance') return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setActiveIndex((prev) => (prev + 1) % count);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [count, isHovered, isDragging, inView, safeIndex]);

  if (count === 0) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (count <= 1 || e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    pointerStartXRef.current = e.clientX;
    pointerStartTimeRef.current = performance.now();
    dragMovedRef.current = false;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (pointerStartXRef.current === null) return;
    if (Math.abs(e.clientX - pointerStartXRef.current) > 6) dragMovedRef.current = true;
  };

  const finishDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (pointerStartXRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    const elapsed = Math.max(1, performance.now() - pointerStartTimeRef.current);
    const velocity = Math.abs(dx) / elapsed;
    pointerStartXRef.current = null;
    setIsDragging(false);

    if (dx <= -SWIPE_DISTANCE || (dx < -SWIPE_FLICK_DISTANCE && velocity > SWIPE_FLICK_VELOCITY)) {
      goNext();
    } else if (dx >= SWIPE_DISTANCE || (dx > SWIPE_FLICK_DISTANCE && velocity > SWIPE_FLICK_VELOCITY)) {
      goPrev();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    }
  };

  const nearIndexes = new Set([safeIndex, (safeIndex + 1) % count, (safeIndex - 1 + count) % count]);

  return (
    <section
      ref={sectionRef}
      tabIndex={0}
      aria-roledescription="carousel"
      aria-label="Featured titles"
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onClickCapture={(e) => {
        if (dragMovedRef.current) {
          e.preventDefault();
          e.stopPropagation();
          dragMovedRef.current = false;
        }
      }}
      className="group hig-media hig-hero-screen relative isolate select-none overflow-hidden bg-(--c-bg) outline-none touch-pan-y"
    >
      {items.map((hero, idx) => {
        const active = idx === safeIndex;
        return (
          <div
            key={hero.id}
            aria-hidden={!active}
            className={`hig-hero-slide absolute inset-0 ${active ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
          >
            {nearIndexes.has(idx) && <HeroArtwork hero={hero} active={active} />}
          </div>
        );
      })}

      {/* Scrims keep text legible on any artwork */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-(--c-bg) via-(--c-bg)/45 to-(--c-bg)/10" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-(--c-bg)/70 to-transparent" />
      <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-(--c-bg)/85 via-(--c-bg)/25 to-transparent landscape:block" />

      {topSlot && <div className="absolute inset-x-0 top-0 z-20 px-4 pt-3 sm:px-6 md:hidden">{topSlot}</div>}

      {items.map((hero, idx) => {
        if (idx !== safeIndex) return null;
        const inWatchlist = watchlistIds.has(hero.id);
        return (
          <div
            key={hero.id}
            className="hig-view-fade absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-3 px-5 pb-[calc(92px+env(safe-area-inset-bottom))] text-center md:items-start md:px-10 md:pb-16 md:text-left side:px-14 side:pb-20 lg:px-14"
          >
            <div className="flex flex-wrap items-center justify-center gap-2 text-[12px] font-medium text-(--c-sub)/85 md:justify-start">
              <span className="rounded-full bg-(--c-white)/[0.14] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-(--c-white) backdrop-blur-sm">
                {getTypeLabel(hero)}
              </span>
              {hero.releaseYear && <span>{hero.releaseYear}</span>}
              {hero.genres.length > 0 && (
                <span className="text-(--c-sub)/70">{hero.genres.slice(0, 2).join(' · ')}</span>
              )}
              {hero.rating ? (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 fill-current text-[#fbbf24]" />
                  {hero.rating.toFixed(1)}
                </span>
              ) : null}
            </div>

            <h1 className="line-clamp-2 max-w-[18ch] pb-1 text-[34px] font-bold leading-[1.1] tracking-[-0.03em] text-(--c-white) drop-shadow-[0_2px_16px_rgba(0,0,0,0.6)] md:max-w-[22ch] md:text-[48px] lg:text-[60px]">
              {hero.title}
            </h1>

            {hero.overview && (
              <p className="line-clamp-2 max-w-[34ch] text-[13.5px] leading-snug text-(--c-sub)/75 md:line-clamp-3 md:max-w-xl md:text-[15.5px] md:leading-relaxed">
                {hero.overview}
              </p>
            )}

            <div className="mt-1 flex items-center gap-2.5">
              <Link
                to="/watch/$type/$id"
                params={{ type: hero.mediaType, id: hero.externalId }}
                search={{ play: 1 }}
                draggable={false}
                className="hig-btn-opal hig-press inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold"
              >
                <Play className="h-4 w-4 fill-current" />
                Watch Now
              </Link>

              <Link
                to="/watch/$type/$id"
                params={{ type: hero.mediaType, id: hero.externalId }}
                draggable={false}
                aria-label={`More about ${hero.title}`}
                className="hig-pill hig-press inline-flex h-12 w-12 shrink-0 items-center justify-center gap-2 rounded-full text-[14px] font-medium text-(--c-white) md:w-auto md:px-5"
              >
                <Info className="h-4 w-4" />
                <span className="hidden md:inline">Details</span>
              </Link>

              <button
                type="button"
                onClick={() => void onToggleWatchlist(hero)}
                aria-label={inWatchlist ? 'Remove from Up Next' : 'Add to Up Next'}
                className={`hig-pill hig-press flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                  inWatchlist ? 'text-(--c-green)' : 'text-(--c-white)'
                }`}
              >
                {inWatchlist ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
              </button>
            </div>
          </div>
        );
      })}

      {count > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous featured title"
            className="hig-pill absolute left-5 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-(--c-white) opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 md:[@media(hover:hover)]:flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next featured title"
            className="hig-pill absolute right-5 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-(--c-white) opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 md:[@media(hover:hover)]:flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div className="absolute inset-x-0 bottom-[calc(66px+env(safe-area-inset-bottom))] z-20 flex items-center justify-center gap-1.5 md:inset-x-auto md:bottom-16 md:right-10 side:bottom-20 side:right-14">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goTo(idx)}
                aria-label={`Show ${item.title}`}
                aria-current={idx === safeIndex}
                className={`h-1.5 rounded-full transition-[width,background-color] duration-500 ease-[var(--hig-sheet)] ${
                  idx === safeIndex ? 'w-6 bg-white' : 'w-1.5 bg-(--c-white)/35 hover:bg-(--c-white)/60'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
