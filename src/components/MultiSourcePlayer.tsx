import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Radio,
  RefreshCw,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldPlus,
  Sparkles,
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
  isProxyReadyEvent,
  parseProxyFallbackEvent,
  parseProxyShieldTelemetry,
  parseValidatedProgressEvent,
  SANDBOX_PROXY_ATTR,
  SANDBOX_STRICT_ATTR,
  subscribeBlockedPopups,
  type ShieldTelemetryCounts,
} from '@/lib/adShieldClient';
import { getPreferences, savePreferences, saveWatchProgress } from '@/lib/storage';
import { toast } from '@/lib/toast';
import { HlsPlayer } from './HlsPlayer';
import { HigSwitch } from './HigSwitch';

interface MultiSourcePlayerProps {
  media: MediaDetail;
  resolved: ProviderResolveResponse | null;
  season: number;
  episode: number;
  audio: AudioTrack;
  onAudioChange: (audio: AudioTrack) => void;
  initialTimeSeconds?: number;
}

const EMPTY_TELEMETRY: ShieldTelemetryCounts = {
  scripts: 0,
  requests: 0,
  popups: 0,
  overlays: 0,
};

export function MultiSourcePlayer({
  media,
  resolved,
  season,
  episode,
  audio,
  onAudioChange,
  initialTimeSeconds = 0,
}: MultiSourcePlayerProps) {
  const initialPrefs = useMemo(() => getPreferences(), []);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const pointerOverPlayerRef = useRef<boolean>(false);

  const [playerMode, setPlayerMode] = useState<'embed' | 'hls'>('embed');
  const [selectedProvider, setSelectedProvider] = useState<EmbedProviderId>(
    initialPrefs.preferredProvider
  );
  const [shieldMode, setShieldMode] = useState<AdShieldMode>(initialPrefs.adShieldMode);
  const [redirectGuard, setRedirectGuard] = useState<boolean>(initialPrefs.blockUnloadRedirects);
  const [iframeKey, setIframeKey] = useState<number>(0);
  const [blockedPopups, setBlockedPopups] = useState<number>(0);
  const [proxyStats, setProxyStats] = useState<ShieldTelemetryCounts>(EMPTY_TELEMETRY);
  const [proxyReady, setProxyReady] = useState<boolean>(false);
  const [proxyFallbacks, setProxyFallbacks] = useState<Partial<Record<EmbedProviderId, string>>>({});
  const [hijacksDetected, setHijacksDetected] = useState<number>(0);
  const [lastSyncedSeconds, setLastSyncedSeconds] = useState<number | null>(null);
  const [showShieldDetails, setShowShieldDetails] = useState<boolean>(false);

  const providers = resolved?.providers ?? [];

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

  const activeProvider = providers.find((p) => p.id === selectedProvider) ?? providers[0] ?? null;

  const fallbackReason = activeProvider ? proxyFallbacks[activeProvider.id] : undefined;
  const effectiveMode: AdShieldMode = useMemo(() => {
    if (shieldMode !== 'proxy') return shieldMode;
    if (!activeProvider?.proxyUrl || fallbackReason) {
      return activeProvider?.sandboxCompatible === false ? 'balanced' : 'strict';
    }
    return 'proxy';
  }, [shieldMode, activeProvider, fallbackReason]);

  const effectiveIframeSrc = useMemo(() => {
    if (!activeProvider?.available) return null;
    if (effectiveMode === 'proxy' && activeProvider.proxyUrl) {
      return activeProvider.proxyUrl;
    }
    return activeProvider.embedUrl;
  }, [activeProvider, effectiveMode]);

  // Reset per-frame telemetry when switching provider / mode / reloading
  useEffect(() => {
    setProxyStats(EMPTY_TELEMETRY);
    setProxyReady(false);
  }, [selectedProvider, effectiveMode, iframeKey, media.id, season, episode, audio]);

  // Apply Chrome 110+ credentialless attribute on direct cross-origin embeds to isolate ad cookies/storage
  const setIframeElement = useCallback(
    (node: HTMLIFrameElement | null) => {
      iframeRef.current = node;
      if (!node) return;
      if (effectiveMode !== 'proxy') {
        node.setAttribute('credentialless', '');
      } else {
        node.removeAttribute('credentialless');
      }
    },
    [effectiveMode]
  );

  // Unload redirect guard (active when sandbox is relaxed in Balanced mode)
  useEffect(() => {
    if (!redirectGuard || playerMode !== 'embed' || effectiveMode !== 'balanced') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [redirectGuard, playerMode, effectiveMode]);

  // Popunder / focus-hijack heuristic detector in Balanced mode
  useEffect(() => {
    if (playerMode !== 'embed' || effectiveMode !== 'balanced') return;
    return attachPopunderDetector({
      isPointerOverPlayer: () => pointerOverPlayerRef.current,
      onHijackDetected: () => {
        setHijacksDetected((c) => c + 1);
        toast.warning(
          'Pop-under Tab Hijack Detected',
          'Switch to Proxy Shield or a Strict-compatible source like VidLink for cleaner playback.'
        );
      },
    });
  }, [playerMode, effectiveMode]);

  // Unified postMessage listener: proxy telemetry, proxy auto-fallback, and validated watch progress
  useEffect(() => {
    if (playerMode !== 'embed') return;
    const allowedOrigins = resolved?.securityPolicy.allowedEmbedOrigins;

    const handleMessage = (event: MessageEvent) => {
      const activeWin = iframeRef.current?.contentWindow ?? null;

      // 1) Proxy Shield live telemetry
      if (effectiveMode === 'proxy') {
        const telemetry = parseProxyShieldTelemetry(event, activeWin);
        if (telemetry) {
          setProxyStats((prev) => ({
            scripts: prev.scripts + telemetry.scripts,
            requests: prev.requests + telemetry.requests,
            popups: prev.popups + telemetry.popups,
            overlays: prev.overlays + telemetry.overlays,
          }));
          return;
        }

        if (isProxyReadyEvent(event, activeWin)) {
          setProxyReady(true);
          return;
        }

        const fallback = parseProxyFallbackEvent(event, activeWin);
        if (fallback && activeProvider) {
          const fallbackTarget = activeProvider.sandboxCompatible ? 'Strict Sandbox' : 'Balanced Mode';
          setProxyFallbacks((prev) => ({ ...prev, [activeProvider.id]: fallback.reason }));
          toast.info(
            `Proxy bypassed by ${activeProvider.name}`,
            `Automatically switched to ${fallbackTarget} so playback continues smoothly.`
          );
          return;
        }
      }

      // 2) Validated watch-progress sync
      const parsed = parseValidatedProgressEvent(
        event,
        allowedOrigins,
        effectiveMode === 'proxy' ? activeWin : null
      );
      if (!parsed) return;
      setLastSyncedSeconds(Math.floor(parsed.currentTime));
      void saveWatchProgress({
        id: media.id,
        mediaType: media.mediaType,
        externalId: media.externalId,
        title: media.title,
        posterUrl: media.posterUrl,
        season,
        episode,
        audio,
        progressSeconds: Math.floor(parsed.currentTime),
        durationSeconds: Math.floor(parsed.duration),
        provider: selectedProvider,
      });
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [playerMode, resolved, media, season, episode, audio, selectedProvider, effectiveMode, activeProvider]);

  useEffect(() => {
    void saveWatchProgress({
      id: media.id,
      mediaType: media.mediaType,
      externalId: media.externalId,
      title: media.title,
      posterUrl: media.posterUrl,
      season,
      episode,
      audio,
      progressSeconds: initialTimeSeconds,
      durationSeconds: 0,
      provider: playerMode === 'hls' ? 'hls' : selectedProvider,
    });
  }, [
    media.id,
    media.mediaType,
    media.externalId,
    media.title,
    media.posterUrl,
    season,
    episode,
    audio,
    selectedProvider,
    playerMode,
    initialTimeSeconds,
  ]);

  const handleSelectProvider = (id: EmbedProviderId) => {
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
    if (mode === 'proxy' && activeProvider) {
      setProxyFallbacks((prev) => {
        const next = { ...prev };
        delete next[activeProvider.id];
        return next;
      });
    }
    setIframeKey((k) => k + 1);
    if (mode === 'proxy') {
      toast.success(
        'Proxy Shield Active (Beta)',
        'Strips ad scripts, intercepts ad requests, and removes click-trap overlays.'
      );
    } else if (mode === 'strict') {
      toast.success('Strict Sandbox Active', 'Pop-ups, cookies, and tab redirects isolated.');
    } else {
      toast.warning('Balanced Mode Active', 'Sandbox relaxed; Focus Hijack Guard active.');
    }
  };

  const handleToggleRedirectGuard = (checked: boolean) => {
    setRedirectGuard(checked);
    savePreferences({ blockUnloadRedirects: checked });
  };

  const sandboxStrictTokens =
    resolved?.securityPolicy.sandboxStrictTokens || SANDBOX_STRICT_ATTR;
  const sandboxProxyTokens =
    resolved?.securityPolicy.sandboxProxyTokens || SANDBOX_PROXY_ATTR;

  const activeSandboxAttr =
    effectiveMode === 'proxy'
      ? sandboxProxyTokens
      : effectiveMode === 'strict'
        ? sandboxStrictTokens
        : undefined;

  const totalProxyBlocked =
    proxyStats.scripts + proxyStats.requests + proxyStats.popups + proxyStats.overlays;
  const totalBlockedCount = totalProxyBlocked + blockedPopups;

  const cleanStrictFallbackProvider = providers.find(
    (p) => p.available && p.sandboxCompatible && p.id !== activeProvider?.id
  );

  return (
    <div className="space-y-3.5">
      {/* Top HIG Segmented Mode & Audio Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hig-segmented inline-flex rounded-[12px] p-1">
          <button
            type="button"
            onClick={() => setPlayerMode('embed')}
            className={`inline-flex items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[13px] font-medium transition ${
              playerMode === 'embed'
                ? 'hig-segmented-active font-semibold'
                : 'text-[#ebebf5]/60 hover:text-white'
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
                : 'text-[#ebebf5]/60 hover:text-white'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            HLS.js Direct
          </button>
        </div>

        {media.mediaType === 'anime' && (
          <div className="flex items-center gap-2.5">
            <span className="text-[12px] font-medium text-[#ebebf5]/50">Audio</span>
            <div className="hig-segmented inline-flex rounded-[10px] p-0.5">
              <button
                type="button"
                onClick={() => {
                  onAudioChange('sub');
                  savePreferences({ preferredAudio: 'sub' });
                }}
                className={`rounded-[8px] px-3 py-1 text-[12px] font-semibold transition ${
                  audio === 'sub' ? 'hig-segmented-active' : 'text-[#ebebf5]/55 hover:text-white'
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
                  audio === 'dub' ? 'hig-segmented-active' : 'text-[#ebebf5]/55 hover:text-white'
                }`}
              >
                DUB
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Player Surface */}
      {playerMode === 'hls' ? (
        <HlsPlayer
          initialUrl={resolved?.hlsStreamUrl ?? 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'}
          title={media.title}
          posterUrl={media.backdropUrl ?? media.posterUrl}
          initialTimeSeconds={initialTimeSeconds}
          onProgress={(currentTime, duration) => {
            void saveWatchProgress({
              id: media.id,
              mediaType: media.mediaType,
              externalId: media.externalId,
              title: media.title,
              posterUrl: media.posterUrl,
              season,
              episode,
              audio,
              progressSeconds: Math.floor(currentTime),
              durationSeconds: Math.floor(duration),
              provider: 'hls',
            });
          }}
        />
      ) : (
        <div className="space-y-3">
          {/* Clean Cinema Frame */}
          <div
            onMouseEnter={() => {
              pointerOverPlayerRef.current = true;
            }}
            onMouseLeave={() => {
              pointerOverPlayerRef.current = false;
            }}
            className="relative aspect-video w-full overflow-hidden rounded-[20px] bg-black ring-1 ring-white/[0.1]"
          >
            {activeProvider?.available && effectiveIframeSrc ? (
              <iframe
                ref={setIframeElement}
                key={`${activeProvider.id}-${effectiveIframeSrc}-${effectiveMode}-${iframeKey}`}
                src={effectiveIframeSrc}
                title={`${media.title} — ${activeProvider.name}`}
                className="h-full w-full border-0"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                referrerPolicy="no-referrer"
                sandbox={activeSandboxAttr}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertCircle className="h-9 w-9 text-[#ff9f0a]" />
                <div className="space-y-1">
                  <p className="text-[15px] font-semibold text-white">
                    {activeProvider?.name ?? 'Server'} unavailable for this title
                  </p>
                  <p className="max-w-md text-[13px] text-[#ebebf5]/60">
                    {activeProvider?.reason ??
                      'Switch to another server below or open the HLS.js Direct tab.'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Flat Frosted Server Switcher */}
          <div className="hig-frosted rounded-[16px] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-medium text-[#ebebf5]/50">Source</span>
                <div className="hig-segmented inline-flex flex-wrap rounded-[11px] p-0.5">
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
                              ? 'text-[#ebebf5]/65 hover:text-white'
                              : 'cursor-not-allowed text-[#ebebf5]/25'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            !provider.available
                              ? 'bg-white/20'
                              : provider.sandboxCompatible
                                ? 'bg-[#30d158]'
                                : 'bg-[#ff9f0a]'
                          }`}
                        />
                        <span>{provider.name}</span>
                        {provider.supportsSubDub && (
                          <span className="rounded bg-[#bf5af2]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#d98fff]">
                            SUB/DUB
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {lastSyncedSeconds !== null && (
                  <span className="inline-flex items-center gap-1 text-[12px] text-[#30d158]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved {Math.floor(lastSyncedSeconds / 60)}m {lastSyncedSeconds % 60}s
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setIframeKey((k) => k + 1)}
                  className="hig-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium text-[#f5f5f7]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reload
                </button>
              </div>
            </div>

            {activeProvider && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#ebebf5]/50">
                <p>
                  <span className="font-medium text-[#ebebf5]/75">{activeProvider.domain}</span> —{' '}
                  {activeProvider.notes}
                </p>
                {!activeProvider.sandboxCompatible && effectiveMode === 'strict' && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleShield('proxy')}
                      className="rounded-full bg-[#0a84ff]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#409cff] hover:bg-[#0a84ff]/25"
                    >
                      Try Proxy Shield
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleShield('balanced')}
                      className="rounded-full bg-[#ff9f0a]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#ffb340] hover:bg-[#ff9f0a]/25"
                    >
                      Use Balanced
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Flat Frosted Popup, Overlay & Proxy Shield Strip */}
          <div className="hig-frosted rounded-[16px] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
                    effectiveMode === 'proxy'
                      ? 'bg-[#0a84ff]/15 text-[#409cff]'
                      : effectiveMode === 'strict'
                        ? 'bg-[#30d158]/15 text-[#30d158]'
                        : 'bg-[#ff9f0a]/15 text-[#ff9f0a]'
                  }`}
                >
                  {effectiveMode === 'proxy' ? (
                    <ShieldPlus className="h-4.5 w-4.5" />
                  ) : effectiveMode === 'strict' ? (
                    <ShieldCheck className="h-4.5 w-4.5" />
                  ) : (
                    <ShieldAlert className="h-4.5 w-4.5" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-[#f5f5f7]">
                      Ad, Popup &amp; Redirect Shield
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        effectiveMode === 'proxy'
                          ? 'bg-[#0a84ff]/15 text-[#409cff]'
                          : effectiveMode === 'strict'
                            ? 'bg-[#30d158]/15 text-[#30d158]'
                            : 'bg-[#ff9f0a]/15 text-[#ff9f0a]'
                      }`}
                    >
                      {effectiveMode === 'proxy'
                        ? proxyReady
                          ? 'Proxy Shield Active'
                          : 'Proxy Shield (Beta)'
                        : effectiveMode === 'strict'
                          ? 'Strict Sandbox'
                          : 'Balanced'}
                    </span>
                    {shieldMode === 'proxy' && fallbackReason && (
                      <span className="rounded-full bg-[#ff9f0a]/15 px-2 py-0.5 text-[10px] font-medium text-[#ffb340]">
                        Auto-fallback
                      </span>
                    )}
                    {totalBlockedCount > 0 && (
                      <span className="rounded-full bg-[#30d158]/15 px-2 py-0.5 text-[10px] font-semibold text-[#30d158]">
                        {totalBlockedCount} blocked
                      </span>
                    )}
                    {hijacksDetected > 0 && effectiveMode === 'balanced' && (
                      <span className="rounded-full bg-[#ff453a]/15 px-2 py-0.5 text-[10px] font-semibold text-[#ff6961]">
                        {hijacksDetected} hijack{hijacksDetected > 1 ? 's' : ''} detected
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[12px] text-[#ebebf5]/55">
                    {effectiveMode === 'proxy'
                      ? 'Sanitizes embed HTML, strips ad scripts, intercepts ad requests, and kills click-trap overlays inside an opaque sandbox.'
                      : effectiveMode === 'strict'
                        ? 'Blocks popups, tab redirects, and third-party ad cookies via Strict Sandbox + credentialless isolation.'
                        : 'Sandbox relaxed for anti-sandbox mirrors. Credentialless isolation, unload guard, and focus-hijack detection stay active.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="hig-segmented inline-flex rounded-[10px] p-0.5 text-[12px]">
                  <button
                    type="button"
                    onClick={() => handleToggleShield('proxy')}
                    className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 font-medium transition ${
                      shieldMode === 'proxy'
                        ? 'hig-segmented-active font-semibold'
                        : 'text-[#ebebf5]/55 hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-3 w-3 text-[#409cff]" />
                    Proxy
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleShield('strict')}
                    className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 font-medium transition ${
                      shieldMode === 'strict'
                        ? 'hig-segmented-active font-semibold'
                        : 'text-[#ebebf5]/55 hover:text-white'
                    }`}
                  >
                    <Lock className="h-3 w-3 text-[#30d158]" />
                    Strict
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleShield('balanced')}
                    className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 font-medium transition ${
                      shieldMode === 'balanced'
                        ? 'hig-segmented-active font-semibold'
                        : 'text-[#ebebf5]/55 hover:text-white'
                    }`}
                  >
                    <Shield className="h-3 w-3 text-[#ff9f0a]" />
                    Balanced
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowShieldDetails((s) => !s)}
                  className="hig-pill inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium text-[#ebebf5]/80"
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

            {hijacksDetected > 0 && effectiveMode === 'balanced' && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-[#ff453a]/10 px-3.5 py-2.5 text-[12px] text-[#ffb4af]">
                <span>
                  This mirror attempted a pop-under tab hijack in Balanced mode.
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleShield('proxy')}
                    className="rounded-full bg-[#0a84ff]/20 px-2.5 py-1 text-[11px] font-semibold text-[#64b0ff] hover:bg-[#0a84ff]/30"
                  >
                    Try Proxy Shield
                  </button>
                  {cleanStrictFallbackProvider && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectProvider(cleanStrictFallbackProvider.id);
                        handleToggleShield('strict');
                      }}
                      className="rounded-full bg-[#30d158]/20 px-2.5 py-1 text-[11px] font-semibold text-[#5ee07d] hover:bg-[#30d158]/30"
                    >
                      Switch to {cleanStrictFallbackProvider.name} (Strict)
                    </button>
                  )}
                </div>
              </div>
            )}

            {showShieldDetails && (
              <div className="mt-3.5 space-y-3 border-t border-white/[0.08] pt-3.5 text-[12px]">
                {effectiveMode === 'proxy' && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-[10px] bg-white/[0.04] px-3 py-2">
                      <p className="text-[11px] text-[#ebebf5]/45">Ad Scripts Stripped</p>
                      <p className="mt-0.5 text-[16px] font-semibold text-white">
                        {proxyStats.scripts}
                      </p>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.04] px-3 py-2">
                      <p className="text-[11px] text-[#ebebf5]/45">Ad Requests Blocked</p>
                      <p className="mt-0.5 text-[16px] font-semibold text-white">
                        {proxyStats.requests}
                      </p>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.04] px-3 py-2">
                      <p className="text-[11px] text-[#ebebf5]/45">Popups Neutered</p>
                      <p className="mt-0.5 text-[16px] font-semibold text-white">
                        {proxyStats.popups + blockedPopups}
                      </p>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.04] px-3 py-2">
                      <p className="text-[11px] text-[#ebebf5]/45">Overlays Killed</p>
                      <p className="mt-0.5 text-[16px] font-semibold text-white">
                        {proxyStats.overlays}
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-[12px] bg-white/[0.04] p-3">
                    <p className="font-semibold text-[#f5f5f7]">Sanitized Proxy Shield (Beta)</p>
                    <p className="mt-1 text-[#ebebf5]/55">
                      Strips ad scripts server-side and injects a{' '}
                      <code className="text-[#f5f5f7]">document_start</code> filter inside an
                      opaque-origin sandbox. Auto-falls back if a mirror blocks proxying.
                    </p>
                  </div>
                  <div className="rounded-[12px] bg-white/[0.04] p-3">
                    <p className="font-semibold text-[#f5f5f7]">Credentialless Sandbox</p>
                    <p className="mt-1 text-[#ebebf5]/55">
                      Direct embeds run with <code className="text-[#f5f5f7]">credentialless</code>{' '}
                      isolation (Chrome 110+) + Strict Sandbox omitting{' '}
                      <code className="text-[#f5f5f7]">allow-popups</code> &amp;{' '}
                      <code className="text-[#f5f5f7]">allow-top-navigation</code>.
                    </p>
                  </div>
                  <div className="rounded-[12px] bg-white/[0.04] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[#f5f5f7]">Unload &amp; Hijack Guard</p>
                      <HigSwitch
                        checked={redirectGuard}
                        onChange={handleToggleRedirectGuard}
                        ariaLabel="Toggle unload redirect guard"
                      />
                    </div>
                    <p className="mt-1 text-[#ebebf5]/55">
                      In Balanced mode, prompts before tab redirects and alerts when a click triggers
                      a background pop-under hijack.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
