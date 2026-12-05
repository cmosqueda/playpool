import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Star,
  User,
  Users,
} from 'lucide-react';
import type { AudioTrack, MediaDetail, MediaType, ProviderResolveResponse } from '@shared/types';
import { fetchMediaDetail, fetchResolvedProviders } from '@/lib/api';
import {
  getPreferences,
  getWatchHistoryItem,
  isInWatchlist,
  toggleWatchlist,
} from '@/lib/storage';
import { MultiSourcePlayer } from '@/components/MultiSourcePlayer';
import { PlaylistPickerButton } from '@/components/PlaylistPickerButton';
import { getLastBrowseState } from '@/pages/BrowsePage';
import { toast } from '@/lib/toast';

export function WatchPage() {
  const { type, id } = useParams({ from: '/watch/$type/$id' });
  const mediaType: MediaType = type === 'tv' || type === 'anime' ? type : 'movie';
  const backBrowseSearch = useMemo(() => getLastBrowseState(mediaType), [mediaType]);

  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [resolved, setResolved] = useState<ProviderResolveResponse | null>(null);
  const [season, setSeason] = useState<number>(1);
  const [episode, setEpisode] = useState<number>(1);
  const [audio, setAudio] = useState<AudioTrack>(() => getPreferences().preferredAudio);
  const [bookmarked, setBookmarked] = useState<boolean>(false);
  const [resumeSeconds, setResumeSeconds] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const itemId = `${mediaType}:${id}`;

    Promise.all([getWatchHistoryItem(itemId), isInWatchlist(itemId)]).then(([hist, saved]) => {
      if (!active) return;
      setBookmarked(saved);
      if (hist) {
        if (hist.season > 0) setSeason(hist.season);
        if (hist.episode > 0) setEpisode(hist.episode);
        if (hist.audio) setAudio(hist.audio);
        setResumeSeconds(hist.progressSeconds || 0);
      }
    });

    return () => {
      active = false;
    };
  }, [mediaType, id]);

  useEffect(() => {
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

  useEffect(() => {
    if (!detail) return;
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
        if (active) setResolved(res);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [detail, mediaType, season, episode, audio]);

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

  if (loading && !detail) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-7 w-7 animate-spin text-white/75" />
        <p className="text-[13px] text-[#ebebf5]/55">Loading…</p>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="hig-frosted mx-auto max-w-lg rounded-[20px] p-8 text-center">
        <p className="text-[16px] font-semibold text-white">{error ?? 'Title not found.'}</p>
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
    detail.mediaType === 'anime' &&
    detail.format === 'MOVIE' &&
    detail.episodes.length <= 1;
  const hasEpisodes = detail.mediaType === 'tv' || (detail.mediaType === 'anime' && !isAnimeMovie);
  const currentEpisodeMeta = detail.episodes.find((ep) => ep.episodeNumber === episode);
  const canGoNext =
    hasEpisodes && detail.episodes.some((ep) => ep.episodeNumber === episode + 1);

  return (
    <div className="space-y-6 pb-12">
      {/* Minimal HIG Back Navigation & Actions (restores exact Browse page & filters!) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/browse/$category"
          params={{ category: detail.mediaType }}
          search={backBrowseSearch}
          className="inline-flex items-center gap-1 text-[14px] font-medium text-[#7dd3fc] hover:text-[#bae6fd] hover:underline"
        >
          <ChevronLeft className="h-4 w-4" />
          {detail.mediaType === 'tv' ? 'Series' : detail.mediaType === 'anime' ? 'Anime' : 'Movies'}
          {backBrowseSearch.page && backBrowseSearch.page > 1 ? ` · Page ${backBrowseSearch.page}` : ''}
        </Link>

        <div className="flex items-center gap-2">
          {canGoNext && (
            <button
              type="button"
              onClick={() => setEpisode((e) => e + 1)}
              className="hig-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-[#f0f7ff]"
            >
              Next Episode
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
          <PlaylistPickerButton media={detail} />
          <button
            type="button"
            onClick={handleToggleWatchlist}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-semibold transition ${
              bookmarked
                ? 'hig-btn-opal'
                : 'hig-pill text-[#f0f7ff]'
            }`}
          >
            {bookmarked ? (
              <>
                <Check className="h-3.5 w-3.5" />
                In Up Next
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Up Next
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Cinema Grid */}
      <div className={`grid grid-cols-1 gap-6 ${hasEpisodes ? 'lg:grid-cols-12' : ''}`}>
        <div className={hasEpisodes ? 'min-w-0 lg:col-span-8 xl:col-span-9' : 'min-w-0'}>
          <MultiSourcePlayer
            media={detail}
            resolved={resolved}
            season={season}
            episode={episode}
            audio={audio}
            onAudioChange={setAudio}
            initialTimeSeconds={resumeSeconds}
          />
        </div>

        {hasEpisodes && (
          <aside className="hig-frosted flex max-h-[420px] flex-col rounded-[20px] p-3.5 sm:max-h-[650px] sm:p-4 lg:col-span-4 xl:col-span-3">
            <div className="mb-3 flex items-center justify-between gap-2 px-1">
              <h2 className="text-[15px] font-semibold text-white">
                Episodes <span className="text-[12px] font-normal text-[#c8e3fa]/50">({detail.episodes.length})</span>
              </h2>
              {detail.mediaType === 'tv' && detail.seasons.length > 1 && (
                <select
                  value={season}
                  onChange={(e) => {
                    setSeason(Number(e.target.value));
                    setEpisode(1);
                  }}
                  className="hig-input rounded-[10px] px-2.5 py-1 text-[12px]"
                >
                  {detail.seasons.map((s) => (
                    <option key={s.seasonNumber} value={s.seasonNumber} className="bg-[#0c1b30]">
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex-1 divide-y divide-[#94d8ff]/[0.08] overflow-y-auto pr-1">
              {detail.episodes.map((ep) => {
                const isActive = ep.episodeNumber === episode;
                return (
                  <button
                    key={`${ep.seasonNumber}-${ep.episodeNumber}`}
                    type="button"
                    onClick={() => setEpisode(ep.episodeNumber)}
                    className={`hig-press flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2.5 text-left transition ${
                      isActive
                        ? 'bg-[#38bdf8]/20 text-[#f0f9ff] ring-1 ring-[#7dd3fc]/25'
                        : 'text-[#c8e3fa]/75 hover:bg-[#7dd3fc]/[0.07] hover:text-[#f0f7ff]'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[12px] font-semibold ${
                        isActive ? 'bg-[#38bdf8] text-[#031320]' : 'bg-[#7dd3fc]/[0.1] text-[#c8e3fa]/80'
                      }`}
                    >
                      {ep.episodeNumber}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-[13px] font-medium">{ep.title}</p>
                      {ep.durationMinutes ? (
                        <p className="text-[11px] text-[#ebebf5]/45">{ep.durationMinutes} min</p>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      {/* Flat Frosted Metadata Sheet */}
      <section className="hig-frosted grid grid-cols-1 gap-6 rounded-[20px] p-4 sm:p-6 md:grid-cols-12">
        {detail.posterUrl && (
          <div className="hidden md:col-span-3 md:block lg:col-span-2">
            <img
              src={detail.posterUrl}
              alt={detail.title}
              referrerPolicy="no-referrer"
              className="w-full rounded-[12px] object-cover ring-1 ring-white/[0.1]"
            />
          </div>
        )}
        <div
          className={
            detail.posterUrl ? 'space-y-3 md:col-span-9 lg:col-span-10' : 'space-y-3 md:col-span-12'
          }
        >
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-[26px] font-bold tracking-[-0.025em] text-[#f0f7ff]">
              {detail.title}
            </h1>
            {(hasEpisodes || isAnimeMovie) && (
              <span className="rounded-full bg-[#38bdf8]/15 px-2.5 py-0.5 text-[12px] font-semibold text-[#7dd3fc]">
                {detail.mediaType === 'tv'
                  ? `Season ${season}, Episode ${episode}`
                  : isAnimeMovie
                    ? `Anime Film · ${audio.toUpperCase()}`
                    : `Episode ${episode} · ${audio.toUpperCase()}`}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#ebebf5]/60">
            {detail.releaseYear && <span>{detail.releaseYear}</span>}
            {detail.rating && (
              <>
                <span className="text-white/25">·</span>
                <span className="inline-flex items-center gap-1 text-white">
                  <Star className="h-3.5 w-3.5 fill-current text-[#ff9f0a]" />
                  {detail.rating.toFixed(1)}
                </span>
              </>
            )}
            {detail.status && (
              <>
                <span className="text-white/25">·</span>
                <span>{detail.status}</span>
              </>
            )}
            {detail.tmdbId && (
              <>
                <span className="text-white/25">·</span>
                <span className="text-[#ebebf5]/40">TMDB {detail.tmdbId}</span>
              </>
            )}
            {detail.anilistId && (
              <>
                <span className="text-white/25">·</span>
                <span className="text-[#ebebf5]/40">AniList {detail.anilistId}</span>
              </>
            )}
            {detail.malId && (
              <>
                <span className="text-white/25">·</span>
                <span className="text-[#ebebf5]/40">MAL {detail.malId}</span>
              </>
            )}
          </div>

          <p className="max-w-4xl text-[14px] leading-relaxed text-[#ebebf5]/75">
            {detail.overview}
          </p>

          {currentEpisodeMeta?.overview && (
            <div className="rounded-[12px] bg-white/[0.045] p-3.5 text-[13px] text-[#ebebf5]/70">
              <span className="font-semibold text-white">{currentEpisodeMeta.title}: </span>
              {currentEpisodeMeta.overview}
            </div>
          )}

          {detail.genres.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {detail.genres.map((g) => (
                <span
                  key={g}
                  className="rounded-full bg-[#7dd3fc]/[0.09] px-3 py-1 text-[12px] font-medium text-[#cfe7fc]/85 ring-1 ring-[#94d8ff]/[0.14]"
                >
                  {g}
                </span>
              ))}
            </div>
          )}

          {(detail.director || (detail.studios && detail.studios.length > 0)) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[12.5px] text-[#c8e3fa]/65">
              {detail.director && (
                <span>
                  Director: <strong className="font-medium text-[#f0f7ff]">{detail.director}</strong>
                </span>
              )}
              {detail.studios && detail.studios.length > 0 && (
                <span>
                  Studio:{' '}
                  <strong className="font-medium text-[#f0f7ff]">
                    {detail.studios.slice(0, 3).join(', ')}
                  </strong>
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Apple HIG Cast & Characters Shelf (lightweight, lazy-decoded portraits) */}
      {detail.cast && detail.cast.length > 0 && (
        <section className="hig-frosted hig-shelf space-y-4 rounded-[20px] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.015em] text-[#f0f7ff]">
              <Users className="h-4.5 w-4.5 text-[#7dd3fc]" />
              {detail.mediaType === 'anime' ? 'Characters & Voice Cast' : 'Top Cast'}
            </h2>
            <span className="text-[12px] text-[#c8e3fa]/50">
              {detail.cast.length} {detail.mediaType === 'anime' ? 'characters' : 'cast members'}
            </span>
          </div>

          <div className="flex gap-3.5 overflow-x-auto pb-1 hide-scrollbar">
            {detail.cast.map((member) => (
              <div
                key={member.id}
                className="hig-card-contain flex w-[112px] shrink-0 flex-col items-center gap-2 rounded-[16px] bg-[#7dd3fc]/[0.055] p-3 text-center ring-1 ring-[#94d8ff]/[0.11]"
              >
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#0b1829] ring-1 ring-[#94d8ff]/20">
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
                    <User className="h-7 w-7 text-[#7dd3fc]/40" />
                  )}
                </div>
                <div className="w-full space-y-0.5">
                  <p className="line-clamp-1 text-[12.5px] font-semibold text-[#f0f7ff]">
                    {member.name}
                  </p>
                  <p className="line-clamp-1 text-[11px] text-[#7dd3fc]/80">{member.role}</p>
                  {member.sublabel && (
                    <p className="line-clamp-1 text-[10.5px] text-[#c8e3fa]/55">
                      {member.sublabel}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
