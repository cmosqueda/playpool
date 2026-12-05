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
}

export const MediaCard = memo(function MediaCard({
  item,
  bookmarked = false,
  onBookmarkToggle,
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
      className="hig-card-contain group flex flex-col gap-2.5 outline-none"
    >
      {/* Apple HIG Opal Poster Tile — zero per-card backdrop-blur for 60fps low-end scrolling */}
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[15px] bg-[#0b1829] ring-1 ring-[#94d8ff]/[0.14] transition-[transform,box-shadow] duration-200 ease-out group-hover:scale-[1.02] group-hover:ring-[#7dd3fc]/[0.38]">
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
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#0d1d32] p-4 text-center">
            <Film className="h-8 w-8 text-[#7dd3fc]/30" />
            <span className="line-clamp-3 text-[12px] font-medium text-[#d4eaff]/55">
              {item.title}
            </span>
          </div>
        )}

        {/* Lightweight matte opal badges (zero GPU blur cost) */}
        {item.mediaType === 'anime' && (isAnimeMovie || item.hasDub) && (
          <span className="absolute left-2 top-2 rounded-full bg-[#061222]/85 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#bae6fd] ring-1 ring-[#7dd3fc]/25">
            {isAnimeMovie ? 'FILM' : 'SUB · DUB'}
          </span>
        )}

        {/* Bookmark button */}
        <button
          type="button"
          onClick={handleBookmark}
          aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
          className={`absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full transition ${
            saved
              ? 'bg-[#38bdf8] text-[#031320] ring-1 ring-[#bae6fd]/60'
              : 'bg-[#061222]/78 text-[#e0f2fe] opacity-0 ring-1 ring-[#94d8ff]/22 hover:bg-[#0b1f38] group-hover:opacity-100'
          }`}
        >
          {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
        </button>

        {/* Centered play glyph on hover (pure opacity transition, zero backdrop blur) */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#040c18]/28 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e6f6ff]/95 text-[#041320] shadow-md">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </div>
        </div>
      </div>

      {/* Apple HIG Typography Hierarchy */}
      <div className="space-y-0.5 px-0.5">
        <h3 className="line-clamp-1 text-[14px] font-medium tracking-[-0.012em] text-[#f0f7ff] transition-colors group-hover:text-[#7dd3fc]">
          {item.title}
        </h3>
        <div className="flex items-center gap-1.5 text-[12px] text-[#c8e3fa]/60">
          <span>{typeLabel}</span>
          {item.releaseYear && (
            <>
              <span className="text-[#94d8ff]/30">·</span>
              <span>{item.releaseYear}</span>
            </>
          )}
          {item.rating ? (
            <>
              <span className="text-[#94d8ff]/30">·</span>
              <span className="inline-flex items-center gap-0.5 text-[#e2f2ff]/80">
                <Star className="h-3 w-3 fill-current text-[#fbbf24]" />
                {item.rating.toFixed(1)}
              </span>
            </>
          ) : null}
        </div>
      </div>
    </Link>
  );
});
