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

  // Gentle auto-advance (paused on hover, while dragging, or when Fluid Animations are off)
  useEffect(() => {
    if (count <= 1 || isHovered || isDragging) return;
    if (!getPreferences().fluidAnimations) return;

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, 8500);
    return () => clearInterval(timer);
  }, [count, isHovered, isDragging]);

  if (count === 0) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (count <= 1) return;
    // Ignore drags starting directly on interactive buttons/links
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
    const clamped = Math.max(-width * 0.45, Math.min(width * 0.45, dx));
    setDragOffset(clamped);
  };

  const finishDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!isDragging || pointerStartXRef.current === null) return;
    const dx = e.clientX - pointerStartXRef.current;
    const elapsed = Math.max(1, Date.now() - pointerStartTimeRef.current);
    const velocity = Math.abs(dx) / elapsed; // px per ms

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
      className={`group relative select-none overflow-hidden rounded-[24px] bg-[#111113] ring-1 ring-white/[0.1] outline-none touch-pan-y ${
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
        {items.map((hero) => (
          <div
            key={hero.id}
            className="relative min-h-[380px] w-full shrink-0 overflow-hidden sm:min-h-[440px]"
          >
            {hero.backdropUrl && (
              <img
                src={hero.backdropUrl}
                alt={hero.title}
                draggable={false}
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-65"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/15" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />

            <div className="relative z-10 flex min-h-[380px] flex-col justify-end gap-5 p-6 sm:min-h-[440px] sm:p-10">
              <div className="max-w-xl space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-[#ebebf5]/80">
                  <span className="uppercase tracking-[0.08em] text-[#ebebf5]/70">
                    {hero.mediaType === 'tv'
                      ? 'Series'
                      : hero.mediaType === 'anime'
                        ? 'Anime · SUB / DUB'
                        : 'Movie'}
                  </span>
                  {hero.releaseYear && (
                    <>
                      <span className="text-white/30">·</span>
                      <span>{hero.releaseYear}</span>
                    </>
                  )}
                  {hero.rating && (
                    <>
                      <span className="text-white/30">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-3.5 w-3.5 fill-current text-[#ff9f0a]" />
                        {hero.rating.toFixed(1)}
                      </span>
                    </>
                  )}
                </div>

                <h1 className="text-[32px] font-bold leading-[1.08] tracking-[-0.03em] text-white sm:text-[48px]">
                  {hero.title}
                </h1>

                <p className="line-clamp-3 text-[15px] leading-relaxed text-[#ebebf5]/75">
                  {hero.overview}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pb-1">
                <Link
                  to="/watch/$type/$id"
                  params={{ type: hero.mediaType, id: hero.externalId }}
                  draggable={false}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[14px] font-semibold text-black transition hover:bg-white/90"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Play
                </Link>

                <button
                  type="button"
                  onClick={() => void onToggleWatchlist(hero)}
                  className="hig-pill inline-flex h-11 items-center gap-2 rounded-full px-5 text-[14px] font-medium text-white transition"
                >
                  {watchlistIds.has(hero.id) ? (
                    <>
                      <Check className="h-4 w-4 text-[#30d158]" />
                      In Up Next
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      Add to Up Next
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Subtle Frosted Left / Right Controls (appear on hover) */}
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous featured title"
            className="hig-pill absolute left-4 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-white opacity-0 transition group-hover:opacity-100 sm:flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next featured title"
            className="hig-pill absolute right-4 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-white opacity-0 transition group-hover:opacity-100 sm:flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          {/* Bottom-Right Frosted Pagination Pill */}
          <div className="hig-frosted absolute bottom-6 right-6 z-20 flex items-center gap-2 rounded-full px-3 py-2 sm:bottom-10 sm:right-10">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goTo(idx)}
                aria-label={`Show ${item.title}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === safeIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/35 hover:bg-white/60'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
