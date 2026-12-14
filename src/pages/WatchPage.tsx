import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { liveQuery } from 'dexie';
import {
  Check,
  ChevronLeft,
  Play,
  Plus,
  Share2,
  Clapperboard,
  Star,
  User,
} from 'lucide-react';
import type { AudioTrack, MediaDetail, MediaType, ProviderResolveResponse } from '@shared/types';
import { fetchMediaDetail, fetchResolvedProviders } from '@/lib/api';
import {
  getPreferences,
  getEpisodePlayback,
  getWatchHistoryItem,
  isInWatchlist,
  listSavedEpisodes,
  resetWatchProgress,
  toggleWatchlist,
  type EpisodePlaybackEntry,
  type WatchHistoryEntry,
} from '@/lib/storage';
import { MultiSourcePlayer } from '@/components/MultiSourcePlayer';
import { BrandLoader } from '@/components/BrandLoader';
import { PlayerOverlay } from '@/components/PlayerOverlay';
import { SimilarShelf } from '@/components/SimilarShelf';
import { TrailerModal } from '@/components/TrailerModal';
import { PlaylistPickerButton } from '@/components/PlaylistPickerButton';
import { EpisodePagination } from '@/components/EpisodePagination';
import { EpisodeSearch } from '@/components/EpisodeSearch';
import { EpisodeOrderSelect } from '@/components/EpisodeOrderSelect';
import { EpisodeBookmarkButton } from '@/components/EpisodeBookmarkButton';
import { BookmarkButton } from '@/components/BookmarkButton';
import { getLastBrowseState } from '@/pages/BrowsePage';
import { toast } from '@/lib/toast';
import { sharpenPoster } from '@/lib/images';
import { episodeKey, filterEpisodes, paginateEpisodes, sortEpisodes, type EpisodeOrder } from '@/lib/episodes';

type DetailTab = 'episodes' | 'cast' | 'details';
const NO_EPISODE_BOOKMARKS: ReadonlySet<string> = new Set();

/** A title watched to within a minute of the end starts from the beginning next time. */
function resumePoint(hist: Pick<WatchHistoryEntry, 'progressSeconds' | 'durationSeconds'> | null | undefined): number {
  if (!hist || hist.progressSeconds < 30) return 0;
  if (hist.durationSeconds > 0 && hist.progressSeconds >= hist.durationSeconds - 60) return 0;
  return hist.progressSeconds;
}

function formatResume(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}

export function WatchPage() {
  const { type, id } = useParams({ from: '/watch/$type/$id' });
  const search = useSearch({ from: '/watch/$type/$id' });
  const navigate = useNavigate();
  const mediaType: MediaType = type === 'tv' || type === 'anime' ? type : 'movie';
  const linkedEpisode = mediaType === 'movie' ? undefined : search.episode;
  const linkedSeason = linkedEpisode === undefined ? undefined : (search.season ?? 1);
  const backBrowseSearch = useMemo(() => getLastBrowseState(mediaType), [mediaType]);

  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [providerLookup, setProviderLookup] = useState<{
    key: string;
    result: ProviderResolveResponse | null;
  } | null>(null);
  const [season, setSeason] = useState(linkedSeason ?? 1);
  const [episode, setEpisode] = useState(linkedEpisode ?? 1);
  const [audio, setAudio] = useState<AudioTrack>(() => getPreferences().preferredAudio);
  const [bookmarked, setBookmarked] = useState<boolean>(false);
  const [resumeSeconds, setResumeSeconds] = useState<number>(0);
  const [resumeDuration, setResumeDuration] = useState<number>(0);
  const historyRef = useRef<WatchHistoryEntry | null>(null);
  const catalogDetailRef = useRef<{ id: string; season: number; media: MediaDetail } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<boolean>(false);
  const [historyLoadedFor, setHistoryLoadedFor] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab | null>(null);
  const [episodeSearch, setEpisodeSearch] = useState('');
  const [episodeOrder, setEpisodeOrder] = useState<EpisodeOrder>('oldest');
  const [episodePage, setEpisodePage] = useState({ season: 1, page: 1 });
  const [episodeBookmarks, setEpisodeBookmarks] = useState<{ mediaId: string; keys: Set<string> } | null>(null);
  const episodeHeadingRef = useRef<HTMLHeadingElement>(null);
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [trailerOpen, setTrailerOpen] = useState<boolean>(false);

  // A different title always starts on its details page.
  useEffect(() => {
    setPlaying(false);
    setTab(null);
    setEpisodeSearch('');
    setEpisodePage({ season: 1, page: 1 });
    setOverviewOpen(false);
    setTrailerOpen(false);
  }, [mediaType, id, linkedSeason, linkedEpisode]);

  useEffect(() => {
    let active = true;
    const itemId = `${mediaType}:${id}`;
    if (linkedSeason !== undefined && linkedEpisode !== undefined) {
      setSeason(linkedSeason);
      setEpisode(linkedEpisode);
      setResumeSeconds(0);
      setResumeDuration(0);
    }

    const linkedPosition = linkedSeason !== undefined && linkedEpisode !== undefined
      ? getEpisodePlayback(itemId, linkedSeason, linkedEpisode)
      : undefined;
    Promise.all([getWatchHistoryItem(itemId), isInWatchlist(itemId), linkedPosition]).then(([hist, saved, position]) => {
      if (!active) return;
      setHistoryLoadedFor(itemId);
      setBookmarked(saved);
      historyRef.current = hist ?? null;
      if (linkedEpisode !== undefined) {
        if (hist?.season === linkedSeason && hist?.episode === linkedEpisode && hist.audio) setAudio(hist.audio);
        setResumeSeconds(resumePoint(position));
        setResumeDuration(position?.durationSeconds ?? 0);
      } else if (hist) {
        if (hist.season > 0) setSeason(hist.season);
        if (hist.episode > 0) setEpisode(hist.episode);
        if (hist.audio) setAudio(hist.audio);
        setResumeSeconds(resumePoint(hist));
        setResumeDuration(hist.durationSeconds || 0);
      }
    });

    return () => {
      active = false;
    };
  }, [mediaType, id, linkedSeason, linkedEpisode]);

  const detailId = detail?.id;
  useEffect(() => {
    if (!detailId || mediaType === 'movie') return;
    const subscription = liveQuery(() => listSavedEpisodes(detailId)).subscribe({
      next: (items) => setEpisodeBookmarks({
        mediaId: detailId,
        keys: new Set(items.map((item) => episodeKey(item.season, item.episode))),
      }),
      error: () => setEpisodeBookmarks(null),
    });
    return () => subscription.unsubscribe();
  }, [detailId, mediaType]);

  useEffect(() => {
    const catalogDetail = catalogDetailRef.current;
    catalogDetailRef.current = null;
    if (catalogDetail?.id === id && catalogDetail.season === season && catalogDetail.media.mediaType === mediaType) {
      setLoading(false);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    fetchMediaDetail(mediaType, id, season)
      .then((res) => {
        if (!active) return;
        setDetail(res);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [mediaType, id, season]);

  // "Watch Now" opens the player once the saved position and the right season are in.
  useEffect(() => {
    if (!search.play || loading || !detail || detail.id !== `${mediaType}:${id}`) return;
    if (historyLoadedFor !== detail.id) return;
    if (detail.mediaType === 'tv' && detail.episodes[0] && detail.episodes[0].seasonNumber !== season) return;
    setPlaying(true);
    // Drop the flag so closing the player, refreshing or going back doesn't reopen it.
    void navigate({
      to: '/watch/$type/$id',
      params: { type, id },
      search: { season: search.season, episode: search.episode },
      replace: true,
    });
  }, [search, loading, detail, historyLoadedFor, season, mediaType, type, id, navigate]);

  const providerLookupKey = detail
    ? JSON.stringify([mediaType, id, detail.externalId, season, episode, audio])
    : null;
  const currentLookup = providerLookup?.key === providerLookupKey ? providerLookup : null;

  useEffect(() => {
    if (!detail || !providerLookupKey) return;
    let active = true;

    fetchResolvedProviders({
      type: mediaType,
      id: detail.externalId,
      season,
      episode,
      audio,
      tmdbId: detail.tmdbId,
      malId: detail.malId,
      anilistId: detail.anilistId,
      format: detail.format,
    })
      .then((res) => {
        if (active) setProviderLookup({ key: providerLookupKey, result: res });
      })
      .catch(() => {
        if (active) setProviderLookup({ key: providerLookupKey, result: null });
      });

    return () => {
      active = false;
    };
  }, [detail, mediaType, season, episode, audio, providerLookupKey]);

  const handleToggleWatchlist = async () => {
    if (!detail) return;
    const saved = await toggleWatchlist(detail);
    setBookmarked(saved);
    if (saved) {
      toast.success('Added to Up Next', detail.title);
    } else {
      toast.info('Removed from Up Next', detail.title);
    }
  };

  const handleShare = async () => {
    if (!detail) return;
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: detail.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied', detail.title);
      }
    } catch {
      // share sheet dismissed
    }
  };

  // Back on the details page, pick up the position the player just saved so Resume is current.
  const closePlayer = useCallback(() => {
    setPlaying(false);
    window.setTimeout(() => {
      void getWatchHistoryItem(`${mediaType}:${id}`).then((hist) => {
        if (!hist) return;
        historyRef.current = hist;
        setResumeSeconds(resumePoint(hist));
        setResumeDuration(hist.durationSeconds || 0);
        if (hist.season > 0) setSeason(hist.season);
        if (hist.episode > 0) setEpisode(hist.episode);
      });
    }, 400);
  }, [mediaType, id]);

  const startOver = useCallback(() => {
    setResumeSeconds(0);
    const saved = historyRef.current;
    if (saved?.id === `${mediaType}:${id}` && saved.season === season && saved.episode === episode) {
      historyRef.current = { ...saved, progressSeconds: 0 };
    }
    void resetWatchProgress(`${mediaType}:${id}`, mediaType === 'movie' ? undefined : { season, episode });
  }, [mediaType, id, season, episode]);
  const closeTrailer = useCallback(() => setTrailerOpen(false), []);

  if (loading && !detail) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <BrandLoader label="Loading details…" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="hig-frosted mx-auto max-w-lg rounded-[20px] p-8 text-center">
        <p className="text-[16px] font-semibold text-(--c-white)">{error ?? 'Title not found.'}</p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-[13px] font-semibold text-black"
        >
          <ChevronLeft className="h-4 w-4" />
          Back to Home
        </Link>
      </div>
    );
  }

  const isAnimeMovie =
    detail.mediaType === 'anime' && detail.format === 'MOVIE' && detail.episodes.length <= 1;
  const hasEpisodes = detail.mediaType === 'tv' || (detail.mediaType === 'anime' && !isAnimeMovie);
  const hasCast = Boolean(detail.cast && detail.cast.length > 0);
  const currentEpisodeMeta = detail.episodes.find((ep) => ep.seasonNumber === season && ep.episodeNumber === episode);
  const episodeResults = sortEpisodes(filterEpisodes(detail.episodes, episodeSearch), episodeOrder);
  const searchingEpisodes = Boolean(episodeSearch.trim());
  const episodeList = paginateEpisodes(episodeResults, episodePage.season === season ? episodePage.page : 1);
  const savedEpisodeKeys = episodeBookmarks?.mediaId === detail.id ? episodeBookmarks.keys : NO_EPISODE_BOOKMARKS;
  const changeEpisodeOrder = (order: EpisodeOrder) => {
    setEpisodeOrder(order);
    setEpisodePage({ season, page: 1 });
  };

  const tabs: { key: DetailTab; label: string }[] = [
    ...(hasEpisodes ? [{ key: 'episodes' as const, label: 'Episodes' }] : []),
    ...(hasCast
      ? [{ key: 'cast' as const, label: detail.mediaType === 'anime' ? 'Characters' : 'Cast' }]
      : []),
    { key: 'details', label: 'Details' },
  ];
  const activeTab: DetailTab = tab && tabs.some((t) => t.key === tab) ? tab : tabs[0].key;

  const typeLabel =
    detail.mediaType === 'tv' ? 'Series' : detail.mediaType === 'anime' ? (isAnimeMovie ? 'Anime Film' : 'Anime') : 'Movie';
  const seasonLabel =
    detail.mediaType === 'tv' && detail.seasons.length > 0
      ? `${detail.seasons.length} Season${detail.seasons.length > 1 ? 's' : ''}`
      : detail.mediaType === 'anime' && !isAnimeMovie && detail.episodes.length > 0
        ? `${detail.episodes.length} Episodes`
        : null;
  const episodeLabel = hasEpisodes
    ? detail.mediaType === 'tv'
      ? `S${season} · E${episode}`
      : `Episode ${episode} · ${audio.toUpperCase()}`
    : isAnimeMovie
      ? `Film · ${audio.toUpperCase()}`
      : '';
  const resumeEpisodeLabel = detail.mediaType === 'tv' ? episodeLabel : `Episode ${episode}`;
  const playLabel =
    resumeSeconds > 30
      ? `Resume${hasEpisodes ? ` ${resumeEpisodeLabel}` : ''} · ${formatResume(resumeSeconds)}`
      : hasEpisodes
        ? `Play ${episodeLabel.split(' · ').slice(0, 2).join(' · ')}`
        : 'Play Film';

  const playEpisode = (n: number, nextSeason = season, nextDetail?: MediaDetail, position?: EpisodePlaybackEntry) => {
    const saved = historyRef.current;
    const sameEpisode = saved?.id === detail.id && saved.season === nextSeason && saved.episode === n;
    const resume = position ?? (sameEpisode ? saved : undefined);
    if (nextSeason !== season && nextDetail) {
      catalogDetailRef.current = { id, season: nextSeason, media: nextDetail };
      setDetail(nextDetail);
    }
    setSeason(nextSeason);
    setEpisode(n);
    setResumeSeconds(resumePoint(resume));
    setResumeDuration(resume?.durationSeconds ?? 0);
    setPlaying(true);
  };

  const overviewLong = detail.overview.length > 180;

  return (
    <div className="-mt-4 pb-14 md:mt-0">
      {/* Backdrop hero */}
      <div className="relative -mx-4 h-[52svh] min-h-[360px] overflow-hidden sm:-mx-6 md:mx-0 md:h-[520px] md:rounded-[28px]">
        {(detail.backdropUrl || detail.posterUrl) && (
          <picture>
            {detail.backdropUrl && (
              <source media="(min-aspect-ratio: 1/1)" srcSet={detail.backdropUrl} />
            )}
            <img
              src={sharpenPoster(detail.posterUrl) ?? detail.backdropUrl ?? undefined}
              alt=""
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-[50%_20%]"
            />
          </picture>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-(--c-bg) via-(--c-bg)/55 to-(--c-bg)/10" />
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-(--c-bg)/70 to-transparent" />

        <Link
          to="/browse/$category"
          params={{ category: detail.mediaType }}
          search={backBrowseSearch}
          aria-label="Back"
          className="hig-pill hig-press absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-10 inline-flex h-10 items-center gap-1 rounded-full pl-2.5 pr-4 text-[13.5px] font-semibold text-(--c-white) backdrop-blur-md sm:left-6 md:left-6 md:top-6"
        >
          <ChevronLeft className="h-[18px] w-[18px]" />
          {detail.mediaType === 'tv' ? 'Series' : detail.mediaType === 'anime' ? 'Anime' : 'Movies'}
        </Link>
      </div>

      {/* Title block overlaps the artwork */}
      <div className="relative z-10 -mt-28 px-0 md:-mt-52 md:px-8">
        <div className="max-w-3xl space-y-3.5">
          <span className="inline-flex rounded-md bg-(--c-primary) px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-[0.06em] text-(--c-on-primary)">
            {typeLabel}
          </span>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-(--c-white) md:text-[44px]">
              {detail.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-(--c-label)/70">
            {detail.rating ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-(--c-white)/[0.1] px-2 py-0.5 font-semibold text-(--c-white)">
                <Star className="h-3.5 w-3.5 fill-current text-[#fbbf24]" />
                {detail.rating.toFixed(1)}
              </span>
            ) : null}
            {detail.releaseYear && <span>{detail.releaseYear}</span>}
            {detail.genres.length > 0 && (
              <>
                <span className="text-(--c-white)/25">•</span>
                <span>{detail.genres.slice(0, 3).join(' / ')}</span>
              </>
            )}
            {seasonLabel && (
              <>
                <span className="text-(--c-white)/25">•</span>
                <span>{seasonLabel}</span>
              </>
            )}
            {detail.status && (
              <>
                <span className="text-(--c-white)/25">•</span>
                <span>{detail.status}</span>
              </>
            )}
          </div>
        </div>

        <div className="mt-5 max-w-3xl space-y-5">
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="hig-btn-opal hig-press flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[16px] px-6 text-[16px] font-semibold md:w-auto md:min-w-[260px] md:rounded-full"
          >
            <Play className="h-[18px] w-[18px] fill-current" />
            {playLabel}
          </button>

          {resumeSeconds > 30 && (
            <div className="flex items-center gap-3 md:max-w-[26rem]">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-(--c-white)/15">
                <div
                  className="h-full rounded-full bg-(--c-primary)"
                  style={{
                    width: `${resumeDuration > 0 ? Math.min(100, Math.max(3, (resumeSeconds / resumeDuration) * 100)) : 12}%`,
                  }}
                />
              </div>
              <span className="text-[12px] tabular-nums text-(--c-label)/60">
                {formatResume(resumeSeconds)}
                {resumeDuration > 0 ? ` of ${formatResume(resumeDuration)}` : ''}
              </span>
              <button
                type="button"
                onClick={startOver}
                className="text-[12px] font-semibold text-(--c-accent) hover:underline"
              >
                Start over
              </button>
            </div>
          )}

          <div>
            <p
              className={`text-[14.5px] leading-relaxed text-(--c-label)/70 ${
                overviewOpen ? '' : 'line-clamp-3'
              }`}
            >
              {detail.overview}
            </p>
            {overviewLong && (
              <button
                type="button"
                onClick={() => setOverviewOpen((o) => !o)}
                className="mt-1 text-[13.5px] font-semibold text-(--c-accent) hover:underline"
              >
                {overviewOpen ? 'Show less' : 'Read more'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-b border-(--c-white)/[0.08] pb-5">
            <button
              type="button"
              onClick={handleToggleWatchlist}
              className={`hig-press inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold ${
                bookmarked ? 'hig-btn-opal' : 'hig-pill text-(--c-white)'
              }`}
            >
              {bookmarked ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {bookmarked ? 'In Up Next' : 'Up Next'}
            </button>
            {detail.trailer && (
              <button
                type="button"
                onClick={() => setTrailerOpen(true)}
                className="hig-pill hig-press inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold text-(--c-white)"
              >
                <Clapperboard className="h-4 w-4" />
                Trailer
              </button>
            )}
            <PlaylistPickerButton media={detail} />
            <button
              type="button"
              onClick={() => void handleShare()}
              className="hig-pill hig-press inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold text-(--c-white)"
            >
              <Share2 className="h-4 w-4" />
              Share
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-5">
          <div role="tablist" className="flex items-center gap-6 border-b border-(--c-white)/[0.08]">
            {tabs.map((t) => {
              const active = t.key === activeTab;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.key)}
                  className={`relative pb-3 text-[15px] font-semibold transition-colors duration-200 ${
                    active ? 'text-(--c-white)' : 'text-(--c-label)/45 hover:text-(--c-label)/75'
                  }`}
                >
                  {t.label}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-px h-[2.5px] origin-center rounded-full bg-(--c-primary) transition-transform duration-300 ease-[var(--hig-sheet)] ${
                      active ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div key={activeTab} className="hig-view-fade pt-5">
            {activeTab === 'episodes' && (
              <section>
                <div className="mb-3 grid items-center gap-2 min-[420px]:grid-cols-[minmax(0,1fr)_auto] sm:flex sm:flex-wrap">
                  <h2
                    ref={episodeHeadingRef}
                    tabIndex={-1}
                    aria-live="polite"
                    className="flex-1 scroll-mt-20 text-[15px] font-semibold text-(--c-white)"
                  >
                    {loading ? 'Loading episodes…' : searchingEpisodes
                      ? `${episodeResults.length} of ${detail.episodes.length} episodes`
                      : `${detail.episodes.length} Episodes`}
                  </h2>
                  <div className="flex flex-wrap gap-2 min-[420px]:justify-end">
                    {detail.mediaType === 'tv' && detail.seasons.length > 1 && (
                      <select
                        value={season}
                        aria-label="Season"
                        onChange={(e) => {
                          const nextSeason = Number(e.target.value);
                          setSeason(nextSeason);
                          setEpisodePage({ season: nextSeason, page: 1 });
                          setEpisode(1);
                          setResumeSeconds(0);
                        }}
                        className="hig-input h-11 min-w-0 max-w-28 rounded-[10px] px-2.5 text-[13px] sm:max-w-40"
                      >
                        {detail.seasons.map((s) => (
                          <option key={s.seasonNumber} value={s.seasonNumber} className="bg-(--c-surface)">
                            {s.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <EpisodeOrderSelect value={episodeOrder} onChange={changeEpisodeOrder} />
                  </div>
                  <div className="col-span-full w-full sm:w-72">
                    <EpisodeSearch
                      value={episodeSearch}
                      onChange={(value) => {
                        setEpisodeSearch(value);
                        setEpisodePage({ season, page: 1 });
                      }}
                    />
                  </div>
                </div>

                {!loading && episodeResults.length === 0 && (
                  <p className="py-3 text-[14px] text-(--c-label)/70">
                    {searchingEpisodes ? 'No episodes match your search.' : 'No episodes are available.'}
                  </p>
                )}
                <div className="grid gap-1 md:grid-cols-2 md:gap-x-4">
                  {!loading && episodeList.items.map((ep) => {
                    const isActive = ep.episodeNumber === episode;
                    const still = ep.stillUrl ?? detail.backdropUrl ?? detail.posterUrl;
                    return (
                      <div key={episodeKey(ep.seasonNumber, ep.episodeNumber)} className="flex min-w-0 items-center">
                        <button
                          type="button"
                          onClick={() => playEpisode(ep.episodeNumber)}
                          className={`hig-press hig-card-contain group flex min-w-0 flex-1 items-center gap-2.5 rounded-[16px] p-2.5 text-left transition-colors sm:gap-3.5 ${
                            isActive ? 'bg-(--c-primary)/[0.14] ring-1 ring-(--c-accent)/25' : 'hover:bg-(--c-white)/[0.05]'
                          }`}
                        >
                          <span className="hig-media relative aspect-video w-24 shrink-0 overflow-hidden rounded-[12px] bg-(--c-surface) sm:w-[132px]">
                            {still && (
                              <img
                                src={still}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-(--c-white) ring-1 ring-(--c-white)/50 transition-transform duration-200 group-hover:scale-110">
                                <Play className="ml-0.5 h-4 w-4 fill-current" />
                              </span>
                            </span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 text-[14px] font-semibold text-(--c-white)">
                              {ep.episodeNumber}. {ep.title}
                            </span>
                            {ep.durationMinutes ? (
                              <span className="mt-0.5 block text-[12px] text-(--c-label)/45">
                                {ep.durationMinutes} min
                              </span>
                            ) : null}
                            {ep.overview && (
                              <span className="mt-1 line-clamp-2 hidden text-[12.5px] leading-snug text-(--c-label)/50 sm:block">
                                {ep.overview}
                              </span>
                            )}
                          </span>
                        </button>
                        <EpisodeBookmarkButton
                          media={detail}
                          routeId={id}
                          item={ep}
                          season={season}
                          saved={savedEpisodeKeys.has(episodeKey(season, ep.episodeNumber))}
                        />
                      </div>
                    );
                  })}
                </div>
                {!loading && episodeList.pageCount > 1 && (
                  <div className="pt-3">
                    <EpisodePagination
                      page={episodeList.page}
                      pageCount={episodeList.pageCount}
                      onPageChange={(page) => {
                        setEpisodePage({ season, page });
                        episodeHeadingRef.current?.focus({ preventScroll: true });
                        episodeHeadingRef.current?.scrollIntoView({ block: 'start' });
                      }}
                    />
                  </div>
                )}
              </section>
            )}

            {activeTab === 'cast' && detail.cast && (
              <div className="flex gap-3.5 overflow-x-auto pb-1 hide-scrollbar">
                {detail.cast.map((member) => (
                  <div
                    key={member.id}
                    className="hig-card-contain flex w-[112px] shrink-0 flex-col items-center gap-2 rounded-[16px] bg-(--c-accent)/[0.055] p-3 text-center ring-1 ring-(--c-line)/[0.11]"
                  >
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--c-surface) ring-1 ring-(--c-line)/20">
                      {member.profileUrl ? (
                        <img
                          src={member.profileUrl}
                          alt={member.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <User className="h-7 w-7 text-(--c-accent)/40" />
                      )}
                    </div>
                    <div className="w-full space-y-0.5">
                      <p className="line-clamp-1 text-[12.5px] font-semibold text-(--c-text)">{member.name}</p>
                      <p className="line-clamp-1 text-[11px] text-(--c-accent)/80">{member.role}</p>
                      {member.sublabel && (
                        <p className="line-clamp-1 text-[10.5px] text-(--c-sub)/55">{member.sublabel}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'details' && (
              <dl className="grid gap-x-8 gap-y-4 text-[14px] sm:grid-cols-2">
                {currentEpisodeMeta?.overview && (
                  <div className="sm:col-span-2">
                    <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-(--c-label)/40">
                      Now selected · {currentEpisodeMeta.title}
                    </dt>
                    <dd className="mt-1 leading-relaxed text-(--c-label)/75">{currentEpisodeMeta.overview}</dd>
                  </div>
                )}
                {detail.genres.length > 0 && (
                  <div className="sm:col-span-2">
                    <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-(--c-label)/40">
                      Genres
                    </dt>
                    <dd className="mt-2 flex flex-wrap gap-1.5">
                      {detail.genres.map((g) => (
                        <span
                          key={g}
                          className="rounded-full bg-(--c-accent)/[0.09] px-3 py-1 text-[12px] font-medium text-(--c-sub)/85 ring-1 ring-(--c-line)/[0.14]"
                        >
                          {g}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
                {detail.director && <Fact label="Director" value={detail.director} />}
                {detail.studios && detail.studios.length > 0 && (
                  <Fact label="Studio" value={detail.studios.slice(0, 3).join(', ')} />
                )}
                {detail.releaseYear && <Fact label="Released" value={String(detail.releaseYear)} />}
                {detail.status && <Fact label="Status" value={detail.status} />}
                {detail.tmdbId && <Fact label="TMDB" value={String(detail.tmdbId)} muted />}
                {detail.anilistId && <Fact label="AniList" value={String(detail.anilistId)} muted />}
                {detail.malId && <Fact label="MyAnimeList" value={String(detail.malId)} muted />}
              </dl>
            )}
          </div>
        </div>
        <SimilarShelf media={detail} />
      </div>

      {trailerOpen && detail.trailer && (
        <TrailerModal trailer={detail.trailer} title={detail.title} onClose={closeTrailer} />
      )}

      {playing && (
        <PlayerOverlay title={detail.title} onClose={closePlayer}>
          {({ isFullscreen, toggleFullscreen, isLandscape, toggleOrientation }) => (
            <MultiSourcePlayer
              immersive
              chrome={{
                title: detail.title,
                subtitle: episodeLabel || undefined,
                onClose: closePlayer,
                bookmark: hasEpisodes ? (
                  <EpisodeBookmarkButton
                    key={episodeKey(season, episode)}
                    toolbar
                    media={detail}
                    routeId={id}
                    item={currentEpisodeMeta ?? { seasonNumber: season, episodeNumber: episode, title: `Episode ${episode}` }}
                    season={season}
                    saved={savedEpisodeKeys.has(episodeKey(season, episode))}
                  />
                ) : (
                  <BookmarkButton
                    toolbar
                    saved={bookmarked}
                    label={bookmarked ? 'Remove title from Up Next' : 'Save title to Up Next'}
                    onToggle={handleToggleWatchlist}
                  />
                ),
                isFullscreen,
                onToggleFullscreen: toggleFullscreen,
                isLandscape,
                onToggleOrientation: toggleOrientation,
              }}
              media={detail}
              resolved={currentLookup?.result ?? null}
              resolvingProviders={!currentLookup}
              episodeCatalog={hasEpisodes ? {
                routeId: id,
                order: episodeOrder,
                onOrderChange: changeEpisodeOrder,
                savedEpisodeKeys,
                onSelect: (nextSeason, nextEpisode, nextDetail, position) => {
                  playEpisode(nextEpisode, nextSeason, nextDetail, position);
                },
              } : undefined}
              season={season}
              episode={episode}
              audio={audio}
              onAudioChange={setAudio}
              initialTimeSeconds={resumeSeconds}
            />
          )}
        </PlayerOverlay>
      )}
    </div>
  );
}

function Fact({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div>
      <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-(--c-label)/40">{label}</dt>
      <dd className={`mt-1 ${muted ? 'text-(--c-label)/50' : 'text-(--c-text)'}`}>{value}</dd>
    </div>
  );
}
