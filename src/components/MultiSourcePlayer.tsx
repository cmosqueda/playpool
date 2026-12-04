import { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import type {
  AdShieldMode,
  AudioTrack,
  EmbedProviderId,
  MediaDetail,
  ProviderResolveResponse,
} from '@shared/types';
import {
  parseValidatedProgressEvent,
  SANDBOX_STRICT_ATTR,
  subscribeBlockedPopups,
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
  const [playerMode, setPlayerMode] = useState<'embed' | 'hls'>('embed');
  const [selectedProvider, setSelectedProvider] = useState<EmbedProviderId>(
    initialPrefs.preferredProvider
  );
  const [shieldMode, setShieldMode] = useState<AdShieldMode>(initialPrefs.adShieldMode);
  const [redirectGuard, setRedirectGuard] = useState<boolean>(initialPrefs.blockUnloadRedirects);
  const [iframeKey, setIframeKey] = useState<number>(0);
  const [blockedPopups, setBlockedPopups] = useState<number>(0);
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

  useEffect(() => {
    if (!redirectGuard || playerMode !== 'embed' || shieldMode === 'strict') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [redirectGuard, playerMode, shieldMode]);

  useEffect(() => {
    if (playerMode !== 'embed') return;
    const allowedOrigins = resolved?.securityPolicy.allowedEmbedOrigins;

    const handleMessage = (event: MessageEvent) => {
      const parsed = parseValidatedProgressEvent(event, allowedOrigins);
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
  }, [playerMode, resolved, media, season, episode, audio, selectedProvider]);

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

  const activeProvider = providers.find((p) => p.id === selectedProvider) ?? providers[0] ?? null;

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
    setIframeKey((k) => k + 1);
    if (mode === 'strict') {
      toast.success('Strict Sandbox Active', 'Pop-ups and tab redirects blocked.');
    } else {
      toast.warning('Balanced Mode Active', 'Sandbox relaxed for compatibility.');
    }
  };

  const handleToggleRedirectGuard = (checked: boolean) => {
    setRedirectGuard(checked);
    savePreferences({ blockUnloadRedirects: checked });
  };

  const sandboxTokens =
    resolved?.securityPolicy.sandboxStrictTokens || SANDBOX_STRICT_ATTR;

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
          <div className="relative aspect-video w-full overflow-hidden rounded-[20px] bg-black ring-1 ring-white/[0.1]">
            {activeProvider?.available && activeProvider.embedUrl ? (
              <iframe
                key={`${activeProvider.id}-${activeProvider.embedUrl}-${shieldMode}-${iframeKey}`}
                src={activeProvider.embedUrl}
                title={`${media.title} — ${activeProvider.name}`}
                className="h-full w-full border-0"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                referrerPolicy="no-referrer"
                sandbox={shieldMode === 'strict' ? sandboxTokens : undefined}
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
                        title={provider.reason || provider.notes}
                        className={`inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition ${
                          isActive
                            ? 'hig-segmented-active font-semibold'
                            : provider.available
                              ? 'text-[#ebebf5]/65 hover:text-white'
                              : 'cursor-not-allowed text-[#ebebf5]/25'
                        }`}
                      >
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
              <p className="mt-2.5 text-[12px] text-[#ebebf5]/50">
                <span className="font-medium text-[#ebebf5]/75">{activeProvider.domain}</span> —{' '}
                {activeProvider.notes}
              </p>
            )}
          </div>

          {/* Flat Frosted Popup & Redirect Shield Strip */}
          <div className="hig-frosted rounded-[16px] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
                    shieldMode === 'strict'
                      ? 'bg-[#30d158]/15 text-[#30d158]'
                      : 'bg-[#ff9f0a]/15 text-[#ff9f0a]'
                  }`}
                >
                  {shieldMode === 'strict' ? (
                    <ShieldCheck className="h-4.5 w-4.5" />
                  ) : (
                    <ShieldAlert className="h-4.5 w-4.5" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-[#f5f5f7]">
                      Popup &amp; Redirect Shield
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        shieldMode === 'strict'
                          ? 'bg-[#30d158]/15 text-[#30d158]'
                          : 'bg-[#ff9f0a]/15 text-[#ff9f0a]'
                      }`}
                    >
                      {shieldMode === 'strict' ? 'Strict Sandbox' : 'Balanced'}
                    </span>
                    {blockedPopups > 0 && (
                      <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-[#ebebf5]/75">
                        {blockedPopups} blocked
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[12px] text-[#ebebf5]/55">
                    {shieldMode === 'strict'
                      ? 'Blocks iframe popups and tab redirects via browser sandbox. Switch to Balanced only if a server blocks sandboxing.'
                      : 'Sandbox relaxed for compatibility. CSP allowlist, no-referrer, and redirect guard stay active.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="hig-segmented inline-flex rounded-[10px] p-0.5 text-[12px]">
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

            {showShieldDetails && (
              <div className="mt-3.5 grid gap-3 border-t border-white/[0.08] pt-3.5 text-[12px] md:grid-cols-3">
                <div className="rounded-[12px] bg-white/[0.04] p-3">
                  <p className="font-semibold text-[#f5f5f7]">Iframe Sandbox Lock</p>
                  <p className="mt-1 text-[#ebebf5]/55">
                    Omits <code className="text-[#f5f5f7]">allow-popups</code> &amp;{' '}
                    <code className="text-[#f5f5f7]">allow-top-navigation</code> so the browser
                    engine blocks popups automatically.
                  </p>
                </div>
                <div className="rounded-[12px] bg-white/[0.04] p-3">
                  <p className="font-semibold text-[#f5f5f7]">CSP &amp; Origin Filter</p>
                  <p className="mt-1 text-[#ebebf5]/55">
                    HTTP CSP allows only approved embed origins. Cross-origin{' '}
                    <code className="text-[#f5f5f7]">postMessage</code> drops untrusted senders.
                  </p>
                </div>
                <div className="rounded-[12px] bg-white/[0.04] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-[#f5f5f7]">Unload Guard</p>
                    <HigSwitch
                      checked={redirectGuard}
                      onChange={handleToggleRedirectGuard}
                      ariaLabel="Toggle unload redirect guard"
                    />
                  </div>
                  <p className="mt-1 text-[#ebebf5]/55">
                    In Balanced mode, prompts before unexpected tab redirects. Pair with DNS
                    ad-blocking or uBlock Origin for zero popups.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
