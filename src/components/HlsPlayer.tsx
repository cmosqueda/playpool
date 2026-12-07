import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Play,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type { MediaType, SubtitleOption } from '@shared/types';
import { fetchSubtitleFileText, fetchSubtitleOptions } from '@/lib/api';
import type { PlaybackPosition } from '@/lib/episodes';
import { offsetCues, parseSubtitleFile, type SubCue } from '@/lib/subtitles';
import {
  validateClientHlsUrl,
  type CapturedHlsStream,
  type CapturedSubtitleTrack,
} from '@/lib/adShieldClient';
import { saveCustomHlsStream, saveMediaHlsStream } from '@/lib/storage';
import { toast } from '@/lib/toast';
import { useVideoBoost } from '@/lib/volumeBoost';
import { BrandLoader } from './BrandLoader';
import { SubtitleMenu, type SubtitleChoice } from './SubtitleMenu';
import { VolumeBoostControl } from './VolumeBoostControl';

interface QualityLevel {
  index: number;
  label: string;
}

interface HlsPlayerProps {
  initialUrl?: string | null;
  title?: string;
  mediaKey?: string;
  posterUrl?: string | null;
  refererHint?: string | null;
  initialTimeSeconds?: number;
  onProgress?: (currentTime: number, duration: number) => void;
  onPlaybackPosition?: (position: PlaybackPosition) => void;
  onEnded?: (currentTime: number, duration: number) => void;
  videoLocked?: boolean;
  playbackBar?: React.ReactNode;
  showUrlBar?: boolean;
  capturedStreams?: CapturedHlsStream[];
  onSelectCapturedStream?: (stream: CapturedHlsStream) => void;
  onSwitchToEmbed?: () => void;
  companionActive?: boolean;
  onStreamBound?: (url: string) => void;
  /** Subtitle tracks the Shield extension captured from the embed this stream came from. */
  capturedSubtitles?: CapturedSubtitleTrack[];
  /** Lets the server look up subtitles online for streams that carry none (needs a server key). */
  subtitleLookup?: { tmdbId: number; mediaType: MediaType; season: number; episode: number } | null;
}

interface HlsSubtitle {
  index: number;
  label: string;
}

const NO_SUBTITLES: CapturedSubtitleTrack[] = [];
const ENGLISH = /\b(english|eng|en)\b|^en[-_]/i;

function buildHlsProxyUrl(rawUrl: string, referer?: string | null): string {
  const params = new URLSearchParams({ url: rawUrl });
  if (referer) params.set('referer', referer);
  return `/api/hls/proxy?${params.toString()}`;
}

export function HlsPlayer({
  initialUrl = null,
  title = 'HLS Stream',
  mediaKey,
  posterUrl,
  refererHint,
  initialTimeSeconds = 0,
  onProgress,
  onPlaybackPosition,
  onEnded,
  videoLocked = false,
  playbackBar,
  showUrlBar = true,
  capturedStreams = [],
  onSelectCapturedStream,
  onSwitchToEmbed,
  companionActive = false,
  onStreamBound,
  capturedSubtitles = NO_SUBTITLES,
  subtitleLookup = null,
}: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastSavedRef = useRef<number>(0);

  const normalizedInitial = initialUrl?.trim() || '';
  const [streamUrl, setStreamUrl] = useState<string>(normalizedInitial);
  const [urlInput, setUrlInput] = useState<string>(normalizedInitial);
  const [useProxyRelay, setUseProxyRelay] = useState<boolean>(false);
  const [autoProxyTried, setAutoProxyTried] = useState<boolean>(false);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [currentResolution, setCurrentResolution] = useState<string>('Auto');
  const [loading, setLoading] = useState<boolean>(Boolean(normalizedInitial));
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const boost = useVideoBoost(videoRef, streamUrl);

  // ---- Subtitles: tracks inside the stream, captured from the embed, or found online ----
  const [hlsSubs, setHlsSubs] = useState<HlsSubtitle[]>([]);
  const [ccTracks, setCcTracks] = useState<HlsSubtitle[]>([]);
  const [onlineSubs, setOnlineSubs] = useState<SubtitleOption[]>([]);
  const [activeSub, setActiveSub] = useState<string>('off');
  const [subOffset, setSubOffset] = useState<number>(0);
  const [subTick, setSubTick] = useState(0);
  const extTracksRef = useRef(new Map<string, TextTrack>());
  const onlineCuesRef = useRef(new Map<string, SubCue[]>());
  const userChoseSubRef = useRef(false);

  const subtitleChoices = useMemo<SubtitleChoice[]>(
    () => [
      ...hlsSubs.map((t) => ({ key: `hls-${t.index}`, label: t.label, origin: 'stream' as const })),
      ...ccTracks.map((t) => ({ key: `cc-${t.index}`, label: t.label, origin: 'stream' as const })),
      ...capturedSubtitles.map((t) => ({ key: `cap-${t.id}`, label: t.label, origin: 'player' as const })),
      ...onlineSubs.map((t) => ({ key: `net-${t.id}`, label: t.label, origin: 'online' as const })),
    ],
    [hlsSubs, ccTracks, capturedSubtitles, onlineSubs]
  );

  // In-band captions (CEA-608/708) are added to the video by hls.js and are shown by default, so they
  // are listed like any other track and can be switched off.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const scan = () => {
      const caps = Array.from(video.textTracks).filter((t) => t.kind === 'captions');
      setCcTracks(caps.map((t, index) => ({ index, label: t.label ? `${t.label} (CC)` : `Captions ${index + 1}` })));
    };
    scan();
    video.textTracks.addEventListener('addtrack', scan);
    video.textTracks.addEventListener('removetrack', scan);
    return () => {
      video.textTracks.removeEventListener('addtrack', scan);
      video.textTracks.removeEventListener('removetrack', scan);
    };
  }, [streamUrl]);

  // A new stream or episode starts with a clean subtitle state.
  useEffect(() => {
    setHlsSubs([]);
    setOnlineSubs([]);
    setActiveSub('off');
    setSubOffset(0);
    userChoseSubRef.current = false;
    onlineCuesRef.current.clear();
  }, [streamUrl, mediaKey]);

  useEffect(() => {
    if (!subtitleLookup || !streamUrl) return;
    const controller = new AbortController();
    fetchSubtitleOptions(
      {
        tmdbId: subtitleLookup.tmdbId,
        type: subtitleLookup.mediaType,
        season: subtitleLookup.season,
        episode: subtitleLookup.episode,
      },
      controller.signal
    )
      .then((res) => {
        if (!controller.signal.aborted) setOnlineSubs(res.items);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [subtitleLookup?.tmdbId, subtitleLookup?.mediaType, subtitleLookup?.season, subtitleLookup?.episode, streamUrl]);

  // Until the viewer chooses, keep the best default: English if present (stream tracks first), else the first.
  useEffect(() => {
    if (userChoseSubRef.current || subtitleChoices.length === 0) return;
    const pick = subtitleChoices.find((c) => ENGLISH.test(c.label)) ?? subtitleChoices[0];
    if (pick.key !== activeSub) setActiveSub(pick.key);
  }, [subtitleChoices, activeSub]);

  const selectSubtitle = useCallback((key: string) => {
    userChoseSubRef.current = true;
    setActiveSub(key);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const hls = hlsRef.current;
    if (!video) return;

    for (const track of extTracksRef.current.values()) track.mode = 'disabled';
    Array.from(video.textTracks)
      .filter((t) => t.kind === 'captions')
      .forEach((t, i) => {
        t.mode = activeSub === `cc-${i}` ? 'showing' : 'disabled';
      });
    if (activeSub.startsWith('cc-')) {
      if (hls) hls.subtitleTrack = -1;
      return;
    }

    if (activeSub.startsWith('hls-')) {
      if (hls) {
        hls.subtitleDisplay = true;
        hls.subtitleTrack = Number(activeSub.slice(4));
      }
      return;
    }
    if (hls) hls.subtitleTrack = -1;
    if (activeSub === 'off') return;

    let cues: SubCue[] | undefined;
    let label = 'Subtitles';
    if (activeSub.startsWith('cap-')) {
      const cap = capturedSubtitles.find((t) => `cap-${t.id}` === activeSub);
      cues = cap?.cues;
      label = cap?.label ?? label;
    } else if (activeSub.startsWith('net-')) {
      const option = onlineSubs.find((t) => `net-${t.id}` === activeSub);
      label = option?.label ?? label;
      cues = onlineCuesRef.current.get(activeSub);
      if (!cues && option) {
        const controller = new AbortController();
        fetchSubtitleFileText(option.url, controller.signal)
          .then((text) => {
            const parsed = parseSubtitleFile(text);
            if (parsed.length === 0) throw new Error('empty');
            onlineCuesRef.current.set(activeSub, parsed);
            if (!controller.signal.aborted) setSubTick((n) => n + 1);
          })
          .catch(() => {
            if (!controller.signal.aborted) toast.error('Could not load that subtitle file', option.label);
          });
        return () => controller.abort();
      }
    }
    if (!cues || cues.length === 0) return;

    let track = extTracksRef.current.get(activeSub);
    if (!track) {
      // A distinct label keeps hls.js from mistaking this for one of the stream's own tracks.
      track = video.addTextTrack('subtitles', `PlayPool · ${label}`, 'und');
      extTracksRef.current.set(activeSub, track);
    }
    // A disabled track exposes no cue list, so make it readable before clearing old cues.
    track.mode = 'hidden';
    const existing = track.cues ? Array.from(track.cues) : [];
    for (const cue of existing) track.removeCue(cue);
    for (const c of offsetCues(cues, subOffset)) {
      try {
        track.addCue(new VTTCue(c.start, c.end, c.text));
      } catch {
        // skip cues the browser rejects
      }
    }
    track.mode = 'showing';
  }, [activeSub, subOffset, capturedSubtitles, onlineSubs, subTick, streamUrl, hlsSubs, ccTracks]);

  useEffect(() => {
    const next = initialUrl?.trim() || '';
    setStreamUrl(next);
    setUrlInput(next);
    setUseProxyRelay(false);
    setAutoProxyTried(false);
    setError(null);
    setLoading(Boolean(next));
  }, [initialUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) {
      setLoading(false);
      return;
    }

    const check = validateClientHlsUrl(streamUrl);
    if (!check.valid) {
      setError(check.reason ?? 'Invalid HLS stream URL.');
      setLoading(false);
      return;
    }

    const playbackSource = useProxyRelay
      ? buildHlsProxyUrl(streamUrl, refererHint)
      : streamUrl;

    setError(null);
    setLoading(true);
    setLevels([]);
    setActiveLevel(-1);
    setHlsSubs([]);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const seekOnReady = () => {
      if (initialTimeSeconds > 5 && video.duration && initialTimeSeconds < video.duration - 10) {
        video.currentTime = initialTimeSeconds;
      }
      setLoading(false);
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 90,
      });
      hlsRef.current = hls;

      hls.loadSource(playbackSource);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const mapped: QualityLevel[] = data.levels.map((lvl, index) => ({
          index,
          label: lvl.height ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)} kbps`,
        }));
        setLevels(mapped);
        seekOnReady();
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_evt, data) => {
        setHlsSubs(
          data.subtitleTracks.map((t, index) => ({
            index,
            label: t.name || t.lang || `Track ${index + 1}`,
          }))
        );
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) {
          setCurrentResolution(`${lvl.height}p`);
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          // Automatic CORS / Referer failover through PlayPool's SSRF-safe HLS proxy relay
          if (!useProxyRelay && !autoProxyTried) {
            setAutoProxyTried(true);
            setUseProxyRelay(true);
            hls.destroy();
            return;
          }
          setError(
            'Could not load this .m3u8 stream (network, expired token, or host block). Try reloading or re-capturing from Embed Servers.'
          );
          hls.destroy();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          setError(`Fatal HLS error: ${data.details}`);
          hls.destroy();
        }
        setLoading(false);
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = playbackSource;
      video.addEventListener('loadedmetadata', seekOnReady, { once: true });
      return () => {
        video.removeEventListener('loadedmetadata', seekOnReady);
      };
    }

    setError('HLS playback is not supported in this browser.');
    setLoading(false);
  }, [streamUrl, useProxyRelay, autoProxyTried, refererHint, reloadNonce, initialTimeSeconds]);

  const handleQualityChange = (levelIndex: number) => {
    setActiveLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    if (levelIndex === -1) {
      setCurrentResolution('Auto');
    } else {
      const found = levels.find((l) => l.index === levelIndex);
      if (found) setCurrentResolution(found.label);
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const { currentTime, duration } = video;
    const now = Date.now();
    if (onProgress && now - lastSavedRef.current > 4000 && currentTime > 1) {
      lastSavedRef.current = now;
      onProgress(currentTime, duration || 0);
    }
    if (!video.paused && !video.seeking) onPlaybackPosition?.({ currentTime, duration });
  };

  const handleLoadUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateClientHlsUrl(urlInput);
    if (!check.valid) {
      setError(check.reason ?? 'Invalid stream URL.');
      return;
    }
    const clean = urlInput.trim();
    setUseProxyRelay(false);
    setAutoProxyTried(false);
    setStreamUrl(clean);
    if (mediaKey) {
      saveMediaHlsStream(mediaKey, title, clean, refererHint ?? undefined);
      onStreamBound?.(clean);
    }
  };

  const handleSaveLocal = async () => {
    const check = validateClientHlsUrl(urlInput);
    if (!check.valid) {
      toast.error('Invalid Stream URL', check.reason);
      return;
    }
    const clean = urlInput.trim();
    await saveCustomHlsStream(title, clean);
    if (mediaKey) {
      saveMediaHlsStream(mediaKey, title, clean, refererHint ?? undefined);
      onStreamBound?.(clean);
    }
    setSavedNotice(true);
    toast.success('HLS Stream Saved', title);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className={playbackBar ? 'hig-view-fade [&>:nth-child(n+3)]:mt-3' : 'hig-view-fade space-y-3'}>
      <div className={playbackBar ? 'hig-immersive-video relative w-full overflow-hidden bg-black' :
        'hig-media relative -mx-4 aspect-video w-[calc(100%+2rem)] overflow-hidden rounded-none bg-[#040a12] ring-1 ring-(--c-line)/[0.16] sm:mx-0 sm:w-full sm:rounded-[22px]'}>
        {streamUrl ? (
          <>
            <video
              ref={videoRef}
              controls={!videoLocked}
              inert={videoLocked}
              tabIndex={videoLocked ? -1 : undefined}
              playsInline
              poster={posterUrl ?? undefined}
              onTimeUpdate={handleTimeUpdate}
              onEnded={(event) => {
                const video = event.currentTarget;
                onEnded?.(video.currentTime, video.duration || 0);
              }}
              className={`h-full w-full bg-black object-contain ${videoLocked ? 'pointer-events-none' : ''}`}
            />

            {loading && !error && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-(--c-bg)/70">
                <BrandLoader size={40} />
                <span className="text-[13px] font-medium text-(--c-sub)/85">
                  {useProxyRelay
                    ? `Relaying ${title} via HLS Proxy…`
                    : `Loading ${title}…`}
                </span>
              </div>
            )}

            {error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-(--c-bg)/95 p-6 text-center">
                <AlertTriangle className="h-8 w-8 text-(--c-orange)" />
                <p className="max-w-md text-[14px] text-(--c-text)">{error}</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    className="hig-btn-opal inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Try Again
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAutoProxyTried(true);
                      setUseProxyRelay((p) => !p);
                      setReloadNonce((n) => n + 1);
                    }}
                    className="hig-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium text-(--c-text)"
                  >
                    <Wifi className="h-3.5 w-3.5 text-(--c-accent)" />
                    {useProxyRelay ? 'Try Direct Mode' : 'Try Proxy Relay'}
                  </button>
                  {onSwitchToEmbed && (
                    <button
                      type="button"
                      onClick={onSwitchToEmbed}
                      className="hig-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium text-(--c-text)"
                    >
                      <Server className="h-3.5 w-3.5 text-(--c-accent)" />
                      Back to Embed
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          /* Cinematic Title-Aware Empty State — NEVER plays Big Buck Bunny! */
          <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden p-5 text-center sm:p-8">
            {posterUrl && (
              <img
                src={posterUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-30 blur-[6px]"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-(--c-bg) via-[#061222]/80 to-[#061222]/60" />

            <div className="relative z-10 flex max-w-lg flex-col items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#38bdf8]/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.07em] text-(--c-accent) ring-1 ring-(--c-accent)/25">
                <Radio className="h-3.5 w-3.5" />
                Direct HLS.js Ready for {title}
              </span>
              <h3 className="text-[17px] font-bold tracking-[-0.02em] text-(--c-white) sm:text-[20px]">
                No direct .m3u8 stream linked yet
              </h3>
              <p className="text-[12.5px] leading-relaxed text-(--c-sub)/75 sm:text-[13.5px]">
                {companionActive
                  ? 'Press Play for 2 seconds in Embed Servers to auto-capture this title’s real .m3u8 stream, or paste a direct .m3u8 link below.'
                  : 'Install PlayPool Chrome Shield v2.3 to auto-capture live .m3u8 streams from Embed Servers, or paste a direct .m3u8 URL for this title below.'}
              </p>

              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                {onSwitchToEmbed && (
                  <button
                    type="button"
                    onClick={onSwitchToEmbed}
                    className="hig-btn-opal inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold"
                  >
                    <Server className="h-3.5 w-3.5" />
                    {companionActive ? 'Play in Embed to Auto-Capture' : 'Open Embed Servers'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      {playbackBar}

      {/* Captured Live Streams Strip (when one or more .m3u8 playlists were sniffed from the active embed) */}
      {capturedStreams.length > 0 && (
        <div className="hig-frosted flex flex-wrap items-center justify-between gap-2 rounded-[16px] px-3.5 py-2.5 text-[12px]">
          <div className="flex items-center gap-2 text-(--c-green)">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="font-semibold">
              Captured {capturedStreams.length} live stream{capturedStreams.length > 1 ? 's' : ''} for{' '}
              <span className="text-(--c-white)">{title}</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {capturedStreams.slice(0, 4).map((st, idx) => {
              const isSelected = st.url === streamUrl;
              return (
                <button
                  key={`${st.url}-${idx}`}
                  type="button"
                  onClick={() => {
                    setUseProxyRelay(false);
                    setAutoProxyTried(false);
                    setStreamUrl(st.url);
                    setUrlInput(st.url);
                    onSelectCapturedStream?.(st);
                  }}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    isSelected
                      ? 'bg-[#38bdf8] text-[#031320]'
                      : 'bg-(--c-accent)/12 text-(--c-accent-soft) hover:bg-(--c-accent)/22'
                  }`}
                >
                  {st.isMaster ? 'ABR ' : ''}
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Flat Frosted Controls Toolbar */}
      <div className="hig-frosted flex flex-wrap items-center justify-between gap-3 rounded-[16px] px-4 py-2.5 text-[12px]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-medium text-(--c-green)">
            <ShieldCheck className="h-4 w-4" />
            Native HLS.js · Ad-Free
          </span>
          {streamUrl && (
            <>
              <span className="text-(--c-white)/20">·</span>
              <span className="text-(--c-label)/65">
                Quality <strong className="font-semibold text-(--c-white)">{currentResolution}</strong>
              </span>
            </>
          )}
          {useProxyRelay && streamUrl && (
            <>
              <span className="text-(--c-white)/20">·</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#38bdf8]/15 px-2 py-0.5 text-[11px] font-medium text-(--c-accent)">
                <Wifi className="h-3 w-3" />
                CORS Relay
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {levels.length > 0 && (
            <label className="inline-flex items-center gap-1.5 text-(--c-label)/65">
              <Sliders className="h-3.5 w-3.5" />
              <select
                value={activeLevel}
                onChange={(e) => handleQualityChange(Number(e.target.value))}
                className="hig-input rounded-[10px] px-2.5 py-1 text-[12px]"
              >
                <option value={-1} className="bg-(--c-surface)">Auto (ABR)</option>
                {levels.map((lvl) => (
                  <option key={lvl.index} value={lvl.index} className="bg-(--c-surface)">
                    {lvl.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {streamUrl && (
            <SubtitleMenu
              options={subtitleChoices}
              active={activeSub}
              onSelect={selectSubtitle}
              offset={activeSub.startsWith('hls-') ? undefined : subOffset}
              onOffsetChange={setSubOffset}
            />
          )}
          {streamUrl && (
            <>
              <VolumeBoostControl
                value={boost.value}
                onChange={boost.setValue}
                status={boost.status}
              />
              <button
                type="button"
                onClick={() => {
                  setAutoProxyTried(true);
                  setUseProxyRelay((p) => !p);
                  setReloadNonce((n) => n + 1);
                }}
                title="Toggle PlayPool server CORS relay if a direct stream blocks browser origin"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition ${
                  useProxyRelay
                    ? 'bg-[#38bdf8]/22 text-(--c-accent) ring-1 ring-(--c-accent)/30'
                    : 'hig-pill text-(--c-text)'
                }`}
              >
                <Wifi className="h-3 w-3" />
                {useProxyRelay ? 'Relay On' : 'Relay'}
              </button>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="hig-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-(--c-text)"
              >
                <RefreshCw className="h-3 w-3" />
                Reload
              </button>
            </>
          )}
        </div>
      </div>

      {showUrlBar && (
        <form
          onSubmit={handleLoadUrl}
          className="hig-frosted flex flex-col gap-2 rounded-[16px] p-3 sm:flex-row"
        >
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={`Paste direct .m3u8 stream URL for ${title}…`}
            className="hig-input flex-1 rounded-[12px] px-3.5 py-2 text-[13px]"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="hig-btn-opal inline-flex flex-1 items-center justify-center gap-1.5 rounded-[12px] px-4 py-2 text-[13px] font-semibold sm:flex-none"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Play
            </button>
            <button
              type="button"
              onClick={handleSaveLocal}
              className="hig-pill inline-flex flex-1 items-center justify-center gap-1.5 rounded-[12px] px-3.5 py-2 text-[13px] font-medium text-(--c-text) sm:flex-none"
            >
              {savedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5 text-(--c-green)" />
                  Saved
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  Save
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
