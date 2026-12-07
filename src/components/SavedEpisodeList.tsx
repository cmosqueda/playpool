import { Link } from '@tanstack/react-router';
import { BookmarkMinus, Clapperboard } from 'lucide-react';
import type { SavedEpisodeEntry } from '@/lib/storage';

interface SavedEpisodeListProps {
  items: SavedEpisodeEntry[];
  onRemove: (item: SavedEpisodeEntry) => void;
}

export function SavedEpisodeList({ items, onRemove }: SavedEpisodeListProps) {
  return (
    <section aria-label="Saved episodes" className="space-y-3">
      <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-(--c-white) md:text-[22px]">
        Saved Episodes
      </h2>
      {items.length ? (
        <ul className="grid gap-2 lg:grid-cols-2">
          {items.map((item) => (
            <li
              key={`${item.mediaId}:${item.season}:${item.episode}`}
              className="flex min-w-0 items-center gap-1 rounded-[14px] bg-(--c-surface)/65 p-1"
            >
              <Link
                to="/watch/$type/$id"
                params={{ type: item.mediaType, id: item.externalId }}
                search={{ season: item.season, episode: item.episode }}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-[10px] p-2 hover:bg-white/[0.05]"
              >
                <span className="relative grid aspect-video w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/[0.06] sm:w-24">
                  <Clapperboard aria-hidden="true" className="size-5 text-(--c-label)/55" />
                  {item.thumbnailUrl && (
                    <img
                      src={item.thumbnailUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={(event) => { event.currentTarget.hidden = true; }}
                      className="absolute inset-0 size-full object-cover"
                    />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold text-(--c-white)">{item.title}</span>
                  <span className="block truncate text-[12px] text-(--c-label)/70">
                    {item.mediaTitle} · {item.mediaType === 'tv' ? `S${item.season} E${item.episode}` : `Episode ${item.episode}`}
                  </span>
                </span>
              </Link>
              <button
                type="button"
                aria-label={`Remove ${item.title} from Library`}
                title="Remove saved episode"
                onClick={() => onRemove(item)}
                className="hig-press grid size-11 shrink-0 place-items-center rounded-full text-(--c-label)/70 hover:bg-white/[0.08]"
              >
                <BookmarkMinus aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="hig-frosted rounded-[20px] p-8 text-center text-[13px] text-(--c-sub)/55 md:rounded-[18px] md:text-(--c-label)/50">
          Bookmark an episode to save it here.
        </div>
      )}
    </section>
  );
}
