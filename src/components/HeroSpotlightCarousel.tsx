import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Check, ChevronLeft, ChevronRight, Play, Plus, Star } from 'lucide-react';
import type { MediaItem } from '@shared/types';
import { getPreferences } from '@/lib/storage';

interface HeroSpotlightCarouselProps {
  items: MediaItem[];
  watchlistIds: Set<string>;
  onToggleWatchlist: (item: MediaItem) => Promise<void>;
}

export function HeroSpotlightCarousel({
  items,
  watchlistIds,
  onToggleWatchlist,
}: HeroSpotlightCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const containerRef = useRef<HTMLElement | null>(null);
  const pointerStartXRef = useRef<number | null>(null);
  const pointerStartTimeRef = useRef<number>(0);
  const pointerIdRef = useRef<number | null>(null);
  const dragMovedRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);
  const pendingOffsetRef = useRef<number>(0);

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

  if (count === 0) return null;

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

    const threshold = 64;
    if (dx <= -threshold || (dx < -25 && velocity > 0.35)) {
      goNext();
    } else if (dx >= threshold || (dx > 25 && velocity > 0.35)) {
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

  return (
    <section
      ref={containerRef}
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
      className={`group relative select-none overflow-hidden rounded-[26px] bg-[#081525] ring-1 ring-[#94d8ff]/[0.18] outline-none touch-pan-y ${
        count > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
      }`}
    >
      {/* Draggable Slide Track */}
      <div
        className={`flex ${isDragging ? '' : 'hig-hero-track'}`}
        style={{
          transform: `translate3d(calc(${-safeIndex * 100}% + ${dragOffset}px), 0, 0)`,
        }}
      >
        {items.map((hero, idx) => (
          <div
            key={hero.id}
            className="relative min-h-[380px] w-full shrink-0 overflow-hidden sm:min-h-[450px]"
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
            {/* Opal Blue cinematic scrim */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050b14] via-[#061221]/55 to-[#061221]/18" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050b14]/92 via-[#071628]/45 to-transparent" />

            <div className="relative z-10 flex min-h-[380px] flex-col justify-end gap-5 p-6 sm:min-h-[450px] sm:p-10">
              <div className="max-w-xl space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-[#d4ecff]/85">
                  <span className="rounded-full bg-[#38bdf8]/18 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#7dd3fc] ring-1 ring-[#7dd3fc]/25">
                    {hero.mediaType === 'tv'
                      ? 'Series'
                      : hero.mediaType === 'anime'
                        ? hero.format === 'MOVIE'
                          ? 'Anime Film'
                          : 'Anime · SUB / DUB'
                        : 'Movie'}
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

                <h1 className="text-[32px] font-bold leading-[1.06] tracking-[-0.032em] text-[#f2f9ff] sm:text-[48px]">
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

      {/* Subtle Opal Left / Right Controls */}
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous featured title"
            className="hig-pill absolute left-4 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-[#f0f7ff] opacity-0 transition group-hover:opacity-100 sm:flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next featured title"
            className="hig-pill absolute right-4 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-[#f0f7ff] opacity-0 transition group-hover:opacity-100 sm:flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          {/* Bottom-Right Opal Pagination Pill */}
          <div className="hig-frosted absolute bottom-6 right-6 z-20 flex items-center gap-2 rounded-full px-3 py-2 sm:bottom-10 sm:right-10">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goTo(idx)}
                aria-label={`Show ${item.title}`}
                className={`h-1.5 rounded-full transition-all ${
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
  );
}
