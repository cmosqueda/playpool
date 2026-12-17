import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Lock,
  PictureInPicture2,
  Puzzle,
  Radio,
  RefreshCw,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  X,
} from 'lucide-react';
import type {
  AdShieldMode,
  AudioTrack,
  EmbedProviderId,
  MediaDetail,
  ProviderResolveResponse,
} from '@shared/types';
import {
  attachPopunderDetector,
  companionSupportsVolumeBoost,
  isFromPlaybackFrame,
  parseCapturedHlsStream,
  parseCapturedSubtitleTrack,
  parseCompanionTelemetry,
  parseCrossFrameSubtitleText,
  parseEmbedMediaState,
  parseValidatedProgressEvent,
  SANDBOX_STRICT_ATTR,
  subscribeBlockedPopups,
  subscribeCompanionShield,
  type CapturedHlsStream,
  type CapturedSubtitleTrack,
  type CompanionShieldState,
  type EmbedMediaState,
  type ShieldTelemetryCounts,
} from '@/lib/adShieldClient';
import {
  fetchAniSkipIntervals,
  isDocumentPipSupported,
  openPlayPoolDocumentPip,
  resolveActiveIntroPrompt,
  type DocumentPipController,
  type SkipInterval,
} from '@/lib/documentPip';
import {
  getEpisodePlayback,
  getMediaHlsStream,
  getPreferences,
  saveMediaHlsStream,
  savePreferences,
  saveWatchProgress,
  type EpisodePlaybackEntry,
} from '@/lib/storage';
import { toast } from '@/lib/toast';
import { fetchMediaDetail } from '@/lib/api';
import {
  adjacentEpisode,
  isEpisodeOutro,
  reachedEpisodeEnd,
  sortEpisodes,
  type EpisodeDirection,
  type EpisodeOrder,
  type PlaybackPosition,
} from '@/lib/episodes';

// hls.js is ~190 kB gzipped, so it only loads when HLS mode is actually opened.
const HlsPlayer = lazy(() => import('./HlsPlayer').then((m) => ({ default: m.HlsPlayer })));
import { VolumeBoostControl } from './VolumeBoostControl';
import { isNative } from '@/lib/native';
import { clampBoost, getSavedBoost, saveBoost, type BoostStatus } from '@/lib/volumeBoost';
import { createResumeGuard } from '@/lib/resumeGuard';
import { HigSwitch } from './HigSwitch';
import { BrandLoader } from './BrandLoader';
import { PlayerChrome, type PlayerChromeProps } from './PlayerChrome';
import { PlayerEpisodeCatalog } from './PlayerEpisodeCatalog';
import { PlayerPlaybackBar } from './PlayerPlaybackBar';
import { SourceSelect } from './SourceSelect';

/** Providers whose embed URL accepts ?startAt=<seconds>. */
const START_AT_PROVIDERS = new Set<EmbedProviderId>(['vidlink', 'vidlink_anime', 'vidfast', 'vidcore']);

function withPlaybackOptions(id: EmbedProviderId, url: string, seconds: number, autoplay: boolean): string {
  if (!START_AT_PROVIDERS.has(id) || (seconds <= 0 && !autoplay)) return url;
  try {
    const u = new URL(url);
    if (seconds > 0) u.searchParams.set('startAt', String(seconds));
    if (autoplay) u.searchParams.set(id === 'vidlink' || id === 'vidlink_anime' ? 'autoplay' : 'autoPlay', 'true');
    return u.toString();
  } catch {
    return url;
  }
}

interface MultiSourcePlayerProps {
  media: MediaDetail;
  resolved: ProviderResolveResponse | null;
  resolvingProviders?: boolean;
  season: number;
  episode: number;
  audio: AudioTrack;
  onAudioChange: (audio: AudioTrack) => void;
  initialTimeSeconds?: number;
  /** Fills the viewport under the host top bar; server and shield controls sit below the fold. */
  immersive?: boolean;
  /** Title, close and fullscreen wiring for the overlay bar (immersive mode only). */
  chrome?: Omit<PlayerChromeProps, 'children' | 'episodes'>;
  episodeCatalog?: {
    routeId: string;
    order: EpisodeOrder;
    onOrderChange: (order: EpisodeOrder) => void;
    savedEpisodeKeys: ReadonlySet<string>;
    onSelect: (season: number, episode: number, detail: MediaDetail, position?: EpisodePlaybackEntry) => void;
  };
}

const EMPTY_TELEMETRY: ShieldTelemetryCounts = {
  scripts: 0,
  requests: 0,
  popups: 0,
  overlays: 0,
};
const EMPTY_SKIP_INTERVALS: SkipInterval[] = [];

export function MultiSourcePlayer({
  media,
  resolved,
  resolvingProviders = false,
  season,
  episode,
  audio,
  onAudioChange,
  initialTimeSeconds = 0,
  immersive = false,
  chrome,
  episodeCatalog,
}: MultiSourcePlayerProps) {
  const initialPrefs = useMemo(() => getPreferences(), []);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const activeMediaWindowRef = useRef<Window | null>(null);
  const pipControllerRef = useRef<DocumentPipController | null>(null);
  const lastCompanionSaveRef = useRef<number>(0);
  const pointerOverPlayerRef = useRef<boolean>(false);
  const episodesButtonRef = useRef<HTMLButtonElement>(null);
  const episodePanelId = useId();
  const [videoLocked, setVideoLocked] = useState(false);
  const [episodeCatalogState, setEpisodeCatalogState] = useState<'closed' | 'open' | 'closing'>('closed');
  const [autoNext, setAutoNext] = useState(initialPrefs.autoNextEpisode);
  const autoNextRef = useRef(initialPrefs.autoNextEpisode);
  const [episodeNavigationPending, setEpisodeNavigationPending] = useState(false);
  const [autoplayTarget, setAutoplayTarget] = useState<{ season: number; episode: number } | null>(null);
  const episodeRequestRef = useRef<AbortController | null>(null);
  const completedEpisodeRef = useRef<string | null>(null);
  const attemptedOutroRef = useRef<string | null>(null);
  const lastEmbedPositionRef = useRef<{ source: MessageEventSource | null; position: PlaybackPosition } | null>(null);
  const attemptedAutoplayFrameRef = useRef<Window | null>(null);
  const showPlaybackBar = immersive && !!chrome;
  const showEpisodeCatalog = showPlaybackBar && !!episodeCatalog;
  const episodesOpen = showEpisodeCatalog && episodeCatalogState === 'open';

  const closeEpisodeCatalog = () => {
    setEpisodeCatalogState('closing');
    requestAnimationFrame(() => episodesButtonRef.current?.focus({ preventScroll: true }));
  };
  const finishEpisodeCatalogClose = useCallback(() => {
    setEpisodeCatalogState((state) => state === 'closing' ? 'closed' : state);
  }, []);

  const [playerMode, setPlayerMode] = useState<'embed' | 'hls'>('embed');
  const [selectedProvider, setSelectedProvider] = useState<EmbedProviderId>(
    initialPrefs.preferredProvider
  );
  const [shieldMode, setShieldMode] = useState<AdShieldMode>(initialPrefs.adShieldMode);
  const [redirectGuard, setRedirectGuard] = useState<boolean>(initialPrefs.blockUnloadRedirects);
  const [credentialless, setCredentialless] = useState<boolean>(initialPrefs.credentiallessEmbeds);
  const [iframeKey, setIframeKey] = useState<number>(0);
  const [blockedPopups, setBlockedPopups] = useState<number>(0);
  const [companion, setCompanion] = useState<CompanionShieldState>({
    active: false,
    source: null,
    version: null,
    adBlockerEnabled: false,
    pipCapable: false,
  });
  const [companionStats, setCompanionStats] = useState<ShieldTelemetryCounts>(EMPTY_TELEMETRY);
  const [embedMediaState, setEmbedMediaState] = useState<EmbedMediaState | null>(null);
  const capturedTracksRef = useRef<CapturedSubtitleTrack[]>([]);
  const [capturedSubs, setCapturedSubs] = useState<CapturedSubtitleTrack[]>([]);
  const crossFrameSubRef = useRef<string>('');
  const [aniSkip, setAniSkip] = useState<{ key: string; intervals: SkipInterval[] } | null>(null);
  const aniSkipKey = media.mediaType === 'anime' && media.malId ? `${media.malId}:${episode}` : null;
  const aniSkipIntervals = aniSkip?.key === aniSkipKey ? aniSkip.intervals : EMPTY_SKIP_INTERVALS;
  const [pipOpen, setPipOpen] = useState<boolean>(false);
  const [subtitleOffset, setSubtitleOffset] = useState<number>(0);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [boost, setBoost] = useState<number>(getSavedBoost);
  const [boostStatus, setBoostStatus] = useState<BoostStatus>('idle');
  const [hijacksDetected, setHijacksDetected] = useState<number>(0);
  const [lastSyncedSeconds, setLastSyncedSeconds] = useState<number | null>(null);
  const [showShieldDetails, setShowShieldDetails] = useState<boolean>(false);
  const [showCompanionSetup, setShowCompanionSetup] = useState<boolean>(false);
  const [capturedHlsStreams, setCapturedHlsStreams] = useState<CapturedHlsStream[]>([]);
  const [activeHlsUrl, setActiveHlsUrl] = useState<string | null>(null);
  const [activeHlsReferer, setActiveHlsReferer] = useState<string | null>(null);

  const mediaKey = useMemo(
    () =>
      media.mediaType === 'movie'
        ? media.id
        : `${media.id}:s${season}e${episode}:${audio}`,
    [media.id, media.mediaType, season, episode, audio]
  );

  const mediaDisplayTitle = useMemo(
    () =>
      media.mediaType === 'tv'
        ? `${media.title} · S${season}E${episode}`
        : media.mediaType === 'anime'
          ? `${media.title} · Ep ${episode}`
          : media.title,
    [media.title, media.mediaType, season, episode]
  );

  const providers = resolved?.providers ?? [];
  const userPickedProviderRef = useRef(false);
  const recommendedProviderId = resolved?.recommendedProviderId ?? null;

  // Hydrate any real HLS stream bound to this specific title/episode (never Big Buck Bunny!)
  useEffect(() => {
    const saved = getMediaHlsStream(mediaKey);
    const directUrl = resolved?.hlsStreamUrl || media.hlsUrl || saved?.url || null;
    setActiveHlsUrl(directUrl);
    setActiveHlsReferer(saved?.referer ?? null);
    setCapturedHlsStreams([]);
  }, [mediaKey, resolved?.hlsStreamUrl, media.hlsUrl]);

  useEffect(() => {
    if (providers.length === 0) return;
    const current = providers.find((p) => p.id === selectedProvider);
    if (!current || !current.available) {
      const firstAvailable = providers.find((p) => p.available);
      if (firstAvailable) {
        setSelectedProvider(firstAvailable.id);
      }
    }
  }, [providers, selectedProvider]);

  useEffect(() => subscribeBlockedPopups(setBlockedPopups), []);
  useEffect(() => subscribeCompanionShield(setCompanion), []);

  const activeProvider = providers.find((p) => p.id === selectedProvider) ?? providers[0] ?? null;

  // Where to resume. Captured when an episode opens or its player reloads, so later saves never reload it.
  const lastProgressRef = useRef({ seconds: 0, duration: 0 });
  const reloadKey = `${selectedProvider}:${iframeKey}:${playerMode}:${audio}`;
  const captureStart = (value: number) => ({
    key: mediaKey,
    reloadKey,
    value,
    canSave: createResumeGuard(value >= 20 ? Math.floor(value) : 0),
  });
  const startRef = useRef<ReturnType<typeof captureStart> | null>(null);
  if (startRef.current?.key !== mediaKey) {
    startRef.current = captureStart(initialTimeSeconds);
  } else if (startRef.current.reloadKey !== reloadKey) {
    startRef.current = captureStart(lastProgressRef.current.seconds || startRef.current.value);
  }
  const startAt = startRef.current.value >= 20 ? Math.floor(startRef.current.value) : 0;
  const providerHandlesStartAt = Boolean(activeProvider && START_AT_PROVIDERS.has(activeProvider.id));
  const shouldAutoplayEmbed = autoplayTarget?.season === season && autoplayTarget.episode === episode;
  const embedSrc = activeProvider?.embedUrl
    ? withPlaybackOptions(activeProvider.id, activeProvider.embedUrl, startAt, shouldAutoplayEmbed)
    : null;

  const latestRef = useRef({
    media,
    season,
    episode,
    audio,
    provider: selectedProvider,
    playerMode,
    startAt,
    companionActive: companion.active,
    providerHandlesStartAt,
  });
  latestRef.current = {
    media,
    season,
    episode,
    audio,
    provider: selectedProvider,
    playerMode,
    startAt,
    companionActive: companion.active,
    providerHandlesStartAt,
  };
  const lastSaveAtRef = useRef(0);
  const startSeekDoneRef = useRef(false);

  // Records the latest position, writing to storage at most every 5 seconds (and once more on close).
  const persistProgress = useCallback((seconds: number, duration: number, force = false) => {
    const sec = Math.floor(seconds);
    const cur = latestRef.current;
    if (sec < (cur.playerMode === 'hls' ? 1 : 5) || !startRef.current?.canSave(sec)) return;
    lastProgressRef.current = { seconds: sec, duration: Math.floor(duration) };
    const now = Date.now();
    if (!force && now - lastSaveAtRef.current < 5000) return;
    lastSaveAtRef.current = now;
    void saveWatchProgress({
      id: cur.media.id,
      mediaType: cur.media.mediaType,
      externalId: cur.media.externalId,
      title: cur.media.title,
      posterUrl: cur.media.posterUrl,
      backdropUrl: cur.media.backdropUrl,
      season: cur.season,
      episode: cur.episode,
      audio: cur.audio,
      progressSeconds: sec,
      durationSeconds: Math.floor(duration),
      provider: cur.playerMode === 'hls' ? 'hls' : cur.provider,
    });
  }, []);

  useEffect(() => {
    lastProgressRef.current = { seconds: 0, duration: 0 };
    lastSaveAtRef.current = 0;
    setEpisodeNavigationPending(false);
    completedEpisodeRef.current = null;
    attemptedOutroRef.current = null;
    lastEmbedPositionRef.current = null;
    attemptedAutoplayFrameRef.current = null;
    return () => {
      episodeRequestRef.current?.abort();
      episodeRequestRef.current = null;
    };
  }, [mediaKey]);

  const previousEpisode = useMemo(
    () => showEpisodeCatalog ? adjacentEpisode(media, season, episode, 'previous') : null,
    [showEpisodeCatalog, media, season, episode]
  );
  const nextEpisode = useMemo(
    () => showEpisodeCatalog ? adjacentEpisode(media, season, episode, 'next') : null,
    [showEpisodeCatalog, media, season, episode]
  );
  const onSelectEpisode = episodeCatalog?.onSelect;
  const catalogRouteId = episodeCatalog?.routeId;

  const switchEpisode = useCallback((
    targetSeason: number,
    targetEpisode: number,
    targetMedia: MediaDetail,
    position: EpisodePlaybackEntry | undefined,
    autoplay: boolean,
    completedDuration?: number,
  ) => {
    if (!onSelectEpisode || (targetSeason === season && targetEpisode === episode)) return;
    const { seconds, duration } = lastProgressRef.current;
    if (completedDuration !== undefined) persistProgress(completedDuration, completedDuration, true);
    else if (seconds >= 5) persistProgress(seconds, duration, true);
    // Captured direct streams belong to a specific episode. Resolve the new episode's server.
    setPlayerMode('embed');
    setAutoplayTarget(autoplay ? { season: targetSeason, episode: targetEpisode } : null);
    onSelectEpisode(targetSeason, targetEpisode, targetMedia, position);
  }, [onSelectEpisode, season, episode, persistProgress]);

  const goToAdjacent = useCallback(async (direction: EpisodeDirection, automatic = false, completedDuration?: number) => {
    const target = direction === 'next' ? nextEpisode : previousEpisode;
    if (!target || !catalogRouteId || episodeRequestRef.current) return;

    const request = new AbortController();
    episodeRequestRef.current = request;
    setEpisodeNavigationPending(true);
    try {
      const targetMedia = target.season === season
        ? media
        : await fetchMediaDetail(media.mediaType, catalogRouteId, target.season, request.signal);
      const episodeNumber = target.episode ?? sortEpisodes(
        targetMedia.episodes.filter((item) => item.seasonNumber === target.season),
        direction === 'next' ? 'oldest' : 'newest',
      )[0]?.episodeNumber;
      if (episodeNumber === undefined) throw new Error('Season contains no episodes');
      const position = await getEpisodePlayback(media.id, target.season, episodeNumber).catch(() => undefined);
      if (!request.signal.aborted && (!automatic || autoNextRef.current)) {
        if (automatic) completedEpisodeRef.current = mediaKey;
        switchEpisode(target.season, episodeNumber, targetMedia, position, true, completedDuration);
      }
    } catch {
      if (!request.signal.aborted) toast.error(`Could not load the ${direction} episode`);
    } finally {
      if (episodeRequestRef.current === request) {
        episodeRequestRef.current = null;
        setEpisodeNavigationPending(false);
      }
    }
  }, [nextEpisode, previousEpisode, catalogRouteId, season, media, mediaKey, switchEpisode]);

  const handlePlaybackEnd = useCallback((currentTime: number, duration: number) => {
    if (completedEpisodeRef.current === mediaKey || episodeRequestRef.current) return;
    if (currentTime > 0) persistProgress(currentTime, duration, true);
    if (!autoNext || !nextEpisode) return;
    completedEpisodeRef.current = mediaKey;
    void goToAdjacent('next', true);
  }, [mediaKey, persistProgress, autoNext, nextEpisode, goToAdjacent]);

  const advanceAtOutro = useCallback((position: PlaybackPosition, marker?: EmbedMediaState['domSkipIntro']) => {
    if (!autoNextRef.current || !nextEpisode || episodeRequestRef.current ||
      completedEpisodeRef.current === mediaKey || attemptedOutroRef.current === mediaKey ||
      !isEpisodeOutro(position.currentTime, aniSkipIntervals, marker)
    ) return;

    attemptedOutroRef.current = mediaKey;
    const duration = Number.isFinite(position.duration) && position.duration >= position.currentTime
      ? position.duration : undefined;
    void goToAdjacent('next', true, duration);
  }, [aniSkipIntervals, goToAdjacent, mediaKey, nextEpisode]);

  // Closing the player (back to details) saves the exact position the viewer reached.
  useEffect(
    () => () => {
      const { seconds, duration } = lastProgressRef.current;
      if (seconds >= 5) persistProgress(seconds, duration, true);
    },
    [persistProgress]
  );

  // Reset per-frame telemetry & close any active PiP when switching provider / episode / reloading
  useEffect(() => {
    setCompanionStats(EMPTY_TELEMETRY);
    setHijacksDetected(0);
    setEmbedMediaState(null);
    setSubtitleOffset(0);
    startSeekDoneRef.current = false;
    setBoostStatus('idle');
    capturedTracksRef.current = [];
    setCapturedSubs([]);
    crossFrameSubRef.current = '';
    activeMediaWindowRef.current = null;
    if (pipControllerRef.current?.isOpen()) {
      pipControllerRef.current.close();
      pipControllerRef.current = null;
      setPipOpen(false);
    }
  }, [selectedProvider, iframeKey, media.id, season, episode, audio]);

  // Sync live Ad Blocker & PiP extension toggle flags down into the active embed iframe
  useEffect(() => {
    if (!companion.active) return;
    const payload = {
      type: 'PLAYPOOL_SYNC_FLAGS',
      adBlockerEnabled: companion.adBlockerEnabled,
      pipEnabled: companion.pipCapable,
    };
    try {
      activeMediaWindowRef.current?.postMessage(payload, '*');
      iframeRef.current?.contentWindow?.postMessage(payload, '*');
    } catch {
      // ignore
    }
    if (!companion.pipCapable && pipControllerRef.current?.isOpen()) {
      pipControllerRef.current.close();
      pipControllerRef.current = null;
      setPipOpen(false);
    }
  }, [companion.active, companion.adBlockerEnabled, companion.pipCapable]);

  // Fetch AniSkip OP/ED timestamps for anime episodes (zero API key required)
  useEffect(() => {
    if (!aniSkipKey) return;
    let active = true;
    void fetchAniSkipIntervals(media.malId, episode).then((intervals) => {
      if (active) setAniSkip({ key: aniSkipKey, intervals });
    });
    return () => {
      active = false;
    };
  }, [aniSkipKey, media.malId, episode]);

  // Close PiP on component unmount
  useEffect(() => {
    return () => {
      if (pipControllerRef.current?.isOpen()) {
        pipControllerRef.current.close();
      }
    };
  }, []);

  // Opt-in Chrome credentialless isolation (OFF by default for maximum stream compatibility)
  const setIframeElement = useCallback(
    (node: HTMLIFrameElement | null) => {
      iframeRef.current = node;
      if (!node) return;
      if (credentialless && !companion.active) {
        node.setAttribute('credentialless', '');
      } else {
        node.removeAttribute('credentialless');
      }
    },
    [credentialless, companion.active]
  );

  // When the PlayPool Companion Ad Blocker is active, omit restrictive sandbox so all 7
  // sources remain 100% playable while the companion blocks ads, popups, and overlays natively.
  const companionAdShieldActive = companion.active && companion.adBlockerEnabled;
  const applySandbox = !companionAdShieldActive && shieldMode === 'strict';

  // Anime: start on a source that was verified to have this episode, unless the viewer already chose
  // one, and only when that source can actually run under the current sandbox setting.
  const recommendedProvider = providers.find((p) => p.id === recommendedProviderId) ?? null;
  const recommendedUsable = Boolean(recommendedProvider && (!applySandbox || recommendedProvider.sandboxCompatible));
  useEffect(() => {
    if (!recommendedProviderId || !recommendedUsable || userPickedProviderRef.current) return;
    setSelectedProvider(recommendedProviderId);
  }, [recommendedProviderId, recommendedUsable, mediaKey]);

  const [sandboxNoticeDismissed, setSandboxNoticeDismissed] = useState(false);
  useEffect(() => setSandboxNoticeDismissed(false), [mediaKey, selectedProvider]);

  // Unload redirect guard (active when iframe sandbox is relaxed)
  useEffect(() => {
    // The Android app blocks off-origin navigation natively, and the WebView shows this prompt as an annoying dialog.
    if (!redirectGuard || playerMode !== 'embed' || applySandbox || isNative()) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [redirectGuard, playerMode, applySandbox]);

  // Pop-under / focus-hijack heuristic detector when running unsandboxed without companion
  useEffect(() => {
    if (playerMode !== 'embed' || applySandbox || companion.active) return;
    return attachPopunderDetector({
      isPointerOverPlayer: () => pointerOverPlayerRef.current,
      onHijackDetected: () => {
        setHijacksDetected((c) => c + 1);
        toast.warning(
          'Pop-under Tab Hijack Detected',
          'Install the PlayPool Chrome Shield extension or switch to a Strict-compatible source.'
        );
      },
    });
  }, [playerMode, applySandbox, companion.active]);

  // Unified postMessage listener: companion telemetry, live media/subtitle state, WebRTC PiP signals, & progress
  useEffect(() => {
    if (playerMode !== 'embed') return;
    const allowedOrigins = resolved?.securityPolicy.allowedEmbedOrigins;

    const observePlaybackEnd = (
      event: MessageEvent,
      position: PlaybackPosition,
      ended: boolean,
      infer: boolean,
      marker?: EmbedMediaState['domSkipIntro'],
    ) => {
      if (!isFromPlaybackFrame(event.source, iframeRef.current?.contentWindow ?? null)) return;
      const last = lastEmbedPositionRef.current;
      lastEmbedPositionRef.current = { source: event.source, position };
      if (ended || (infer && last?.source === event.source && reachedEpisodeEnd(last.position, position))) {
        const known = lastProgressRef.current;
        handlePlaybackEnd(position.currentTime || known.seconds, position.duration || known.duration);
      } else if (infer || isEpisodeOutro(position.currentTime, EMPTY_SKIP_INTERVALS, marker)) {
        advanceAtOutro(position, marker);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === 'object') {
        const record = event.data as Record<string, unknown>;
        if (
          record.type === 'PLAYPOOL_MEDIA_OUTRO' &&
          typeof record.currentTime === 'number' && typeof record.duration === 'number' &&
          typeof record.label === 'string'
        ) {
          observePlaybackEnd(
            event,
            { currentTime: record.currentTime, duration: record.duration },
            false,
            false,
            { active: true, label: record.label },
          );
          return;
        }
        if (
          record.type === 'PLAYPOOL_MEDIA_ENDED' &&
          typeof record.currentTime === 'number' && Number.isFinite(record.currentTime) &&
          typeof record.duration === 'number' && Number.isFinite(record.duration) &&
          record.duration >= 60 && record.currentTime >= record.duration - 1
        ) {
          observePlaybackEnd(event, { currentTime: record.currentTime, duration: record.duration }, true, false);
          return;
        }
        if (record.type === 'PLAYPOOL_VOLUME_BOOST_STATE') {
          setBoostStatus(
            record.ok === true
              ? 'applied'
              : record.reason === 'blocked'
                ? 'blocked'
                : record.reason === 'unsupported'
                  ? 'unsupported'
                  : 'idle'
          );
          return;
        }
        if (
          record.type === 'PLAYPOOL_PIP_OFFER' ||
          record.type === 'PLAYPOOL_PIP_ICE_FROM_EMBED' ||
          record.type === 'PLAYPOOL_PIP_STREAM_UNAVAILABLE'
        ) {
          pipControllerRef.current?.handleEmbedSignal(record);
          return;
        }
      }

      const telemetry = parseCompanionTelemetry(event);
      if (telemetry) {
        setCompanionStats((prev) => ({
          scripts: prev.scripts + telemetry.scripts,
          requests: prev.requests + telemetry.requests,
          popups: prev.popups + telemetry.popups,
          overlays: prev.overlays + telemetry.overlays,
        }));
        return;
      }

      const capturedHls = parseCapturedHlsStream(event);
      if (capturedHls) {
        setCapturedHlsStreams((prev) => {
          const exists = prev.some((s) => s.url === capturedHls.url);
          const next = exists
            ? prev.map((s) => (s.url === capturedHls.url ? capturedHls : s))
            : [capturedHls, ...prev].slice(0, 8);
          next.sort((a, b) => Number(b.isMaster) - Number(a.isMaster) || b.capturedAt - a.capturedAt);
          return next;
        });
        setActiveHlsUrl((prevUrl) => {
          if (!prevUrl || capturedHls.isMaster) {
            saveMediaHlsStream(mediaKey, mediaDisplayTitle, capturedHls.url, capturedHls.referer);
            setActiveHlsReferer(capturedHls.referer || capturedHls.providerOrigin || null);
            return capturedHls.url;
          }
          return prevUrl;
        });
        return;
      }

      const capturedTrack = parseCapturedSubtitleTrack(event);
      if (capturedTrack) {
        const idx = capturedTracksRef.current.findIndex((t) => t.id === capturedTrack.id);
        if (idx >= 0) {
          capturedTracksRef.current[idx] = capturedTrack;
        } else {
          capturedTracksRef.current = [...capturedTracksRef.current, capturedTrack];
        }
        setCapturedSubs([...capturedTracksRef.current]);
        return;
      }

      const crossSub = parseCrossFrameSubtitleText(event);
      if (crossSub !== null) {
        crossFrameSubRef.current = crossSub;
        pipControllerRef.current?.updateLiveSubtitle(crossSub);
        return;
      }

      const mediaState = parseEmbedMediaState(event);
      if (mediaState) {
        if (event.source && typeof (event.source as Window).postMessage === 'function') {
          activeMediaWindowRef.current = event.source as Window;
        }
        const intro = resolveActiveIntroPrompt(mediaState, aniSkipIntervals, media.mediaType);
        pipControllerRef.current?.updateState(
          mediaState,
          intro,
          capturedTracksRef.current,
          crossFrameSubRef.current
        );
        // Throttle React state updates to avoid re-rendering the full player tree 5x/sec
        const now = Date.now();
        setEmbedMediaState((prev) => {
          if (
            !prev ||
            prev.paused !== mediaState.paused ||
            Boolean(prev.domSkipIntro?.active) !== Boolean(mediaState.domSkipIntro?.active) ||
            Math.abs(prev.currentTime - mediaState.currentTime) >= 0.9
          ) {
            return mediaState;
          }
          return prev;
        });

        // Providers without a start-time URL option are seeked to the saved position through the extension.
        const cur = latestRef.current;
        if (
          !startSeekDoneRef.current &&
          cur.companionActive &&
          !cur.providerHandlesStartAt &&
          cur.startAt > 0 &&
          mediaState.currentTime < 5
        ) {
          startSeekDoneRef.current = true;
          try {
            (activeMediaWindowRef.current ?? iframeRef.current?.contentWindow)?.postMessage(
              { type: 'PLAYPOOL_PLAYER_CMD', action: 'seek', time: cur.startAt },
              '*'
            );
          } catch {
            // frame gone
          }
        }

        const playbackFrame = iframeRef.current?.contentWindow ?? null;
        if (
          shouldAutoplayEmbed && !providerHandlesStartAt && cur.companionActive && playbackFrame &&
          attemptedAutoplayFrameRef.current !== playbackFrame &&
          isFromPlaybackFrame(event.source, playbackFrame)
        ) {
          attemptedAutoplayFrameRef.current = playbackFrame;
          if (mediaState.paused) {
            try {
              (event.source as Window).postMessage({ type: 'PLAYPOOL_PLAYER_CMD', action: 'play' }, '*');
            } catch {
              // The source frame can disappear while the next server is loading.
            }
          }
        }

        // Persist watch progress (throttled) from any companion-bridged embed
        if (mediaState.currentTime > 5 && now - lastCompanionSaveRef.current > 5000) {
          lastCompanionSaveRef.current = now;
          setLastSyncedSeconds(Math.floor(mediaState.currentTime));
        }
        persistProgress(mediaState.currentTime, mediaState.duration);
        observePlaybackEnd(event, mediaState, false, !mediaState.paused, mediaState.domSkipIntro);
        return;
      }

      const parsed = parseValidatedProgressEvent(event, allowedOrigins);
      if (!parsed) return;
      const parsedSeconds = Math.floor(parsed.currentTime);
      setLastSyncedSeconds((prev) => (prev !== null && Math.abs(prev - parsedSeconds) < 5 ? prev : parsedSeconds));
      if (parsed.eventType !== 'ended') persistProgress(parsed.currentTime, parsed.duration);
      observePlaybackEnd(event, parsed, parsed.eventType === 'ended', /^(timeupdate|progress)$/i.test(parsed.eventType));
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [
    playerMode,
    resolved,
    media,
    mediaKey,
    mediaDisplayTitle,
    season,
    episode,
    audio,
    selectedProvider,
    aniSkipIntervals,
    persistProgress,
    handlePlaybackEnd,
    advanceAtOutro,
    shouldAutoplayEmbed,
    providerHandlesStartAt,
  ]);

  useEffect(() => {
    void saveWatchProgress({
      id: media.id,
      mediaType: media.mediaType,
      externalId: media.externalId,
      title: media.title,
      posterUrl: media.posterUrl,
      backdropUrl: media.backdropUrl,
      season,
      episode,
      audio,
      progressSeconds: initialTimeSeconds,
      durationSeconds: 0,
      provider: playerMode === 'hls' ? 'hls' : selectedProvider,
    }, { keepExisting: true });
  }, [
    media.id,
    media.mediaType,
    media.externalId,
    media.title,
    media.posterUrl,
    media.backdropUrl,
    season,
    episode,
    audio,
    selectedProvider,
    playerMode,
    initialTimeSeconds,
  ]);

  const handleSelectProvider = (id: EmbedProviderId) => {
    userPickedProviderRef.current = true;
    setSelectedProvider(id);
    savePreferences({ preferredProvider: id });
    setIframeKey((k) => k + 1);
    const target = providers.find((p) => p.id === id);
    if (target) {
      toast.info(`Switched to ${target.name}`, target.domain);
    }
  };

  const handleToggleShield = (mode: AdShieldMode) => {
    setShieldMode(mode);
    savePreferences({ adShieldMode: mode });
    setIframeKey((k) => k + 1);
    if (mode === 'strict') {
      toast.success('Strict Sandbox Active', 'Pop-ups and tab redirects blocked by browser sandbox.');
    } else {
      toast.warning('Balanced Mode Active', 'Sandbox relaxed for mirror compatibility.');
    }
  };

  const handleToggleRedirectGuard = (checked: boolean) => {
    setRedirectGuard(checked);
    savePreferences({ blockUnloadRedirects: checked });
  };

  const handleToggleCredentialless = (checked: boolean) => {
    setCredentialless(checked);
    savePreferences({ credentiallessEmbeds: checked });
    setIframeKey((k) => k + 1);
    toast.info(
      checked ? 'Cookie Isolation Enabled' : 'Cookie Isolation Disabled',
      checked
        ? 'Embeds run credentialless. Turn off if a player refuses to load.'
        : 'Standard embed storage restored for full compatibility.'
    );
  };

  const sendToActiveEmbed = useCallback((payload: Record<string, unknown>) => {
    const targetWin = activeMediaWindowRef.current ?? iframeRef.current?.contentWindow;
    if (!targetWin) return;
    try {
      targetWin.postMessage(payload, '*');
    } catch {
      // ignore cross-origin post failure
    }
  }, []);

  // Embeds play inside another site's frame, so only the Shield extension/userscript (which runs
  // inside that frame) can amplify them. HLS.js Direct boosts natively on the site instead.
  const boostSupported = companionSupportsVolumeBoost(companion);

  const sendBoost = useCallback(
    (gain: number) => {
      sendToActiveEmbed({ type: 'PLAYPOOL_PLAYER_CMD', action: 'setVolumeBoost', gain });
    },
    [sendToActiveEmbed]
  );

  // Players load late and swap servers/episodes, so re-announce the boost a few times after each load.
  useEffect(() => {
    if (!boostSupported || boost <= 1) return;
    const timers = [600, 1800, 4500, 9000].map((ms) => window.setTimeout(() => sendBoost(boost), ms));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [boost, boostSupported, sendBoost, iframeKey, selectedProvider, season, episode, audio]);

  const handleBoostChange = (value: number) => {
    const next = clampBoost(value);
    setBoost(next);
    saveBoost(next);
    if (boostSupported) sendBoost(next);
  };

  const openShieldSetup = () => {
    setShowCompanionSetup(true);
    window.setTimeout(
      () =>
        document
          .getElementById('pp-shield-setup')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      80
    );
  };

  const activeIntro = useMemo(
    () => resolveActiveIntroPrompt(embedMediaState, aniSkipIntervals, media.mediaType),
    [embedMediaState, aniSkipIntervals, media.mediaType]
  );

  const handleSkipIntro = () => {
    sendToActiveEmbed({
      type: 'PLAYPOOL_PLAYER_CMD',
      action: 'skipIntro',
      targetTime: activeIntro?.targetTime,
    });
    toast.info(activeIntro?.label ?? 'Skipped Intro');
  };

  const handleSubtitleOffsetChange = useCallback(
    (nextOffset: number) => {
      const clamped = Math.max(-30, Math.min(30, Number(nextOffset.toFixed(2))));
      setSubtitleOffset(clamped);
      sendToActiveEmbed({
        type: 'PLAYPOOL_PLAYER_CMD',
        action: 'setSubtitleOffset',
        offset: clamped,
      });
      pipControllerRef.current?.setSubtitleOffset(clamped);
    },
    [sendToActiveEmbed]
  );

  const handleToggleDocumentPip = async () => {
    if (pipControllerRef.current?.isOpen()) {
      pipControllerRef.current.close();
      pipControllerRef.current = null;
      setPipOpen(false);
      return;
    }

    if (!companion.active) {
      setShowCompanionSetup(true);
      toast.info(
        'Install PlayPool Chrome Shield v2.1',
        'Required to extract subtitles, detect intros, and power interactive Subtitle PiP.'
      );
      return;
    }

    if (!companion.pipCapable) {
      toast.info(
        'Subtitle PiP is Paused in Extension',
        'Open the PlayPool Shield extension popup in Chrome and toggle "Subtitle PiP + CC" on.'
      );
      return;
    }

    if (!isDocumentPipSupported()) {
      toast.warning(
        'Chrome 116+ Required',
        'Document Picture-in-Picture with subtitles and controls requires Chrome or Edge 116+.'
      );
      return;
    }

    if (!embedMediaState) {
      toast.info(
        'Press Play First',
        'Start video playback for a moment so PlayPool can attach to the stream and subtitles.'
      );
      return;
    }

    try {
      const controller = await openPlayPoolDocumentPip({
        title:
          media.mediaType === 'tv'
            ? `${media.title} · S${season}E${episode}`
            : media.mediaType === 'anime'
              ? `${media.title} · Ep ${episode}`
              : media.title,
        initialState: embedMediaState,
        initialIntro: activeIntro,
        initialCapturedTracks: capturedTracksRef.current,
        initialCrossFrameSubtitle: crossFrameSubRef.current,
        initialSubtitleOffset: subtitleOffset,
        onSubtitleOffsetChange: (nextOffset) => setSubtitleOffset(nextOffset),
        sendToEmbed: sendToActiveEmbed,
        onClose: () => {
          pipControllerRef.current = null;
          setPipOpen(false);
        },
      });
      pipControllerRef.current = controller;
      setPipOpen(true);
    } catch (err) {
      toast.error(
        'Could not open Subtitle PiP',
        err instanceof Error ? err.message : 'Please try clicking PiP + CC again.'
      );
    }
  };

  const sandboxTokens =
    resolved?.securityPolicy.sandboxStrictTokens || SANDBOX_STRICT_ATTR;

  const companionTotalBlocked =
    companionStats.scripts +
    companionStats.requests +
    companionStats.popups +
    companionStats.overlays;
  const totalBlockedCount = companionTotalBlocked + blockedPopups;

  const boostNotice = (
    <VolumeBoostControl
      value={boost}
      onChange={handleBoostChange}
      status={boostStatus}
      unavailableReason={
        !companion.active
          ? 'Boosting an embedded server needs the PlayPool Shield extension or userscript, because the video plays inside another site’s page. HLS.js Direct boosts with no install.'
          : !boostSupported
            ? 'Update PlayPool Shield (extension v2.4+ or userscript v2.3+) to boost embed audio.'
            : null
      }
      unavailableActions={
        companion.active
          ? [{ label: 'Use HLS.js Direct', onClick: () => setPlayerMode('hls') }]
          : [
              { label: 'Install PlayPool Shield', onClick: openShieldSetup, primary: true },
              { label: 'Use HLS.js Direct', onClick: () => setPlayerMode('hls') },
            ]
      }
    />
  );

  // A provider that refuses sandboxed frames shows an unhelpful error page, so say what to do instead.
  const activeBlockedBySandbox = Boolean(
    applySandbox && activeProvider?.available && !activeProvider.sandboxCompatible
  );
  const suggestedProvider =
    !activeBlockedBySandbox &&
    applySandbox &&
    recommendedProvider &&
    !recommendedUsable &&
    recommendedProvider.id !== activeProvider?.id
      ? recommendedProvider
      : null;
  const sandboxNotice =
    !sandboxNoticeDismissed && (activeBlockedBySandbox || suggestedProvider) ? (
      <div className="absolute inset-x-3 top-3 z-20 mx-auto flex max-w-xl items-center gap-3 rounded-[16px] bg-(--c-ink)/92 px-3.5 py-2.5 text-[12.5px] leading-snug text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md">
        <span className="min-w-0 flex-1">
          {activeBlockedBySandbox ? (
            <>
              <strong>{activeProvider?.name}</strong> blocks sandboxed frames and won’t play in Strict mode.
            </>
          ) : (
            <>
              <strong>{suggestedProvider?.name}</strong> has this episode but needs Balanced mode.
            </>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            handleToggleShield('balanced');
            if (suggestedProvider) handleSelectProvider(suggestedProvider.id);
          }}
          className="hig-btn-opal hig-press shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold"
        >
          {suggestedProvider ? `Use ${suggestedProvider.name}` : 'Use Balanced mode'}
        </button>
        <button
          type="button"
          onClick={() => setSandboxNoticeDismissed(true)}
          aria-label="Dismiss"
          className="shrink-0 rounded-full p-1 text-white/60 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    ) : null;

  const cleanStrictFallbackProvider = providers.find(
    (p) => p.available && p.sandboxCompatible && p.id !== activeProvider?.id
  );

  const modeBar = (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hig-segmented inline-flex rounded-[12px] p-1">
          <button
            type="button"
            onClick={() => setPlayerMode('embed')}
            className={`inline-flex items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[13px] font-medium transition ${
              playerMode === 'embed'
                ? 'hig-segmented-active font-semibold'
                : 'text-(--c-label)/60 hover:text-(--c-white)'
            }`}
          >
            <Server className="h-3.5 w-3.5" />
            Embed Servers
          </button>
          <button
            type="button"
            onClick={() => setPlayerMode('hls')}
            className={`inline-flex items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[13px] font-medium transition ${
              playerMode === 'hls'
                ? 'hig-segmented-active font-semibold'
                : 'text-(--c-label)/60 hover:text-(--c-white)'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            HLS.js Direct
            {activeHlsUrl && (
              <span className="ml-0.5 inline-flex h-2 w-2 rounded-full bg-(--c-green) shadow-[0_0_8px_rgba(48,209,88,0.75)]" />
            )}
          </button>
        </div>

        {media.mediaType === 'anime' && (
          <div className="flex items-center gap-2.5">
            <span className="text-[12px] font-medium text-(--c-label)/50">Audio</span>
            <div className="hig-segmented inline-flex rounded-[10px] p-0.5">
              <button
                type="button"
                onClick={() => {
                  onAudioChange('sub');
                  savePreferences({ preferredAudio: 'sub' });
                }}
                className={`rounded-[8px] px-3 py-1 text-[12px] font-semibold transition ${
                  audio === 'sub' ? 'hig-segmented-active' : 'text-(--c-label)/55 hover:text-(--c-white)'
                }`}
              >
                SUB
              </button>
              <button
                type="button"
                onClick={() => {
                  onAudioChange('dub');
                  savePreferences({ preferredAudio: 'dub' });
                }}
                className={`rounded-[8px] px-3 py-1 text-[12px] font-semibold transition ${
                  audio === 'dub' ? 'hig-segmented-active' : 'text-(--c-label)/55 hover:text-(--c-white)'
                }`}
              >
                DUB
              </button>
            </div>
          </div>
        )}
      </div>
  );

  const panels = (
          <div className="space-y-3">
          {/* Flat Frosted Server Switcher */}
          <div className="hig-frosted rounded-[16px] p-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex min-w-0 max-w-full items-center gap-2 overflow-x-auto pb-0.5 hide-scrollbar sm:flex-wrap sm:overflow-visible sm:pb-0">
                <span className="shrink-0 text-[12px] font-medium text-(--c-label)/50">Source</span>
                <div className="hig-segmented inline-flex max-w-full shrink-0 rounded-[11px] p-0.5 sm:min-w-0 sm:shrink sm:flex-wrap">
                  {providers.map((provider) => {
                    const isActive = activeProvider?.id === provider.id;
                    return (
                      <button
                        key={provider.id}
                        type="button"
                        disabled={!provider.available}
                        onClick={() => handleSelectProvider(provider.id)}
                        title={
                          provider.reason ||
                          `${provider.notes} (${
                            provider.sandboxCompatible ? 'Strict Sandbox OK' : 'Anti-Sandbox Mirror'
                          })`
                        }
                        className={`inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition ${
                          isActive
                            ? 'hig-segmented-active font-semibold'
                            : provider.available
                              ? 'text-(--c-label)/65 hover:text-(--c-white)'
                              : 'cursor-not-allowed text-(--c-label)/25'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            !provider.available
                              ? 'bg-(--c-white)/20'
                              : companion.active || provider.sandboxCompatible
                                ? 'bg-(--c-green)'
                                : 'bg-(--c-orange)'
                          }`}
                        />
                        <span>{provider.name}</span>
                        {provider.supportsSubDub && (
                          <span className="rounded bg-(--c-purple)/20 px-1.5 py-0.5 text-[10px] font-semibold text-(--c-purple)">
                            SUB/DUB
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {lastSyncedSeconds !== null && (
                  <span className="inline-flex items-center gap-1 text-[12px] text-(--c-green)">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved {Math.floor(lastSyncedSeconds / 60)}m {lastSyncedSeconds % 60}s
                  </span>
                )}
                {activeIntro && companion.active && (
                  <button
                    type="button"
                    onClick={handleSkipIntro}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-black transition hover:bg-white/90"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    {activeIntro.label}
                  </button>
                )}
                {companion.active && (
                  <div
                    className="hig-segmented inline-flex items-center rounded-full p-0.5 text-[11px]"
                    title="Shift in-frame & PiP subtitle timing (Click ±0.25s, Shift+Click ±1.0s). Positive advances delayed captions."
                  >
                    <button
                      type="button"
                      onClick={(e) =>
                        handleSubtitleOffsetChange(subtitleOffset - (e.shiftKey ? 1 : 0.25))
                      }
                      className="rounded-full px-2 py-1 font-semibold text-(--c-sub)/80 transition hover:bg-(--c-accent)/15 hover:text-(--c-white)"
                      aria-label="Delay subtitles by 0.25 seconds"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSubtitleOffsetChange(0)}
                      className={`rounded-full px-2 py-1 font-semibold tabular-nums transition ${
                        Math.abs(subtitleOffset) >= 0.01
                          ? 'bg-(--c-primary)/25 text-(--c-accent)'
                          : 'text-(--c-sub)/70 hover:text-(--c-white)'
                      }`}
                      title="Click to reset subtitle sync to 0.00s"
                    >
                      CC {subtitleOffset >= 0 ? '+' : ''}
                      {subtitleOffset.toFixed(2)}s
                    </button>
                    <button
                      type="button"
                      onClick={(e) =>
                        handleSubtitleOffsetChange(subtitleOffset + (e.shiftKey ? 1 : 0.25))
                      }
                      className="rounded-full px-2 py-1 font-semibold text-(--c-sub)/80 transition hover:bg-(--c-accent)/15 hover:text-(--c-white)"
                      aria-label="Advance subtitles by 0.25 seconds"
                    >
                      +
                    </button>
                  </div>
                )}
                {capturedHlsStreams.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPlayerMode('hls')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-(--c-green)/20 px-3 py-1.5 text-[12px] font-semibold text-(--c-green) ring-1 ring-(--c-green)/35 transition hover:bg-(--c-green)/30"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    Play in HLS.js
                  </button>
                )}
                {!immersive && boostNotice}
                <button
                  type="button"
                  onClick={() => void handleToggleDocumentPip()}
                  title={
                    companion.active && companion.pipCapable
                      ? 'Open floating Picture-in-Picture with Subtitles, Skip Intro, Scrubbing & Speed'
                      : 'Install PlayPool Chrome Shield v2 for Subtitle Picture-in-Picture'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                    pipOpen
                      ? 'bg-(--c-primary) text-(--c-on-primary)'
                      : companion.active && embedMediaState
                        ? 'bg-(--c-accent)/[0.18] text-(--c-text) hover:bg-(--c-accent)/[0.26]'
                        : 'hig-pill text-(--c-sub)/85 hover:text-(--c-text)'
                  }`}
                >
                  <PictureInPicture2 className="h-3.5 w-3.5" />
                  {pipOpen ? 'Close PiP' : 'PiP + CC'}
                </button>
                <button
                  type="button"
                  onClick={() => setIframeKey((k) => k + 1)}
                  className="hig-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium text-(--c-text)"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reload
                </button>
              </div>
            </div>

            {activeProvider && (
              <div className="mt-2.5 space-y-2.5 text-[12px] text-(--c-sub)/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p>
                    <span className="font-medium text-(--c-text)">{activeProvider.domain}</span> —{' '}
                    {activeProvider.notes}
                  </p>
                  {companion.active && companion.version && companion.version < '2.2.0' && (
                    <span className="rounded-full bg-(--c-primary)/15 px-2.5 py-0.5 text-[11px] font-medium text-(--c-accent)">
                      Update/Reload Chrome Shield to v2.2 for in-frame CC Sync
                    </span>
                  )}
                </div>
                {!companion.active && !activeProvider.sandboxCompatible && shieldMode === 'strict' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-(--c-orange)/25 bg-(--c-orange)/10 px-3 py-2 text-(--c-orange)">
                    <span>
                      <strong className="text-(--c-white)">{activeProvider.name}</strong> blocks sandboxed
                      iframes and may fail to load in Strict mode.
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleShield('balanced')}
                        className="rounded-full bg-(--c-orange)/25 px-2.5 py-1 text-[11px] font-semibold text-(--c-orange) hover:bg-(--c-orange)/35"
                      >
                        Use Balanced Mode
                      </button>
                      {cleanStrictFallbackProvider && (
                        <button
                          type="button"
                          onClick={() => handleSelectProvider(cleanStrictFallbackProvider.id)}
                          className="rounded-full bg-(--c-primary)/20 px-2.5 py-1 text-[11px] font-semibold text-(--c-accent) hover:bg-(--c-primary)/30"
                        >
                          Try {cleanStrictFallbackProvider.name} (Strict)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowCompanionSetup(true)}
                        className="rounded-full bg-(--c-white)/[0.1] px-2.5 py-1 text-[11px] font-medium text-(--c-white) hover:bg-(--c-white)/[0.18]"
                      >
                        Chrome Shield
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Flat Frosted Popup, Companion & Redirect Shield Strip */}
          <div className="hig-frosted rounded-[16px] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
                    companion.active || shieldMode === 'strict'
                      ? 'bg-(--c-green)/15 text-(--c-green)'
                      : 'bg-(--c-orange)/15 text-(--c-orange)'
                  }`}
                >
                  {companion.active || shieldMode === 'strict' ? (
                    <ShieldCheck className="h-4.5 w-4.5" />
                  ) : (
                    <ShieldAlert className="h-4.5 w-4.5" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-(--c-text)">
                      Ad &amp; Popup Shield
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        companion.active
                          ? 'bg-(--c-green)/20 text-(--c-green)'
                          : shieldMode === 'strict'
                            ? 'bg-(--c-green)/15 text-(--c-green)'
                            : 'bg-(--c-orange)/15 text-(--c-orange)'
                      }`}
                    >
                      {companion.active
                        ? companion.adBlockerEnabled
                          ? companion.source === 'extension'
                            ? `Chrome Extension v${companion.version ?? '2.1'}`
                            : `Userscript Shield v${companion.version ?? '2.1'}`
                          : 'Ad Blocker Paused (Ext)'
                        : shieldMode === 'strict'
                          ? 'Strict Sandbox'
                          : 'Balanced'}
                    </span>
                    {totalBlockedCount > 0 && (
                      <span className="rounded-full bg-(--c-green)/15 px-2 py-0.5 text-[10px] font-semibold text-(--c-green)">
                        {totalBlockedCount} blocked
                      </span>
                    )}
                    {hijacksDetected > 0 && !companion.active && shieldMode === 'balanced' && (
                      <span className="rounded-full bg-(--c-red)/15 px-2 py-0.5 text-[10px] font-semibold text-(--c-red)">
                        {hijacksDetected} hijack{hijacksDetected > 1 ? 's' : ''} detected
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[12px] text-(--c-label)/55">
                    {companion.active
                      ? 'PlayPool Companion is blocking ad networks, pop-ups, VAST pre-rolls, and overlays natively across all 7 sources with full playback compatibility.'
                      : shieldMode === 'strict'
                        ? 'Blocks popups and redirects via browser sandbox. For zero in-player ads in Chrome on every mirror, install PlayPool Chrome Shield.'
                        : 'Sandbox relaxed for mirror compatibility. Unload & Focus Hijack Guards stay active.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!companion.active && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowCompanionSetup((s) => !s)}
                      className="hig-btn-opal inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold"
                    >
                      <Puzzle className="h-3.5 w-3.5" />
                      Chrome Shield
                    </button>

                    <div className="hig-segmented inline-flex rounded-[10px] p-0.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() => handleToggleShield('strict')}
                        className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 font-medium transition ${
                          shieldMode === 'strict'
                            ? 'hig-segmented-active font-semibold'
                            : 'text-(--c-label)/55 hover:text-(--c-white)'
                        }`}
                      >
                        <Lock className="h-3 w-3 text-(--c-green)" />
                        Strict
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleShield('balanced')}
                        className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 font-medium transition ${
                          shieldMode === 'balanced'
                            ? 'hig-segmented-active font-semibold'
                            : 'text-(--c-label)/55 hover:text-(--c-white)'
                        }`}
                      >
                        <Shield className="h-3 w-3 text-(--c-orange)" />
                        Balanced
                      </button>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowShieldDetails((s) => !s)}
                  className="hig-pill inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium text-(--c-label)/80"
                >
                  Details
                  {showShieldDetails ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {hijacksDetected > 0 && !companion.active && shieldMode === 'balanced' && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-(--c-red)/10 px-3.5 py-2.5 text-[12px] text-(--c-red)">
                <span>Pop-under tab hijack detected in Balanced mode.</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowCompanionSetup(true)}
                    className="rounded-full bg-(--c-blue2)/20 px-2.5 py-1 text-[11px] font-semibold text-(--c-blue2) hover:bg-(--c-blue2)/30"
                  >
                    Install Chrome Shield
                  </button>
                  {cleanStrictFallbackProvider && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectProvider(cleanStrictFallbackProvider.id);
                        handleToggleShield('strict');
                      }}
                      className="rounded-full bg-(--c-green)/20 px-2.5 py-1 text-[11px] font-semibold text-(--c-green) hover:bg-(--c-green)/30"
                    >
                      Switch to {cleanStrictFallbackProvider.name} (Strict)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Bundled Chrome Extension & Tampermonkey Userscript Quick Install Card */}
            {showCompanionSetup && !companion.active && (
              <div id="pp-shield-setup" className="mt-3.5 grid gap-3 border-t border-(--c-white)/[0.08] pt-3.5 text-[12px] md:grid-cols-2">
                <div className="rounded-[12px] bg-(--c-white)/[0.045] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-(--c-white)">1. Chrome MV3 Extension v2 (Recommended)</p>
                    <span className="rounded-full bg-(--c-green)/15 px-2 py-0.5 text-[10px] font-semibold text-(--c-green)">
                      Tab Killer + Subtitle PiP
                    </span>
                  </div>
                  <p className="mt-1 text-(--c-label)/60">
                    Auto-closes spawned ad/redirect tabs from any nested iframe, blocks 100+ ad
                    networks, boosts embed volume up to 200%, extracts subtitles, and powers PlayPool&apos;s interactive{' '}
                    <strong className="text-(--c-white)">PiP + CC</strong> (Skip Intro, Scrubbing,
                    -10s/+10s/+85s &amp; Speed).
                  </p>
                  <ol className="mt-2 list-inside list-decimal space-y-0.5 text-[11px] text-(--c-label)/55">
                    <li>Download and unzip the extension folder below.</li>
                    <li>
                      Open <code className="text-(--c-white)">chrome://extensions</code> and enable{' '}
                      <strong className="text-(--c-white)">Developer mode</strong>.
                    </li>
                    <li>
                      Click <strong className="text-(--c-white)">Load unpacked</strong>, select the
                      unzipped folder, then refresh PlayPool.
                    </li>
                  </ol>
                  <a
                    href="/playpool-shield-extension.zip"
                    download="playpool-shield-extension.zip"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-semibold text-black transition hover:bg-white/90"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Chrome Extension (.zip)
                  </a>
                </div>

                <div className="rounded-[12px] bg-(--c-white)/[0.045] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-(--c-white)">2. Tampermonkey Userscript</p>
                    <span className="rounded-full bg-(--c-blue2)/15 px-2 py-0.5 text-[10px] font-semibold text-(--c-blue2)">
                      1-Click Install
                    </span>
                  </div>
                  <p className="mt-1 text-(--c-label)/60">
                    Works in Chrome, Edge, Safari, and Firefox with Tampermonkey or Violentmonkey.
                    Injects <code className="text-(--c-white)">document-start</code> popup, network, and
                    overlay blocking directly into embed frames.
                  </p>
                  <a
                    href="/playpool-shield.user.js"
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-(--c-white)/[0.12] px-3.5 py-1.5 text-[12px] font-semibold text-(--c-white) transition hover:bg-(--c-white)/[0.18]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Install Userscript (.user.js)
                  </a>
                </div>
              </div>
            )}

            {showShieldDetails && (
              <div className="mt-3.5 space-y-3 border-t border-(--c-white)/[0.08] pt-3.5 text-[12px]">
                {companion.active && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-[10px] bg-(--c-white)/[0.04] px-3 py-2">
                      <p className="text-[11px] text-(--c-label)/45">Ad Scripts Blocked</p>
                      <p className="mt-0.5 text-[16px] font-semibold text-(--c-white)">
                        {companionStats.scripts}
                      </p>
                    </div>
                    <div className="rounded-[10px] bg-(--c-white)/[0.04] px-3 py-2">
                      <p className="text-[11px] text-(--c-label)/45">Ad Requests Blocked</p>
                      <p className="mt-0.5 text-[16px] font-semibold text-(--c-white)">
                        {companionStats.requests}
                      </p>
                    </div>
                    <div className="rounded-[10px] bg-(--c-white)/[0.04] px-3 py-2">
                      <p className="text-[11px] text-(--c-label)/45">Popups Neutered</p>
                      <p className="mt-0.5 text-[16px] font-semibold text-(--c-white)">
                        {companionStats.popups + blockedPopups}
                      </p>
                    </div>
                    <div className="rounded-[10px] bg-(--c-white)/[0.04] px-3 py-2">
                      <p className="text-[11px] text-(--c-label)/45">Overlays Killed</p>
                      <p className="mt-0.5 text-[16px] font-semibold text-(--c-white)">
                        {companionStats.overlays}
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-[12px] bg-(--c-white)/[0.04] p-3">
                    <p className="font-semibold text-(--c-text)">Iframe Sandbox Lock</p>
                    <p className="mt-1 text-(--c-label)/55">
                      Strict mode omits <code className="text-(--c-text)">allow-popups</code> &amp;{' '}
                      <code className="text-(--c-text)">allow-top-navigation</code>. Auto-relaxes
                      when PlayPool Chrome Shield is detected so all mirrors play smoothly.
                    </p>
                  </div>
                  <div className="rounded-[12px] bg-(--c-white)/[0.04] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-(--c-text)">Cookie Isolation</p>
                      <HigSwitch
                        checked={credentialless}
                        onChange={handleToggleCredentialless}
                        ariaLabel="Toggle credentialless cookie isolation"
                      />
                    </div>
                    <p className="mt-1 text-(--c-label)/55">
                      Optional Chrome <code className="text-(--c-text)">credentialless</code> frame
                      isolation to block ad tracker cookies. Off by default for stream compatibility.
                    </p>
                  </div>
                  <div className="rounded-[12px] bg-(--c-white)/[0.04] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-(--c-text)">Unload &amp; Hijack Guard</p>
                      <HigSwitch
                        checked={redirectGuard}
                        onChange={handleToggleRedirectGuard}
                        ariaLabel="Toggle unload redirect guard"
                      />
                    </div>
                    <p className="mt-1 text-(--c-label)/55">
                      In Balanced mode, confirms unexpected tab redirects and detects pop-under tab
                      hijacks automatically.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
          </div>
  );

  const playbackBar = showPlaybackBar ? (
    <PlayerPlaybackBar
      videoLocked={videoLocked}
      onVideoLockChange={(locked) => {
        if (locked) pointerOverPlayerRef.current = false;
        setVideoLocked(locked);
      }}
      episodeControls={showEpisodeCatalog ? {
        previous: previousEpisode,
        next: nextEpisode,
        episodes: media.episodes,
        showSeason: media.mediaType === 'tv',
        busy: episodeNavigationPending,
        autoNext,
        onAutoNextChange: (enabled) => {
          autoNextRef.current = enabled;
          if (!enabled) attemptedOutroRef.current = null;
          setAutoNext(enabled);
          savePreferences({ autoNextEpisode: enabled });
        },
        onPrevious: () => void goToAdjacent('previous'),
        onNext: () => void goToAdjacent('next'),
      } : undefined}
    />
  ) : undefined;

  return (
    <div className={showPlaybackBar ? 'hig-player-with-bar relative' : 'relative'}>
    <div className="flex flex-col gap-3.5" inert={episodesOpen}>
      {immersive && chrome && (
        <PlayerChrome
          {...chrome}
          onOpenSettings={() => setSettingsOpen(true)}
          episodes={episodeCatalog ? {
            panelId: episodePanelId,
            open: episodesOpen,
            buttonRef: episodesButtonRef,
            onOpen: () => setEpisodeCatalogState('open'),
          } : undefined}
        >
          <SourceSelect
            providers={providers}
            activeId={activeProvider?.id ?? null}
            hlsActive={playerMode === 'hls'}
            hlsReady={Boolean(activeHlsUrl)}
            trustAllSources={companion.active}
            onSelectProvider={(id) => {
              setPlayerMode('embed');
              handleSelectProvider(id);
            }}
            onSelectHls={() => setPlayerMode('hls')}
          />
          {playerMode === 'embed' && boostNotice}
        </PlayerChrome>
      )}
      {!immersive && modeBar}

      {/* Main Player Surface */}
      {playerMode === 'hls' ? (
        <Suspense
          fallback={<div>
            <div className={`${playbackBar ? 'hig-immersive-video' : 'aspect-video'} w-full animate-pulse bg-(--c-white)/[0.04]`} />
            {playbackBar}
          </div>}
        >
        <HlsPlayer
          initialUrl={activeHlsUrl}
          title={mediaDisplayTitle}
          mediaKey={mediaKey}
          posterUrl={media.backdropUrl ?? media.posterUrl}
          refererHint={activeHlsReferer}
          initialTimeSeconds={
            embedMediaState?.currentTime && embedMediaState.currentTime > 3
              ? Math.floor(embedMediaState.currentTime)
              : startRef.current.value
          }
          capturedStreams={capturedHlsStreams}
          capturedSubtitles={capturedSubs}
          subtitleLookup={
            media.tmdbId
              ? {
                  tmdbId: media.tmdbId,
                  mediaType: media.mediaType === 'anime' && media.format === 'MOVIE' ? 'movie' : media.mediaType,
                  season,
                  episode,
                }
              : null
          }
          companionActive={companion.active}
          onSwitchToEmbed={() => setPlayerMode('embed')}
          onSelectCapturedStream={(st) => {
            setActiveHlsUrl(st.url);
            setActiveHlsReferer(st.referer || st.providerOrigin || null);
            saveMediaHlsStream(mediaKey, mediaDisplayTitle, st.url, st.referer);
          }}
          onStreamBound={(url) => {
            setActiveHlsUrl(url);
          }}
          onProgress={(currentTime, duration) => persistProgress(currentTime, duration, true)}
          onPlaybackPosition={autoNext && nextEpisode && aniSkipIntervals.length ? advanceAtOutro : undefined}
          onEnded={handlePlaybackEnd}
          videoLocked={videoLocked}
          playbackBar={playbackBar}
        />
        </Suspense>
      ) : (
        <div className={immersive ? undefined : 'hig-view-fade space-y-3'}>
          {/* Clean Cinema Frame (Edge-to-edge on mobile like native Apple TV / Netflix apps) */}
          <div
            onMouseEnter={() => {
              pointerOverPlayerRef.current = !videoLocked;
            }}
            onMouseLeave={() => {
              pointerOverPlayerRef.current = false;
            }}
            className={
              immersive
                ? 'hig-immersive-video relative w-full overflow-hidden bg-black'
                : 'hig-media relative -mx-4 aspect-video w-[calc(100%+2rem)] overflow-hidden bg-(--c-ink-deep) ring-1 ring-(--c-line)/[0.18] sm:mx-0 sm:w-full sm:rounded-[22px]'
            }
          >
            {resolvingProviders ? (
              <div className="flex h-full items-center justify-center">
                <BrandLoader label="Loading playback…" />
              </div>
            ) : activeProvider?.available && activeProvider.embedUrl ? (
              <iframe
                ref={setIframeElement}
                key={`${activeProvider.id}-${embedSrc}-${applySandbox}-${credentialless}-${iframeKey}`}
                src={embedSrc ?? undefined}
                title={`${media.title} — ${activeProvider.name}`}
                className={`h-full w-full border-0 ${videoLocked ? 'pointer-events-none' : ''}`}
                inert={videoLocked}
                tabIndex={videoLocked ? -1 : undefined}
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                referrerPolicy={activeProvider.id === 'megaplay' ? 'origin' : 'no-referrer'}
                sandbox={applySandbox ? sandboxTokens : undefined}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertCircle className="h-9 w-9 text-(--c-orange)" />
                <div className="space-y-1">
                  <p className="text-[15px] font-semibold text-(--c-white)">
                    {activeProvider?.name ?? 'Server'} unavailable for this title
                  </p>
                  <p className="max-w-md text-[13px] text-(--c-label)/60">
                    {activeProvider?.reason ??
                      'Switch to another server below or open the HLS.js Direct tab.'}
                  </p>
                </div>
              </div>
            )}
            {sandboxNotice}
          </div>

          {playbackBar}
          {!immersive && panels}
        </div>
      )}
      {immersive && settingsOpen && (
        <div
          className="hig-backdrop-enter fixed inset-0 z-40 flex items-end justify-center bg-black/55 sm:items-center sm:p-6"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Playback settings"
            onClick={(e) => e.stopPropagation()}
            className="hig-seg-uniform hig-frosted-popover hig-sheet-enter max-h-[82dvh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-t-[28px] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-[28px] sm:p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-(--c-white)">Playback settings</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="hig-pill hig-press flex h-8 w-8 items-center justify-center rounded-full text-(--c-sub)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {modeBar}
            {playerMode === 'embed' && panels}
          </div>
        </div>
      )}
    </div>
    {showEpisodeCatalog && episodeCatalog && episodeCatalogState !== 'closed' && (
      <PlayerEpisodeCatalog
        id={episodePanelId}
        media={media}
        routeId={episodeCatalog.routeId}
        season={season}
        episode={episode}
        open={episodesOpen}
        order={episodeCatalog.order}
        onOrderChange={episodeCatalog.onOrderChange}
        savedEpisodeKeys={episodeCatalog.savedEpisodeKeys}
        onClose={closeEpisodeCatalog}
        onClosed={finishEpisodeCatalogClose}
        onSelect={(nextSeason, nextEpisode, nextDetail, position) => {
          closeEpisodeCatalog();
          if (nextSeason === season && nextEpisode === episode) return;
          episodeRequestRef.current?.abort();
          episodeRequestRef.current = null;
          setEpisodeNavigationPending(false);
          switchEpisode(nextSeason, nextEpisode, nextDetail, position, false);
        }}
      />
    )}
    </div>
  );
}
