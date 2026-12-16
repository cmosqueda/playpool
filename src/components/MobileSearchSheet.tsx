import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from '@tanstack/react-router';
import {
  Clock,
  Film,
  Flame,
  Radio,
  Search,
  Sparkles,
  Star,
  Tv,
  X,
} from 'lucide-react';
import type { MediaType, SearchSuggestionItem, SearchSuggestResponse } from '@shared/types';
import { BrandDots } from './BrandLoader';
import { fetchSearchSuggestions } from '@/lib/api';
import { addRecentSearch, clearRecentSearches, getRecentSearches } from '@/lib/storage';

interface MobileSearchSheetProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: 'all' | MediaType; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'Series' },
  { id: 'anime', label: 'Anime' },
];

export function MobileSearchSheet({ open, onClose }: MobileSearchSheetProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | MediaType>('all');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SearchSuggestResponse | null>(null);
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());

  useEffect(() => {
    if (!open) return;
    setRecent(getRecentSearches());
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 90);
    return () => {
      document.body.style.overflow = prevOverflow;
      clearTimeout(focusTimer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResult(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      fetchSearchSuggestions({ q: trimmed, category, limit: 10 }, controller.signal)
        .then((res) => setResult(res))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, category]);

  if (!open) return null;

  const submitSearch = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setRecent(addRecentSearch(clean));
    onClose();
    void navigate({
      to: '/browse/$category',
      params: { category },
      search: { q: clean },
    });
  };

  const openSuggestion = (item: SearchSuggestionItem) => {
    setRecent(addRecentSearch(item.title));
    onClose();
    void navigate({
      to: '/watch/$type/$id',
      params: { type: item.mediaType, id: item.externalId },
    });
  };

  const suggestions = result?.suggestions ?? [];

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-(--c-bg)/96 backdrop-blur-2xl pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] hig-backdrop-enter side:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Search PlayPool"
    >
      {/* iOS Top Search Bar */}
      <div className="hig-sheet-enter flex flex-1 flex-col overflow-hidden pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5 px-4 pb-3 pt-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch(query);
            }}
            className="relative flex flex-1 items-center"
          >
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-(--c-accent)/70" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Movies, series, anime, studios…"
              className="hig-input h-11 w-full rounded-full pl-10 pr-9 text-[15px]"
              autoComplete="off"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-(--c-white)/10 text-(--c-sub)"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={onClose}
            className="hig-press shrink-0 px-1.5 py-2 text-[15px] font-medium text-(--c-accent)"
          >
            Cancel
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto px-4 pb-3 hide-scrollbar">
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`hig-press shrink-0 rounded-full px-4 py-1.5 text-[13px] font-semibold transition ${
                  active
                    ? 'bg-white text-(--c-bg) shadow-sm'
                    : 'bg-(--c-accent)/[0.09] text-(--c-sub)/80 ring-1 ring-(--c-line)/[0.14]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Results / Discovery Scroll Surface */}
        <div className="flex-1 overflow-y-auto px-4 pb-[max(24px,env(safe-area-inset-bottom))]">
          {query.trim() ? (
            <div className="space-y-3 pt-1">
              {loading && suggestions.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-12 text-[14px] text-(--c-sub)/60">
                  <BrandDots />
                  Searching catalog…
                </div>
              ) : suggestions.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => submitSearch(query)}
                    className="hig-press flex w-full items-center justify-between rounded-[16px] bg-(--c-primary)/12 px-4 py-3 text-left ring-1 ring-(--c-accent)/25"
                  >
                    <span className="flex items-center gap-2.5 text-[14px] font-medium text-(--c-text)">
                      <Search className="h-4 w-4 text-(--c-accent)" />
                      Search all results for “{query.trim()}”
                    </span>
                    <Sparkles className="h-4 w-4 text-(--c-accent)" />
                  </button>

                  <div className="divide-y divide-(--c-line)/[0.08] overflow-hidden rounded-[18px] bg-(--c-surface)/80 ring-1 ring-(--c-line)/[0.12]">
                    {suggestions.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openSuggestion(item)}
                        style={{ '--hig-idx': idx } as React.CSSProperties}
                        className="hig-stagger-item hig-press flex w-full items-center gap-3.5 px-3.5 py-2.5 text-left active:bg-(--c-white)/[0.06]"
                      >
                        <div className="h-14 w-10 shrink-0 overflow-hidden rounded-[9px] bg-(--c-surface) ring-1 ring-(--c-white)/[0.1]">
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
                              <Film className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold text-(--c-text)">
                            {item.title}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-(--c-sub)/60">
                            <span className="capitalize">
                              {item.mediaType === 'tv' ? 'Series' : item.mediaType}
                            </span>
                            {item.releaseYear && (
                              <>
                                <span>·</span>
                                <span>{item.releaseYear}</span>
                              </>
                            )}
                            {item.rating && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-0.5 text-(--c-text)/85">
                                  <Star className="h-3 w-3 fill-current text-[#fbbf24]" />
                                  {item.rating.toFixed(1)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="py-12 text-center">
                  <p className="text-[15px] font-semibold text-(--c-white)">No instant matches</p>
                  <p className="mt-1 text-[13px] text-(--c-sub)/55">
                    Tap Enter to run full semantic search for “{query.trim()}”.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6 pt-2">
              {recent.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[12px] font-semibold uppercase tracking-[0.07em] text-(--c-line)/60">
                      Recent Searches
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        clearRecentSearches();
                        setRecent([]);
                      }}
                      className="text-[12px] font-medium text-(--c-accent)"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recent.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setQuery(term)}
                        className="hig-pill hig-press inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] text-(--c-text)"
                      >
                        <Clock className="h-3.5 w-3.5 text-(--c-accent)/70" />
                        {term}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="space-y-2.5">
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.07em] text-(--c-line)/60">
                  Quick Explore
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    {
                      label: 'Trending Movies',
                      icon: Flame,
                      color: 'text-(--c-orange)',
                      action: () =>
                        void navigate({ to: '/browse/$category', params: { category: 'movie' } }),
                    },
                    {
                      label: 'Popular Series',
                      icon: Tv,
                      color: 'text-(--c-accent)',
                      action: () =>
                        void navigate({ to: '/browse/$category', params: { category: 'tv' } }),
                    },
                    {
                      label: 'Anime · SUB/DUB',
                      icon: Sparkles,
                      color: 'text-(--c-purple)',
                      action: () =>
                        void navigate({ to: '/browse/$category', params: { category: 'anime' } }),
                    },
                    {
                      label: 'HLS.js Studio',
                      icon: Radio,
                      color: 'text-(--c-green)',
                      action: () => void navigate({ to: '/hls' }),
                    },
                  ].map((tile) => {
                    const Icon = tile.icon;
                    return (
                      <button
                        key={tile.label}
                        type="button"
                        onClick={() => {
                          onClose();
                          tile.action();
                        }}
                        className="hig-frosted hig-press flex items-center gap-2.5 rounded-[16px] p-3.5 text-left"
                      >
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-(--c-white)/[0.06] ${tile.color}`}>
                          <Icon className="h-4.5 w-4.5" />
                        </span>
                        <span className="text-[13.5px] font-semibold text-(--c-text)">{tile.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
