import { useState } from 'react';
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

export function MediaCard({ item, bookmarked = false, onBookmarkToggle }: MediaCardProps) {
  const [imgError, setImgError] = useState(false);
  const [saved, setSaved] = useState(bookmarked);

  const typeLabel =
    item.mediaType === 'anime' ? 'Anime' : item.mediaType === 'tv' ? 'Series' : 'Movie';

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
      className="group flex flex-col gap-2.5 outline-none"
    >
      {/* Apple TV+ clean artwork tile: flat frosted border, zero loud neon clutter */}
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[14px] bg-[#1c1c1e] ring-1 ring-white/[0.09] transition-transform duration-300 ease-out group-hover:scale-[1.02] group-hover:ring-white/[0.22]">
        {item.posterUrl && !imgError ? (
          <img
            src={item.posterUrl}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition duration-500 group-hover:brightness-90"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#1c1c1e] p-4 text-center">
            <Film className="h-8 w-8 text-[#ebebf5]/25" />
            <span className="line-clamp-3 text-[12px] font-medium text-[#ebebf5]/50">
              {item.title}
            </span>
          </div>
        )}

        {/* Minimal frosted badge (only for anime SUB/DUB) */}
        {item.mediaType === 'anime' && item.hasDub && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white/90 backdrop-blur-md ring-1 ring-white/15">
            SUB · DUB
          </span>
        )}

        {/* Subtle frosted Up Next button */}
        <button
          type="button"
          onClick={handleBookmark}
          aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
          className={`absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-md transition ${
            saved
              ? 'bg-white text-black'
              : 'bg-black/45 text-white/90 opacity-0 ring-1 ring-white/15 hover:bg-black/70 group-hover:opacity-100'
          }`}
        >
          {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
        </button>

        {/* Subtle centered frosted play glyph on hover */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-black backdrop-blur-md">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </div>
        </div>
      </div>

      {/* Clean HIG metadata below artwork */}
      <div className="space-y-0.5 px-0.5">
        <h3 className="line-clamp-1 text-[14px] font-medium tracking-[-0.01em] text-[#f5f5f7] transition-colors group-hover:text-white">
          {item.title}
        </h3>
        <div className="flex items-center gap-1.5 text-[12px] text-[#ebebf5]/55">
          <span>{typeLabel}</span>
          {item.releaseYear && (
            <>
              <span className="text-[#ebebf5]/25">·</span>
              <span>{item.releaseYear}</span>
            </>
          )}
          {item.rating ? (
            <>
              <span className="text-[#ebebf5]/25">·</span>
              <span className="inline-flex items-center gap-0.5 text-[#ebebf5]/75">
                <Star className="h-3 w-3 fill-current text-[#ff9f0a]" />
                {item.rating.toFixed(1)}
              </span>
            </>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
