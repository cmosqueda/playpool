import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Calendar, ChevronLeft, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import type { CatalogResponse, MediaType } from '@shared/types';
import type { BrowseSearchParams } from '@/router';
import { fetchCatalog } from '@/lib/api';
import { useMediaQuery } from '@/lib/hooks';
import { listWatchlist } from '@/lib/storage';
import { MediaCard } from '@/components/MediaCard';
import { SearchAutocomplete } from '@/components/SearchAutocomplete';

const GENRES = [
  'all',
  'Action',
  'Adventure',
  'Sci-Fi',
  'Drama',
  'Fantasy',
  'Thriller',
  'Comedy',
  'Mystery',
  'Animation',
  'Supernatural',
];

const SORTS = [
  { id: 'trending', label: 'Trending' },
  { id: 'popular', label: 'Popular' },
  { id: 'top_rated', label: 'Top Rated' },
  { id: 'recent', label: 'Newest' },
];

const YEARS = [
  { id: 'all', label: 'All Years' },
  { id: '2026', label: '2026' },
  { id: '2025', label: '2025' },
  { id: '2024', label: '2024' },
  { id: '2023', label: '2023' },
  { id: '2022', label: '2022' },
  { id: '2021', label: '2021' },
  { id: '2020', label: '2020' },
  { id: '2010s', label: '2010–2019' },
  { id: '2000s', label: '2000–2009' },
  { id: '1990s', label: '1990–1999' },
  { id: '1980s', label: '1980–1989' },
  { id: 'classic', label: 'Before 1990' },
];

const BROWSE_STATE_PREFIX = 'playpool:browse-state:v1:';
const BROWSE_CACHE_PREFIX = 'playpool:browse-pages:v1:';

// In-memory cache of fetched pages per filter key so back-navigation to Page N is instant
// and cross-page deduplication never serves an item from pages 1..(N-1) again.
const sessionPageCache = new Map<string, Record<number, CatalogResponse>>();

function loadCachedPages(filterKey: string): Record<number, CatalogResponse> {
  const mem = sessionPageCache.get(filterKey);
  if (mem) return mem;
  try {
    const raw = sessionStorage.getItem(`${BROWSE_CACHE_PREFIX}${filterKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<number, CatalogResponse>;
      if (parsed && typeof parsed === 'object') {
        sessionPageCache.set(filterKey, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore storage limits
  }
  const empty: Record<number, CatalogResponse> = {};
  sessionPageCache.set(filterKey, empty);
  return empty;
}

function storeCachedPage(filterKey: string, pageNum: number, payload: CatalogResponse): void {
  const map = loadCachedPages(filterKey);
  map[pageNum] = payload;
  sessionPageCache.set(filterKey, map);
  try {
    // Persist the most recent 12 pages in sessionStorage for back-navigation restoration
    const entries = Object.entries(map).slice(-12);
    sessionStorage.setItem(`${BROWSE_CACHE_PREFIX}${filterKey}`, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore quota errors
  }
}

export function saveLastBrowseState(category: string, params: BrowseSearchParams): void {
  try {
    sessionStorage.setItem(`${BROWSE_STATE_PREFIX}${category}`, JSON.stringify(params));
  } catch {
    // ignore
  }
}

export function getLastBrowseState(category: string): BrowseSearchParams {
  try {
    const raw = sessionStorage.getItem(`${BROWSE_STATE_PREFIX}${category}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as BrowseSearchParams;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function BrowsePage() {
  const { category } = useParams({ from: '/browse/$category' });
  const search = useSearch({ from: '/browse/$category' }) as BrowseSearchParams;
  const navigate = useNavigate();

  const normalizedCat: 'all' | MediaType =
    category === 'movie' || category === 'tv' || category === 'anime' ? category : 'all';

  // URL search params are the single source of truth -> browser Back/Forward restores exact page!
  const page = search.page && search.page > 1 ? search.page : 1;
  const genre = search.genre || 'all';
  const sort = search.sort || 'trending';
  const year = search.year || 'all';
  const query = search.q || '';

  const filterKey = useMemo(
    () => `${normalizedCat}|${query.toLowerCase()}|${genre}|${sort}|${year}`,
    [normalizedCat, query, genre, sort, year]
  );

  const [data, setData] = useState<CatalogResponse | null>(
    () => loadCachedPages(filterKey)[page] ?? null
  );
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState<boolean>(() => !loadCachedPages(filterKey)[page]);
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Persist current browse filters & page per category so WatchPage's Back link restores Page N too
  useEffect(() => {
    saveLastBrowseState(normalizedCat, {
      q: query || undefined,
      page: page > 1 ? page : undefined,
      genre: genre !== 'all' ? genre : undefined,
      sort: sort !== 'trending' ? sort : undefined,
      year: year !== 'all' ? year : undefined,
    });
  }, [normalizedCat, query, page, genre, sort, year]);

  const updateBrowseSearch = useCallback(
    (patch: Partial<BrowseSearchParams>, options?: { resetPage?: boolean }) => {
      const next: BrowseSearchParams = {
        q: patch.q !== undefined ? patch.q || undefined : query || undefined,
        genre:
          patch.genre !== undefined
            ? patch.genre && patch.genre !== 'all'
              ? patch.genre
              : undefined
            : genre !== 'all'
              ? genre
              : undefined,
        sort:
          patch.sort !== undefined
            ? patch.sort && patch.sort !== 'trending'
              ? patch.sort
              : undefined
            : sort !== 'trending'
              ? sort
              : undefined,
        year:
          patch.year !== undefined
            ? patch.year && patch.year !== 'all'
              ? patch.year
              : undefined
            : year !== 'all'
              ? year
              : undefined,
        page: options?.resetPage
          ? undefined
          : patch.page !== undefined
            ? patch.page > 1
              ? patch.page
              : undefined
            : page > 1
              ? page
              : undefined,
      };
      void navigate({
        to: '/browse/$category',
        params: { category: normalizedCat },
        search: next,
      });
    },
    [navigate, normalizedCat, query, genre, sort, year, page]
  );

  useEffect(() => {
    let active = true;
    const cachedPages = loadCachedPages(filterKey);
    const hit = cachedPages[page];

    if (hit) {
      setData(hit);
      setLoading(false);
      listWatchlist()
        .then((wl) => {
          if (active) setWatchlistIds(new Set(wl.map((w) => w.id)));
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }

    setLoading(true);

    // Collect every item ID already displayed on earlier pages (1 .. page-1) so no duplicates appear
    const priorIds = new Set<string>();
    for (const [pKey, pResp] of Object.entries(cachedPages)) {
      const pNum = Number(pKey);
      if (Number.isInteger(pNum) && pNum < page && pResp?.items) {
        for (const item of pResp.items) priorIds.add(item.id);
      }
    }
    const excludeParam =
      priorIds.size > 0 ? Array.from(priorIds).slice(-180).join(',') : undefined;

    Promise.all([
      fetchCatalog({
        category: normalizedCat,
        q: query || undefined,
        genre: genre === 'all' ? undefined : genre,
        year: year === 'all' ? undefined : year,
        sort,
        page,
        exclude: excludeParam,
      }),
      listWatchlist(),
    ])
      .then(([catalog, wl]) => {
        if (!active) return;
        // Extra client-side safety guard against any duplicate from earlier pages
        const dedupedItems =
          priorIds.size > 0
            ? catalog.items.filter((item) => !priorIds.has(item.id))
            : catalog.items;
        const cleanCatalog: CatalogResponse = { ...catalog, items: dedupedItems };
        storeCachedPage(filterKey, page, cleanCatalog);
        setData(cleanCatalog);
        setWatchlistIds(new Set(wl.map((w) => w.id)));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filterKey, normalizedCat, query, genre, year, sort, page]);

  const handleSubmitSearch = (q: string) => {
    updateBrowseSearch({ q: q || undefined }, { resetPage: true });
  };

  const handlePageChange = (nextPage: number) => {
    updateBrowseSearch({ page: Math.max(1, nextPage) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hasActiveFilters = genre !== 'all' || year !== 'all' || sort !== 'trending' || Boolean(query);
  const sheetFilterCount = (year !== 'all' ? 1 : 0) + (sort !== 'trending' ? 1 : 0);

  const titleMap: Record<string, string> = {
    all: 'Browse',
    movie: 'Movies',
    tv: 'TV Series',
    anime: 'Anime',
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.03em] text-[#f0f7ff] md:text-[32px]">
            {titleMap[normalizedCat]}
          </h1>
          <p className={`mt-0.5 text-[13px] text-[#c8e3fa]/60 md:text-[14px] ${query ? '' : 'hidden md:block'}`}>
            {query
              ? `Results for “${query}”${year !== 'all' ? ` · ${YEARS.find((y) => y.id === year)?.label ?? year}` : ''}`
              : 'Browse by genre, release year, studio, or semantic search.'}
          </p>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() =>
              void navigate({
                to: '/browse/$category',
                params: { category: normalizedCat },
                search: {},
              })
            }
            className="hig-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-[#bae6fd]"
          >
            <X className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        )}
      </div>

      {isMobile ? (
        <div className="sticky top-[calc(56px+env(safe-area-inset-top))] z-30 -mx-4 border-b border-[#94d8ff]/[0.1] bg-[#060f1c]/82 px-4 pb-2 pt-2 backdrop-blur-xl">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SearchAutocomplete
                category={normalizedCat}
                initialValue={query}
                placeholder="Search titles, studios…"
                inputClassName="h-9"
                onSubmitQuery={handleSubmitSearch}
              />
            </div>
            <button
              type="button"
              onClick={() => setFilterSheetOpen(true)}
              aria-label="Open filters"
              className="hig-pill hig-press relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#f0f7ff]"
            >
              <SlidersHorizontal className="h-4 w-4" />
              {sheetFilterCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#38bdf8] px-1 text-[10px] font-bold text-[#031320]">
                  {sheetFilterCount}
                </span>
              )}
            </button>
          </div>

          <div className="-mx-4 mt-2 flex items-center gap-1.5 overflow-x-auto px-4 hide-scrollbar">
            {(['all', 'movie', 'tv', 'anime'] as const).map((cat) => (
              <Link
                key={cat}
                to="/browse/$category"
                params={{ category: cat }}
                search={{
                  q: query || undefined,
                  genre: genre !== 'all' ? genre : undefined,
                  year: year !== 'all' ? year : undefined,
                  sort: sort !== 'trending' ? sort : undefined,
                }}
                className={`hig-press shrink-0 rounded-full px-3 py-1 text-[12px] font-medium capitalize ${
                  normalizedCat === cat
                    ? 'hig-btn-opal font-semibold'
                    : 'bg-[#7dd3fc]/[0.1] text-[#cbe5fc]/80'
                }`}
              >
                {cat === 'tv' ? 'Series' : cat === 'all' ? 'All' : cat}
              </Link>
            ))}
            <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-white/15" />
            {GENRES.filter((g) => g !== 'all').map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => updateBrowseSearch({ genre: genre === g ? 'all' : g }, { resetPage: true })}
                className={`hig-press shrink-0 rounded-full px-3 py-1 text-[12px] font-medium ${
                  genre === g
                    ? 'bg-[#38bdf8]/28 text-white ring-1 ring-[#7dd3fc]/45'
                    : 'text-[#cbe5fc]/70 ring-1 ring-white/10'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
      ) : (
      <div className="hig-frosted relative z-20 space-y-3 rounded-[20px] p-3.5 sm:space-y-3.5 sm:p-4">
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
          <div className="hig-segmented grid grid-cols-4 rounded-[12px] p-1 md:inline-flex">
            {(['all', 'movie', 'tv', 'anime'] as const).map((cat) => (
              <Link
                key={cat}
                to="/browse/$category"
                params={{ category: cat }}
                search={{
                  q: query || undefined,
                  genre: genre !== 'all' ? genre : undefined,
                  year: year !== 'all' ? year : undefined,
                  sort: sort !== 'trending' ? sort : undefined,
                }}
                className={`hig-press rounded-[9px] px-2.5 py-1.5 text-center text-[12.5px] font-medium capitalize transition md:px-3.5 md:text-[13px] ${
                  normalizedCat === cat
                    ? 'hig-segmented-active font-semibold'
                    : 'text-[#c8e3fa]/65 hover:text-[#f0f7ff]'
                }`}
              >
                {cat === 'tv' ? 'Series' : cat}
              </Link>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="w-full sm:w-56 md:w-64">
              <SearchAutocomplete
                category={normalizedCat}
                initialValue={query}
                placeholder="Titles, studios (Ghibli), themes…"
                inputClassName="h-9"
                onSubmitQuery={handleSubmitSearch}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <div className="relative flex items-center">
                <Calendar className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#7dd3fc]/70" />
                <select
                  value={year}
                  onChange={(e) => updateBrowseSearch({ year: e.target.value }, { resetPage: true })}
                  aria-label="Filter by release year"
                  className="hig-input h-9 w-full rounded-full pl-8 pr-3 text-[12.5px] sm:w-auto sm:pr-3.5 sm:text-[13px]"
                >
                  {YEARS.map((y) => (
                    <option key={y.id} value={y.id} className="bg-[#0c1b30]">
                      {y.label}
                    </option>
                  ))}
                </select>
              </div>

              <select
                value={sort}
                onChange={(e) => updateBrowseSearch({ sort: e.target.value }, { resetPage: true })}
                aria-label="Sort titles"
                className="hig-input h-9 w-full rounded-full px-3 text-[12.5px] sm:w-auto sm:px-3.5 sm:text-[13px]"
              >
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#0c1b30]">
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Clean Opal Genre Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 hide-scrollbar">
          {GENRES.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => updateBrowseSearch({ genre: g }, { resetPage: true })}
              className={`hig-press shrink-0 rounded-full px-3 py-1 text-[12px] font-medium transition ${
                genre === g
                  ? 'hig-btn-opal font-semibold'
                  : 'bg-[#7dd3fc]/[0.08] text-[#cbe5fc]/75 hover:bg-[#7dd3fc]/[0.15] hover:text-[#f0f7ff]'
              }`}
            >
              {g === 'all' ? 'All Genres' : g}
            </button>
          ))}
        </div>
      </div>
      )}

      {isMobile &&
        filterSheetOpen &&
        createPortal(
          <div
            className="hig-backdrop-enter fixed inset-0 z-[100] flex items-end bg-black/60 backdrop-blur-sm"
            onClick={() => setFilterSheetOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Filters"
              onClick={(e) => e.stopPropagation()}
              className="hig-frosted-popover hig-sheet-enter max-h-[85dvh] w-full overflow-y-auto rounded-t-[28px] px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[17px] font-semibold text-white">Filters</h2>
                <button
                  type="button"
                  onClick={() => setFilterSheetOpen(false)}
                  aria-label="Close filters"
                  className="hig-pill flex h-8 w-8 items-center justify-center rounded-full text-[#d4ecff]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/50">
                Sort by
              </p>
              <div className="hig-segmented mb-5 grid grid-cols-4 rounded-[12px] p-1">
                {SORTS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => updateBrowseSearch({ sort: s.id }, { resetPage: true })}
                    className={`hig-press rounded-[9px] px-1 py-2 text-[12px] font-medium ${
                      sort === s.id ? 'hig-segmented-active font-semibold' : 'text-[#c8e3fa]/65'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/50">
                Release year
              </p>
              <div className="mb-5 flex flex-wrap gap-1.5">
                {YEARS.map((y) => (
                  <button
                    key={y.id}
                    type="button"
                    onClick={() => updateBrowseSearch({ year: y.id }, { resetPage: true })}
                    className={`hig-press rounded-full px-3 py-1.5 text-[12.5px] font-medium ${
                      year === y.id
                        ? 'hig-btn-opal font-semibold'
                        : 'bg-[#7dd3fc]/[0.1] text-[#cbe5fc]/80'
                    }`}
                  >
                    {y.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    updateBrowseSearch({ year: 'all', sort: 'trending' }, { resetPage: true });
                  }}
                  className="hig-pill hig-press rounded-full py-2.5 text-[14px] font-medium text-[#d4ecff]"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setFilterSheetOpen(false)}
                  className="hig-btn-opal hig-press rounded-full py-2.5 text-[14px] font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {data?.notice && (
        <div className="hig-frosted rounded-[14px] px-4 py-2.5 text-[12px] text-[#c8e3fa]/65">
          {data.notice}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-5 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] animate-pulse rounded-[14px] bg-[#7dd3fc]/[0.07]" />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <>
          <div className="hig-shelf grid grid-cols-3 gap-x-2.5 gap-y-4 sm:gap-x-5 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5">
            {data.items.map((item, idx) => (
              <MediaCard
                key={item.id}
                item={item}
                bookmarked={watchlistIds.has(item.id)}
                compact
                staggerIndex={idx}
              />
            ))}
          </div>

          <div className="flex items-center justify-center gap-3 pt-4">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => handlePageChange(page - 1)}
              className="hig-pill inline-flex items-center gap-1 rounded-full px-4 py-2 text-[13px] font-medium text-[#f0f7ff] disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>
            <span className="rounded-full bg-[#38bdf8]/12 px-3.5 py-1.5 text-[13px] font-medium text-[#bae6fd] ring-1 ring-[#7dd3fc]/20">
              Page {page}
            </span>
            <button
              type="button"
              disabled={!data.hasNextPage}
              onClick={() => handlePageChange(page + 1)}
              className="hig-pill inline-flex items-center gap-1 rounded-full px-4 py-2 text-[13px] font-medium text-[#f0f7ff] disabled:opacity-35"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </>
      ) : (
        <div className="hig-frosted rounded-[20px] p-12 text-center">
          <p className="text-[15px] font-semibold text-[#f0f7ff]">No titles found</p>
          <p className="mt-1 text-[13px] text-[#c8e3fa]/60">
            Try clearing your year or genre filter, or searching another title, studio, or theme.
          </p>
        </div>
      )}
    </div>
  );
}
