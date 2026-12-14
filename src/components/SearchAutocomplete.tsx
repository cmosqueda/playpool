import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from '@tanstack/react-router';
import {
  Clock,
  CornerDownLeft,
  Film,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { MediaType, SearchSuggestionItem, SearchSuggestResponse } from '@shared/types';
import { BrandDots } from './BrandLoader';
import { fetchSearchSuggestions } from '@/lib/api';
import { addRecentSearch, clearRecentSearches, getRecentSearches } from '@/lib/storage';

interface SearchAutocompleteProps {
  category?: 'all' | MediaType;
  initialValue?: string;
  placeholder?: string;
  enableGlobalShortcut?: boolean;
  className?: string;
  inputClassName?: string;
  onNavigateComplete?: () => void;
  onSubmitQuery?: (query: string) => void;
  popoverAlign?: 'left' | 'right';
  autoFocus?: boolean;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span className="font-semibold text-(--c-white)">{text.slice(idx, idx + q.length)}</span>
      {text.slice(idx + q.length)}
    </>
  );
}

export function SearchAutocomplete({
  category = 'all',
  initialValue = '',
  placeholder = 'Search',
  enableGlobalShortcut = false,
  className = '',
  inputClassName = '',
  onNavigateComplete,
  onSubmitQuery,
  popoverAlign = 'right',
  autoFocus = false,
}: SearchAutocompleteProps) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [value, setValue] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SearchSuggestResponse | null>(null);
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [popoverRect, setPopoverRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    setValue(initialValue);
  }, [initialValue]);

  const updatePopoverPosition = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const desiredWidth = Math.min(Math.max(rect.width, 360), window.innerWidth - 24);
    const maxLeft = window.innerWidth - desiredWidth - 12;
    const alignedRight = popoverAlign === 'left' ? rect.left : rect.right - desiredWidth;
    const left = Math.max(12, Math.min(alignedRight, maxLeft));
    setPopoverRect({
      top: rect.bottom + 8,
      left,
      width: desiredWidth,
    });
  }, [popoverAlign]);

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [open, updatePopoverPosition]);

  // Global Cmd+K / Ctrl+K shortcut for Spotlight search in Navbar
  useEffect(() => {
    if (!enableGlobalShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        // The header and the sidebar each mount a search box and only one is visible at a time;
        // a hidden one must ignore the shortcut or a second dropdown opens at the wrong spot.
        if (!inputRef.current || inputRef.current.getClientRects().length === 0) return;
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableGlobalShortcut]);

  // Close on click outside both input container and portal dropdown
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inInput = containerRef.current?.contains(target) ?? false;
      const inDropdown = dropdownRef.current?.contains(target) ?? false;
      if (!inInput && !inDropdown) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Debounced live + hybrid suggestions
  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      setResult(null);
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const timer = setTimeout(() => {
      fetchSearchSuggestions({ q: trimmed, category, limit: 7 }, controller.signal)
        .then((res) => {
          setResult(res);
          setActiveIndex(-1);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 160);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, category]);

  const suggestions = result?.suggestions ?? [];
  const completion =
    result?.completion &&
    value.trim().length >= 2 &&
    result.completion.toLowerCase().startsWith(value.toLowerCase())
      ? result.completion
      : null;

  const ghostSuffix = completion ? completion.slice(value.length) : '';

  const submitFullSearch = (queryText: string) => {
    const q = queryText.trim();
    if (q) {
      setRecent(addRecentSearch(q));
    }
    setOpen(false);
    inputRef.current?.blur();
    onNavigateComplete?.();

    if (onSubmitQuery) {
      onSubmitQuery(q);
      return;
    }

    void navigate({
      to: '/browse/$category',
      params: { category },
      search: q ? { q } : {},
    });
  };

  const selectSuggestion = (item: SearchSuggestionItem) => {
    setValue(item.title);
    setRecent(addRecentSearch(item.title));
    setOpen(false);
    inputRef.current?.blur();
    onNavigateComplete?.();
    void navigate({
      to: '/watch/$type/$id',
      params: { type: item.mediaType, id: item.externalId },
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      (e.key === 'Tab' ||
        (e.key === 'ArrowRight' &&
          e.currentTarget.selectionStart === value.length &&
          e.currentTarget.selectionEnd === value.length)) &&
      completion
    ) {
      e.preventDefault();
      setValue(completion);
      return;
    }

    if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }

    const totalItems = value.trim() ? suggestions.length + 1 : recent.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((prev) => (totalItems > 0 ? (prev + 1) % totalItems : -1));
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((prev) => (totalItems > 0 ? (prev <= 0 ? totalItems - 1 : prev - 1) : -1));
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (!value.trim() && activeIndex >= 0 && recent[activeIndex]) {
        const picked = recent[activeIndex];
        setValue(picked);
        submitFullSearch(picked);
        return;
      }
      if (value.trim() && activeIndex >= 0 && activeIndex < suggestions.length) {
        selectSuggestion(suggestions[activeIndex]);
        return;
      }
      submitFullSearch(value);
    }
  };

  const showDropdown = open && popoverRect && (value.trim().length > 0 || recent.length > 0);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 z-10 h-3.5 w-3.5 text-(--c-label)/45" />

        {/* Inline ghost autofill layer */}
        {ghostSuffix && open && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre pl-8 pr-14 text-[13px]"
          >
            <span className="invisible">{value}</span>
            <span className="truncate text-(--c-label)/32">{ghostSuffix}</span>
          </div>
        )}

        <input
          ref={inputRef}
          autoFocus={autoFocus}
          type="text"
          role="combobox"
          aria-expanded={Boolean(showDropdown)}
          aria-autocomplete="both"
          value={value}
          onFocus={() => {
            setRecent(getRecentSearches());
            setOpen(true);
          }}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`hig-input w-full rounded-full pl-8 pr-14 text-[13px] ${inputClassName}`}
        />

        <div className="absolute right-2.5 flex items-center gap-1">
          {loading ? (
            <BrandDots />
          ) : value ? (
            <button
              type="button"
              onClick={() => {
                setValue('');
                setResult(null);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="rounded-full p-0.5 text-(--c-label)/45 hover:bg-(--c-white)/[0.1] hover:text-(--c-white)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : enableGlobalShortcut ? (
            <kbd className="hidden rounded bg-(--c-white)/[0.08] px-1.5 py-0.5 text-[10px] font-medium text-(--c-label)/45 sm:inline-block">
              ⌘K
            </kbd>
          ) : null}
        </div>
      </div>

      {/* Portal-mounted Flat Frosted Popover (never overlapped by poster cards or filter bars) */}
      {showDropdown &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: 'fixed',
              top: popoverRect.top,
              left: popoverRect.left,
              width: popoverRect.width,
            }}
            className="hig-frosted-popover hig-popover-enter z-[100] overflow-hidden rounded-[18px]"
          >
            {!value.trim() ? (
              <div className="p-2">
                <div className="flex items-center justify-between px-2.5 py-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/50">
                    Recent Searches
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentSearches();
                      setRecent([]);
                    }}
                    className="text-[11px] font-medium text-(--c-accent) hover:underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="space-y-0.5">
                  {recent.map((q, idx) => (
                    <button
                      key={q}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setValue(q);
                        submitFullSearch(q);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] transition ${
                        idx === activeIndex
                          ? 'bg-(--c-white)/[0.16] text-(--c-white)'
                          : 'text-(--c-label)/85 hover:bg-(--c-white)/[0.1] hover:text-(--c-white)'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5 shrink-0 text-(--c-label)/45" />
                      <span className="truncate">{q}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-2">
                {ghostSuffix && (
                  <div className="mb-1.5 flex items-center justify-between rounded-[10px] bg-(--c-white)/[0.08] px-2.5 py-1.5 text-[11px] text-(--c-label)/75">
                    <span className="truncate">
                      Autofill: <strong className="text-(--c-white)">{completion}</strong>
                    </span>
                    <kbd className="ml-2 shrink-0 rounded bg-(--c-white)/[0.12] px-1.5 py-0.5 text-[10px] text-(--c-white)">
                      Tab
                    </kbd>
                  </div>
                )}

                {suggestions.length === 0 && !loading ? (
                  <div className="px-3 py-5 text-center text-[13px] text-(--c-label)/60">
                    No instant matches for “{value.trim()}”
                  </div>
                ) : (
                  <div className="max-h-[360px] space-y-0.5 overflow-y-auto">
                    {suggestions.map((item, idx) => {
                      const isSelected = idx === activeIndex;
                      const typeLabel =
                        item.mediaType === 'anime'
                          ? 'Anime'
                          : item.mediaType === 'tv'
                            ? 'Series'
                            : 'Movie';

                      const badge =
                        item.matchReason === 'semantic'
                          ? { label: 'Related', color: 'bg-(--c-primary)/20 text-(--c-accent)' }
                          : item.matchReason === 'fuzzy'
                            ? { label: 'Similar', color: 'bg-(--c-orange)/20 text-[#ffb340]' }
                            : item.matchReason === 'fulltext'
                              ? { label: 'Plot', color: 'bg-(--c-purple)/20 text-(--c-purple)' }
                              : null;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => selectSuggestion(item)}
                          onMouseEnter={() => setActiveIndex(idx)}
                          className={`flex w-full items-center gap-3 rounded-[12px] p-2 text-left transition ${
                            isSelected ? 'bg-(--c-white)/[0.16]' : 'hover:bg-(--c-white)/[0.1]'
                          }`}
                        >
                          <div className="flex h-12 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-(--c-surface) ring-1 ring-(--c-white)/[0.12]">
                            {item.posterUrl ? (
                              <img
                                src={item.posterUrl}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Film className="h-3.5 w-3.5 text-(--c-label)/35" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] text-(--c-text)">
                              <HighlightMatch text={item.title} query={value} />
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-(--c-label)/60">
                              <span>{typeLabel}</span>
                              {item.releaseYear && (
                                <>
                                  <span>·</span>
                                  <span>{item.releaseYear}</span>
                                </>
                              )}
                              {item.rating ? (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-0.5 text-(--c-label)/85">
                                    <Star className="h-2.5 w-2.5 fill-current text-(--c-orange)" />
                                    {item.rating.toFixed(1)}
                                  </span>
                                </>
                              ) : null}
                            </div>
                          </div>
                          {badge && (
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.color}`}
                            >
                              {badge.label}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="mt-1.5 border-t border-(--c-white)/[0.1] pt-1.5">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => submitFullSearch(value)}
                    onMouseEnter={() => setActiveIndex(suggestions.length)}
                    className={`flex w-full items-center justify-between rounded-[10px] px-2.5 py-2 text-[12px] font-medium transition ${
                      activeIndex === suggestions.length
                        ? 'bg-(--c-primary)/20 text-(--c-white)'
                        : 'text-(--c-accent) hover:bg-(--c-accent)/10'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      Search all for “{value.trim()}”
                    </span>
                    <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-75" />
                  </button>
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
