import { useEffect, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Star,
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
import { toast } from '@/lib/toast';

export function WatchPage() {
  const { type, id } = useParams({ from: '/watch/$type/$id' });
  const mediaType: MediaType = type === 'tv' || type === 'anime' ? type : 'movie';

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

  const hasEpisodes = detail.mediaType === 'tv' || detail.mediaType === 'anime';
  const currentEpisodeMeta = detail.episodes.find((ep) => ep.episodeNumber === episode);
  const canGoNext =
    hasEpisodes && detail.episodes.some((ep) => ep.episodeNumber === episode + 1);

  return (
    <div className="space-y-6 pb-12">
      {/* Minimal HIG Back Navigation & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/browse/$category"
          params={{ category: detail.mediaType }}
          className="inline-flex items-center gap-1 text-[14px] font-medium text-[#0a84ff] hover:underline"
        >
          <ChevronLeft className="h-4 w-4" />
          {detail.mediaType === 'tv' ? 'Series' : detail.mediaType === 'anime' ? 'Anime' : 'Movies'}
        </Link>

        <div className="flex items-center gap-2">
          {canGoNext && (
            <button
              type="button"
              onClick={() => setEpisode((e) => e + 1)}
              className="hig-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-white"
            >
              Next Episode
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
          <PlaylistPickerButton media={detail} />
          <button
            type="button"
            onClick={handleToggleWatchlist}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition ${
              bookmarked
                ? 'bg-white text-black'
                : 'hig-pill text-white'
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
      <div className={`grid gap-6 ${hasEpisodes ? 'lg:grid-cols-12' : ''}`}>
        <div className={hasEpisodes ? 'lg:col-span-8 xl:col-span-9' : ''}>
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
          <aside className="hig-frosted flex max-h-[650px] flex-col rounded-[20px] p-4 lg:col-span-4 xl:col-span-3">
            <div className="mb-3 flex items-center justify-between gap-2 px-1">
              <h2 className="text-[15px] font-semibold text-white">Episodes</h2>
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
                    <option key={s.seasonNumber} value={s.seasonNumber} className="bg-[#1c1c1e]">
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex-1 divide-y divide-white/[0.06] overflow-y-auto pr-1">
              {detail.episodes.map((ep) => {
                const isActive = ep.episodeNumber === episode;
                return (
                  <button
                    key={`${ep.seasonNumber}-${ep.episodeNumber}`}
                    type="button"
                    onClick={() => setEpisode(ep.episodeNumber)}
                    className={`flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2.5 text-left transition ${
                      isActive
                        ? 'bg-white/[0.14] text-white'
                        : 'text-[#ebebf5]/75 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[12px] font-semibold ${
                        isActive ? 'bg-white text-black' : 'bg-white/[0.08] text-[#ebebf5]/75'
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
      <section className="hig-frosted grid gap-6 rounded-[20px] p-6 md:grid-cols-12">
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
            <h1 className="text-[26px] font-bold tracking-[-0.025em] text-white">
              {detail.title}
            </h1>
            {hasEpisodes && (
              <span className="text-[13px] font-medium text-[#ebebf5]/60">
                {detail.mediaType === 'tv'
                  ? `Season ${season}, Episode ${episode}`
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
                  className="rounded-full bg-white/[0.07] px-3 py-1 text-[12px] font-medium text-[#ebebf5]/75"
                >
                  {g}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
