import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Check, ChevronLeft, ChevronRight, Play, Plus, Star } from 'lucide-react';
import type { MediaItem } from '@shared/types';
import { getPreferences } from '@/lib/storage';

interface HeroSpotlightCarouselProps {
  items: MediaItem[];
  watchlistIds: Set<string>;
  onToggleWatchlist: (item: MediaItem) => Promise<void>;
  /** Rendered inside the mobile hero's blurred backdrop (e.g. category pills). */
  topSlot?: React.ReactNode;
}

export function HeroSpotlightCarousel({
  items,
  watchlistIds,
  onToggleWatchlist,
  topSlot,
}: HeroSpotlightCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerStartXRef = useRef<number | null>(null);
  const pointerStartTimeRef = useRef<number>(0);
  const pointerIdRef = useRef<number | null>(null);
  const dragMovedRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);
  const pendingOffsetRef = useRef<number>(0);

  const count = items.length;
  const safeIndex = count > 0 ? ((activeIndex % count) + count) % count : 0;
  const activeHero = items[safeIndex] ?? null;

  const goTo = useCallback(
    (nextIndex: number) => {
      if (count <= 1) return;
      setActiveIndex(((nextIndex % count) + count) % count);
    },
    [count]
  );

  const goNext = useCallback(() => goTo(safeIndex + 1), [goTo, safeIndex]);
  const goPrev = useCallback(() => goTo(safeIndex - 1), [goTo, safeIndex]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Gentle auto-advance (paused on hover, while dragging, or in Performance / Reduced Motion mode)
  useEffect(() => {
    if (count <= 1 || isHovered || isDragging) return;
    const prefs = getPreferences();
    if (!prefs.fluidAnimations || prefs.renderQuality === 'performance') return;

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, 8500);
    return () => clearInterval(timer);
  }, [count, isHovered, isDragging]);

  if (count === 0 || !activeHero) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (count <= 1) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a')) return;

    pointerStartXRef.current = e.clientX;
    pointerStartTimeRef.current = Date.now();
    pointerIdRef.current = e.pointerId;
    dragMovedRef.current = false;
    setIsDragging(true);
    setDragOffset(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!isDragging || pointerStartXRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    if (Math.abs(dx) > 6) {
      dragMovedRef.current = true;
    }
    const width = containerRef.current?.clientWidth || 1000;
    pendingOffsetRef.current = Math.max(-width * 0.45, Math.min(width * 0.45, dx));
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        setDragOffset(pendingOffsetRef.current);
      });
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!isDragging || pointerStartXRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    const elapsed = Math.max(1, Date.now() - pointerStartTimeRef.current);
    const velocity = Math.abs(dx) / elapsed;

    if (pointerIdRef.current !== null) {
      try {
        e.currentTarget.releasePointerCapture(pointerIdRef.current);
      } catch {
        // ignore
      }
    }

    const threshold = 56;
    if (dx <= -threshold || (dx < -22 && velocity > 0.32)) {
      goNext();
    } else if (dx >= threshold || (dx > 22 && velocity > 0.32)) {
      goPrev();
    }

    pointerStartXRef.current = null;
    pointerIdRef.current = null;
    setIsDragging(false);
    setDragOffset(0);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (dragMovedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      dragMovedRef.current = false;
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

  const getTypeLabel = (hero: MediaItem) =>
    hero.mediaType === 'tv'
      ? 'Series'
      : hero.mediaType === 'anime'
        ? hero.format === 'MOVIE'
          ? 'Anime Film'
          : 'Anime · SUB / DUB'
        : 'Movie';

  // Mobile card step width = 76% of viewport + peeking neighbors on left/right (Reference Screen 1!)
  const MOBILE_SLIDE_PCT = 82;

  return (
    <div ref={containerRef} className="relative">
      {/* =====================================================================
       * MOBILE FULL-SCREEN CARD DECK (< 768px)
       * Fills the viewport under the header. The blurred poster backdrop covers the whole
       * section, so the category pills (topSlot) sit inside the glass, and cards swipe like a deck.
       * ===================================================================== */}
      <section
        aria-label="Featured Titles Showcase"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClickCapture={handleClickCapture}
        className="hig-hero-full relative -mx-4 -mt-4 flex flex-col overflow-hidden select-none touch-pan-y sm:-mx-6 md:hidden"
      >
        {(activeHero.posterUrl || activeHero.backdropUrl) && (
          <div aria-hidden="true" className="hig-ambient-glow pointer-events-none absolute inset-0 overflow-hidden">
            <img
              key={activeHero.id}
              src={activeHero.posterUrl ?? activeHero.backdropUrl ?? undefined}
              alt=""
              referrerPolicy="no-referrer"
              className="hig-view-fade h-full w-full scale-125 object-cover opacity-70 blur-[46px] saturate-[1.6]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#050b14]/55 via-[#050b14]/25 to-[#050b14]" />
          </div>
        )}

        {topSlot && <div className="relative z-20 px-4 pt-3 sm:px-6">{topSlot}</div>}

        {/* Swipeable card track */}
        <div className="relative z-10 min-h-0 flex-1 py-3">
          <div
            className={`flex h-full items-center ${isDragging ? '' : 'hig-hero-track'}`}
            style={{
              paddingLeft: `${(100 - MOBILE_SLIDE_PCT) / 2}%`,
              paddingRight: `${(100 - MOBILE_SLIDE_PCT) / 2}%`,
              transform: `translate3d(calc(${-safeIndex * MOBILE_SLIDE_PCT}% + ${dragOffset}px), 0, 0)`,
            }}
          >
            {items.map((hero, idx) => {
              const isActive = idx === safeIndex;
              const distance = idx - safeIndex;
              const depth = Math.min(Math.abs(distance), 2);
              const posterSrc = hero.posterUrl ?? hero.backdropUrl;
              return (
                <div
                  key={hero.id}
                  style={{ width: `${MOBILE_SLIDE_PCT}%` }}
                  className="h-full max-h-[680px] shrink-0 px-2"
                >
                  <div
                    onClick={() => {
                      if (!isActive) goTo(idx);
                    }}
                    style={{
                      transform: isActive
                        ? 'scale(1) rotate(0deg)'
                        : `scale(${1 - depth * 0.07}) rotate(${Math.sign(distance) * 2.2}deg) translateY(${depth * 6}px)`,
                    }}
                    className={`hig-hero-card-scale relative h-full w-full overflow-hidden rounded-[30px] bg-[#081525] shadow-[0_28px_56px_rgba(2,8,20,0.75)] ring-1 ${
                      isActive ? 'opacity-100 ring-[#94d8ff]/30' : 'opacity-60 ring-white/10'
                    }`}
                  >
                    {posterSrc && (
                      <img
                        src={posterSrc}
                        alt={hero.title}
                        loading={idx <= 1 || isActive ? 'eager' : 'lazy'}
                        decoding="async"
                        draggable={false}
                        referrerPolicy="no-referrer"
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                      />
                    )}

                    {/* Cinematic scrims + liquid-glass rim light */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040912] via-[#050c18]/50 to-transparent" />
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#040912]/55 to-transparent" />
                    <div className="pointer-events-none absolute inset-0 rounded-[30px] bg-gradient-to-br from-white/[0.2] via-transparent to-transparent opacity-60 [mask-image:linear-gradient(160deg,black,transparent_32%)]" />

                    <div className="absolute inset-x-4 top-4 flex items-center justify-between">
                      <span className="rounded-full bg-[#061222]/70 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#bae6fd] ring-1 ring-[#7dd3fc]/25 backdrop-blur-md">
                        {getTypeLabel(hero)}
                      </span>
                      {hero.rating && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#061222]/70 px-2.5 py-1 text-[11px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-md">
                          <Star className="h-3 w-3 fill-current text-[#fbbf24]" />
                          {hero.rating.toFixed(1)}
                        </span>
                      )}
                    </div>

                    <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2.5 px-5 pb-5 text-center">
                      <h1 className="line-clamp-2 text-[26px] font-bold leading-[1.08] tracking-[-0.025em] text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
                        {hero.title}
                      </h1>
                      <p className="text-[12px] font-medium text-[#d4ecff]/78">
                        {hero.releaseYear ?? ''}
                        {hero.genres.length > 0
                          ? `${hero.releaseYear ? ' · ' : ''}${hero.genres.slice(0, 2).join(' · ')}`
                          : ''}
                      </p>
                      {isActive && hero.overview && (
                        <p className="hig-view-fade line-clamp-2 max-w-[28ch] text-[12.5px] leading-snug text-[#d4ecff]/65">
                          {hero.overview}
                        </p>
                      )}

                      <div className="mt-1 flex w-full items-center justify-center gap-2.5">
                        <Link
                          to="/watch/$type/$id"
                          params={{ type: hero.mediaType, id: hero.externalId }}
                          draggable={false}
                          className="hig-btn-opal hig-press inline-flex h-11 max-w-[190px] flex-1 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          Play Now
                        </Link>

                        <button
                          type="button"
                          onClick={() => void onToggleWatchlist(hero)}
                          aria-label={watchlistIds.has(hero.id) ? 'Remove from Up Next' : 'Add to Up Next'}
                          className={`hig-pill hig-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full backdrop-blur-md ${
                            watchlistIds.has(hero.id) ? 'text-[#5ee07d]' : 'text-white'
                          }`}
                        >
                          {watchlistIds.has(hero.id) ? (
                            <Check className="h-4.5 w-4.5" />
                          ) : (
                            <Plus className="h-4.5 w-4.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Pagination dots (bottom padding keeps clear of the dock) */}
        {count > 1 && (
          <div className="relative z-10 flex items-center justify-center gap-1.5 pb-[calc(84px+env(safe-area-inset-bottom))] pt-1">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goTo(idx)}
                aria-label={`Show ${item.title}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === safeIndex ? 'w-5 bg-[#7dd3fc]' : 'w-1.5 bg-[#bae6fd]/30'
                }`}
              />
            ))}
          </div>
        )}
      </section>

      {/* =====================================================================
       * DESKTOP / TABLET WIDESCREEN APPLE TV+ CAROUSEL (>= 768px)
       * ===================================================================== */}
      <section
        tabIndex={0}
        aria-label="Featured Titles Carousel"
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClickCapture={handleClickCapture}
        className={`group relative hidden select-none overflow-hidden rounded-[26px] bg-[#081525] ring-1 ring-[#94d8ff]/[0.18] outline-none touch-pan-y md:block ${
          count > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        <div
          className={`flex ${isDragging ? '' : 'hig-hero-track'}`}
          style={{
            transform: `translate3d(calc(${-safeIndex * 100}% + ${dragOffset}px), 0, 0)`,
          }}
        >
          {items.map((hero, idx) => (
            <div
              key={hero.id}
              className="relative min-h-[450px] w-full shrink-0 overflow-hidden"
            >
              {hero.backdropUrl && (
                <img
                  src={hero.backdropUrl}
                  alt={hero.title}
                  loading={idx === safeIndex ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-70"
                />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050b14] via-[#061221]/55 to-[#061221]/18" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050b14]/92 via-[#071628]/45 to-transparent" />

              <div className="relative z-10 flex min-h-[450px] flex-col justify-end gap-5 p-10">
                <div className="max-w-xl space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-[#d4ecff]/85">
                    <span className="rounded-full bg-[#38bdf8]/18 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#7dd3fc] ring-1 ring-[#7dd3fc]/25">
                      {getTypeLabel(hero)}
                    </span>
                    {hero.releaseYear && (
                      <>
                        <span className="text-[#94d8ff]/35">·</span>
                        <span>{hero.releaseYear}</span>
                      </>
                    )}
                    {hero.rating && (
                      <>
                        <span className="text-[#94d8ff]/35">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Star className="h-3.5 w-3.5 fill-current text-[#fbbf24]" />
                          {hero.rating.toFixed(1)}
                        </span>
                      </>
                    )}
                  </div>

                  <h1 className="text-[44px] font-bold leading-[1.06] tracking-[-0.032em] text-[#f2f9ff] lg:text-[48px]">
                    {hero.title}
                  </h1>

                  <p className="line-clamp-3 text-[15px] leading-relaxed text-[#cfe7fc]/78">
                    {hero.overview}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pb-1">
                  <Link
                    to="/watch/$type/$id"
                    params={{ type: hero.mediaType, id: hero.externalId }}
                    draggable={false}
                    className="hig-btn-opal inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14px] font-semibold"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Play Now
                  </Link>

                  <button
                    type="button"
                    onClick={() => void onToggleWatchlist(hero)}
                    className="hig-pill inline-flex h-11 items-center gap-2 rounded-full px-5 text-[14px] font-medium text-[#f0f7ff]"
                  >
                    {watchlistIds.has(hero.id) ? (
                      <>
                        <Check className="h-4 w-4 text-[#30d158]" />
                        In Up Next
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4 text-[#7dd3fc]" />
                        Add to Up Next
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous featured title"
              className="hig-pill absolute left-4 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-[#f0f7ff] opacity-0 transition group-hover:opacity-100"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next featured title"
              className="hig-pill absolute right-4 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-[#f0f7ff] opacity-0 transition group-hover:opacity-100"
            >
              <ChevronRight className="h-5 w-5" />
            </button>

            <div className="hig-frosted absolute bottom-10 right-10 z-20 flex items-center gap-2 rounded-full px-3 py-2">
              {items.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={`Show ${item.title}`}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    idx === safeIndex
                      ? 'w-6 bg-[#7dd3fc]'
                      : 'w-1.5 bg-[#bae6fd]/35 hover:bg-[#bae6fd]/65'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
