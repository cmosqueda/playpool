import { memo, useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Bookmark, BookmarkCheck, Film, Play, Star } from 'lucide-react';
import type { MediaItem } from '@shared/types';
import { toggleWatchlist } from '@/lib/storage';
import { toast } from '@/lib/toast';

interface MediaCardProps {
  item: MediaItem;
  bookmarked?: boolean;
  onBookmarkToggle?: (id: string, isNowSaved: boolean) => void;
  compact?: boolean;
  staggerIndex?: number;
  subtitleOverride?: string;
}

export const MediaCard = memo(function MediaCard({
  item,
  bookmarked = false,
  onBookmarkToggle,
  compact = false,
  staggerIndex,
  subtitleOverride,
}: MediaCardProps) {
  const [imgError, setImgError] = useState(false);
  const [saved, setSaved] = useState(bookmarked);

  useEffect(() => {
    setSaved(bookmarked);
  }, [bookmarked]);

  const isAnimeMovie = item.mediaType === 'anime' && item.format === 'MOVIE';
  const typeLabel =
    item.mediaType === 'anime'
      ? isAnimeMovie
        ? 'Anime Film'
        : 'Anime'
      : item.mediaType === 'tv'
        ? 'Series'
        : 'Movie';

  const handleBookmark = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const nowSaved = await toggleWatchlist(item);
    setSaved(nowSaved);
    onBookmarkToggle?.(item.id, nowSaved);
    if (nowSaved) {
      toast.success('Bookmarked', item.title);
    } else {
      toast.info('Removed Bookmark', item.title);
    }
  };

  return (
    <Link
      to="/watch/$type/$id"
      params={{ type: item.mediaType, id: item.externalId }}
      style={
        typeof staggerIndex === 'number'
          ? ({ '--hig-idx': staggerIndex } as React.CSSProperties)
          : undefined
      }
      className={`hig-card-contain group flex flex-col outline-none ${
        compact ? 'gap-1.5' : 'gap-2.5'
      } ${typeof staggerIndex === 'number' ? 'hig-stagger-item' : ''}`}
    >
      {/* Apple HIG Opal Poster Tile — compositor-only spring lift + tactile press recoil */}
      <div
        className={`hig-media hig-card-tile relative aspect-[2/3] w-full overflow-hidden bg-(--c-surface) ring-1 ring-(--c-line)/[0.14] ${
          compact ? 'rounded-[14px]' : 'rounded-[16px]'
        }`}
      >
        {item.posterUrl && !imgError ? (
          <img
            src={item.posterUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-90"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-(--c-surface) p-3 text-center">
            <Film className="h-7 w-7 text-(--c-accent)/30" />
            <span className="line-clamp-3 text-[11px] font-medium text-(--c-sub)/55">
              {item.title}
            </span>
          </div>
        )}

        {/* Lightweight matte opal badges */}
        {item.mediaType === 'anime' && (isAnimeMovie || item.hasDub) && (
          <span
            className={`absolute left-1.5 top-1.5 rounded-full bg-(--c-ink)/85 font-semibold tracking-wide text-(--c-accent-soft) ring-1 ring-(--c-accent)/25 ${
              compact ? 'px-1.5 py-0.5 text-[9px]' : 'left-2 top-2 px-2 py-0.5 text-[10px]'
            }`}
          >
            {isAnimeMovie ? 'FILM' : 'SUB · DUB'}
          </span>
        )}

        {/* Bookmark button */}
        <button
          type="button"
          onClick={handleBookmark}
          aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
          className={`hig-press absolute right-1.5 top-1.5 flex items-center justify-center rounded-full transition sm:right-2 sm:top-2 ${
            compact ? 'h-7 w-7' : 'h-8 w-8'
          } ${
            saved
              ? 'bg-(--c-primary) text-(--c-on-primary) ring-1 ring-(--c-accent-soft)/60'
              : 'bg-(--c-ink)/78 text-(--c-sub) opacity-0 ring-1 ring-(--c-line)/22 hover:bg-(--c-ink) group-hover:opacity-100 [@media(hover:none)]:opacity-100'
          }`}
        >
          {saved ? (
            <BookmarkCheck className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          ) : (
            <Bookmark className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          )}
        </button>

        {/* Centered play glyph on desktop hover */}
        <div className="pointer-events-none absolute inset-0 hidden items-center justify-center bg-(--c-ink-deep)/28 opacity-0 transition-opacity duration-200 group-hover:opacity-100 md:flex">
          <div className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-(--c-text)/95 text-(--c-ink-deep) shadow-md transition-transform duration-200 group-hover:scale-100">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </div>
        </div>
      </div>

      {/* Apple HIG Typography Hierarchy */}
      <div className="space-y-0.5 px-0.5">
        <h3
          className={`line-clamp-1 font-medium tracking-[-0.012em] text-(--c-text) transition-colors group-hover:text-(--c-accent) ${
            compact ? 'text-[12.5px] sm:text-[13.5px]' : 'text-[13.5px] sm:text-[14px]'
          }`}
        >
          {item.title}
        </h3>
        {subtitleOverride ? (
          <p className="line-clamp-1 text-[11px] font-medium text-(--c-sub)/55">{subtitleOverride}</p>
        ) : (
          <div
            className={`flex items-center gap-1 text-(--c-sub)/60 ${
              compact ? 'text-[11px]' : 'gap-1.5 text-[12px]'
            }`}
          >
            <span className="truncate">{typeLabel}</span>
            {item.releaseYear && (
              <>
                <span className="text-(--c-line)/30">·</span>
                <span>{item.releaseYear}</span>
              </>
            )}
            {item.rating && !compact ? (
              <>
                <span className="text-(--c-line)/30">·</span>
                <span className="inline-flex items-center gap-0.5 text-(--c-sub)/80">
                  <Star className="h-3 w-3 fill-current text-[#fbbf24]" />
                  {item.rating.toFixed(1)}
                </span>
              </>
            ) : null}
          </div>
        )}
      </div>
    </Link>
  );
});
