import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CatalogResponse, MediaType } from '@shared/types';
import { fetchCatalog } from '@/lib/api';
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

export function BrowsePage() {
  const { category } = useParams({ from: '/browse/$category' });
  const search = useSearch({ from: '/browse/$category' }) as { q?: string };
  const navigate = useNavigate();

  const normalizedCat: 'all' | MediaType =
    category === 'movie' || category === 'tv' || category === 'anime' ? category : 'all';

  const [genre, setGenre] = useState('all');
  const [sort, setSort] = useState('trending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setPage(1);
  }, [search.q, normalizedCat]);

  useEffect(() => {
    let active = true;
    setLoading(true);

    Promise.all([
      fetchCatalog({
        category: normalizedCat,
        q: search.q,
        genre: genre === 'all' ? undefined : genre,
        sort,
        page,
      }),
      listWatchlist(),
    ])
      .then(([catalog, wl]) => {
        if (!active) return;
        setData(catalog);
        setWatchlistIds(new Set(wl.map((w) => w.id)));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [normalizedCat, search.q, genre, sort, page]);

  const handleSubmitSearch = (q: string) => {
    setPage(1);
    void navigate({
      to: '/browse/$category',
      params: { category: normalizedCat },
      search: q ? { q } : {},
    });
  };

  const titleMap: Record<string, string> = {
    all: 'Browse',
    movie: 'Movies',
    tv: 'TV Series',
    anime: 'Anime',
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold tracking-[-0.03em] text-white">
            {titleMap[normalizedCat]}
          </h1>
          <p className="mt-0.5 text-[14px] text-[#ebebf5]/55">
            {search.q
              ? `Results for “${search.q}”`
              : 'Browse titles and play via multi-source embeds or HLS.js.'}
          </p>
        </div>
      </div>

      {/* Flat Frosted Filter Bar */}
      <div className="hig-frosted relative z-20 space-y-3.5 rounded-[18px] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="hig-segmented inline-flex flex-wrap rounded-[12px] p-1">
            {(['all', 'movie', 'tv', 'anime'] as const).map((cat) => (
              <Link
                key={cat}
                to="/browse/$category"
                params={{ category: cat }}
                search={search.q ? { q: search.q } : {}}
                className={`rounded-[9px] px-3.5 py-1.5 text-[13px] font-medium capitalize transition ${
                  normalizedCat === cat
                    ? 'hig-segmented-active font-semibold'
                    : 'text-[#ebebf5]/60 hover:text-white'
                }`}
              >
                {cat === 'tv' ? 'Series' : cat}
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-60 sm:w-64">
              <SearchAutocomplete
                category={normalizedCat}
                initialValue={search.q ?? ''}
                placeholder="Search titles or typos…"
                inputClassName="h-9"
                onSubmitQuery={handleSubmitSearch}
              />
            </div>

            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              aria-label="Sort titles"
              className="hig-input h-9 rounded-full px-3.5 text-[13px]"
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id} className="bg-[#1c1c1e]">
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Clean Frosted Genre Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 hide-scrollbar">
          {GENRES.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => {
                setGenre(g);
                setPage(1);
              }}
              className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-medium transition ${
                genre === g
                  ? 'bg-white text-black'
                  : 'bg-white/[0.06] text-[#ebebf5]/65 hover:bg-white/[0.11] hover:text-white'
              }`}
            >
              {g === 'all' ? 'All Genres' : g}
            </button>
          ))}
        </div>
      </div>

      {data?.notice && (
        <div className="hig-frosted rounded-[14px] px-4 py-2.5 text-[12px] text-[#ebebf5]/60">
          {data.notice}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] animate-pulse rounded-[14px] bg-white/[0.06]" />
          ))}
        </div>
      ) : data && data.items.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {data.items.map((item) => (
              <MediaCard key={item.id} item={item} bookmarked={watchlistIds.has(item.id)} />
            ))}
          </div>

          <div className="flex items-center justify-center gap-3 pt-4">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="hig-pill inline-flex items-center gap-1 rounded-full px-4 py-2 text-[13px] font-medium text-white disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>
            <span className="text-[13px] text-[#ebebf5]/55">Page {page}</span>
            <button
              type="button"
              disabled={!data.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="hig-pill inline-flex items-center gap-1 rounded-full px-4 py-2 text-[13px] font-medium text-white disabled:opacity-35"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </>
      ) : (
        <div className="hig-frosted rounded-[18px] p-12 text-center">
          <p className="text-[15px] font-semibold text-white">No titles found</p>
          <p className="mt-1 text-[13px] text-[#ebebf5]/55">
            Try clearing your genre filter or searching another keyword.
          </p>
        </div>
      )}
    </div>
  );
}
