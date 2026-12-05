import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ChevronRight,
  GlobeLock,
  HardDrive,
  Lock,
  Radio,
  RefreshCw,
  Server,
  Settings,
  Shield,
  Sparkles,
} from 'lucide-react';
import type { ProviderStatusResponse } from '@shared/types';
import { fetchProviderStatus } from '@/lib/api';
import {
  getBrowserStorageStats,
  getPreferences,
  savePreferences,
  type BrowserStorageStats,
  type UserPreferences,
} from '@/lib/storage';
import { toast } from '@/lib/toast';
import { HigSwitch } from '@/components/HigSwitch';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value < 10 && idx > 0 ? value.toFixed(1) : Math.round(value)} ${units[idx]}`;
}

export function SettingsPage() {
  const [prefs, setPrefs] = useState<UserPreferences>(() => getPreferences());
  const [storageStats, setStorageStats] = useState<BrowserStorageStats | null>(null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusResponse | null>(null);
  const [checkingSources, setCheckingSources] = useState<boolean>(true);

  const loadStorage = async () => {
    const stats = await getBrowserStorageStats();
    setStorageStats(stats);
  };

  const loadSources = async (forceRefresh = false) => {
    setCheckingSources(true);
    try {
      const status = await fetchProviderStatus(forceRefresh);
      setProviderStatus(status);
      if (forceRefresh) {
        const onlineCount = status.providers.filter((p) => p.reachable).length;
        toast.info(
          'Source status updated',
          `${onlineCount} of ${status.providers.length} streaming sources are reachable.`
        );
      }
    } catch {
      if (forceRefresh) {
        toast.error('Could not check sources', 'Please try again in a moment.');
      }
    } finally {
      setCheckingSources(false);
    }
  };

  useEffect(() => {
    void loadStorage();
    void loadSources(false);
  }, []);

  const updatePref = (patch: Partial<UserPreferences>, feedbackTitle?: string, feedbackDesc?: string) => {
    setPrefs(savePreferences(patch));
    void loadStorage();
    if (feedbackTitle) {
      toast.success(feedbackTitle, feedbackDesc);
    }
  };

  return (
    <div className="space-y-9 pb-12">
      <div className="max-w-3xl space-y-1.5">
        <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#ebebf5]/45">
          <Settings className="h-3.5 w-3.5" />
          Preferences &amp; System
        </p>
        <h1 className="text-[32px] font-bold tracking-[-0.03em] text-white">Settings</h1>
        <p className="text-[14px] text-[#ebebf5]/55">
          Browser protections, local storage usage, and live streaming source availability.
        </p>
      </div>

      {/* 1. Browser Protections & Playback Preferences */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/45">
          Browser Protections
        </h2>
        <div className="hig-frosted divide-y divide-white/[0.08] overflow-hidden rounded-[18px]">
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#30d158]/15 text-[#30d158]">
                <Lock className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-white">Embed Ad &amp; Sandbox Shield</p>
                <p className="text-[12px] text-[#ebebf5]/50">
                  Proxy (Beta) strips ad scripts &amp; click-trap overlays; Strict blocks pop-ups and ad cookies.
                </p>
              </div>
            </div>
            <div className="hig-segmented inline-flex rounded-[10px] p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() =>
                  updatePref(
                    { adShieldMode: 'proxy' },
                    'Proxy Shield Enabled (Beta)',
                    'Sanitizes compatible embeds and injects runtime ad/overlay blocking.'
                  )
                }
                className={`rounded-[8px] px-3 py-1 font-medium ${
                  prefs.adShieldMode === 'proxy'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-[#ebebf5]/60'
                }`}
              >
                Proxy (Beta)
              </button>
              <button
                type="button"
                onClick={() =>
                  updatePref({ adShieldMode: 'strict' }, 'Strict Sandbox Enabled', 'Pop-ups, cookies, and tab redirects blocked.')
                }
                className={`rounded-[8px] px-3 py-1 font-medium ${
                  prefs.adShieldMode === 'strict'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-[#ebebf5]/60'
                }`}
              >
                Strict
              </button>
              <button
                type="button"
                onClick={() =>
                  updatePref(
                    { adShieldMode: 'balanced' },
                    'Balanced Mode Selected',
                    'Sandbox relaxed for anti-sandbox mirrors; Focus Hijack Guard active.'
                  )
                }
                className={`rounded-[8px] px-3 py-1 font-medium ${
                  prefs.adShieldMode === 'balanced'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-[#ebebf5]/60'
                }`}
              >
                Balanced
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#0a84ff]/15 text-[#0a84ff]">
                <Shield className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-white">Top-Window Redirect Guard</p>
                <p className="text-[12px] text-[#ebebf5]/50">
                  Asks before leaving the page if an unsandboxed player tries to redirect your tab.
                </p>
              </div>
            </div>
            <HigSwitch
              checked={prefs.blockUnloadRedirects}
              onChange={(checked) =>
                updatePref(
                  { blockUnloadRedirects: checked },
                  checked ? 'Redirect Guard Enabled' : 'Redirect Guard Disabled'
                )
              }
              ariaLabel="Top-Window Redirect Guard"
            />
          </div>

          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#bf5af2]/15 text-[#bf5af2]">
                <Sparkles className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-white">Fluid Transitions &amp; Animations</p>
                <p className="text-[12px] text-[#ebebf5]/50">
                  Smooth spring page transitions, carousel motion, and full frosted blur. Turn off for low-end devices.
                </p>
              </div>
            </div>
            <HigSwitch
              checked={prefs.fluidAnimations}
              onChange={(checked) =>
                updatePref(
                  { fluidAnimations: checked },
                  checked ? 'Fluid Animations Enabled' : 'Reduced Motion Enabled',
                  checked
                    ? 'Smooth spring transitions and frosted blur active.'
                    : 'Animations and heavy blur reduced for faster performance.'
                )
              }
              ariaLabel="Fluid Transitions and Animations"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div>
              <p className="text-[14px] font-medium text-white">Default Video Source</p>
              <p className="text-[12px] text-[#ebebf5]/50">Preferred server when opening a title</p>
            </div>
            <select
              value={prefs.preferredProvider}
              onChange={(e) =>
                updatePref({
                  preferredProvider: e.target.value as UserPreferences['preferredProvider'],
                })
              }
              className="hig-input rounded-[10px] px-3 py-1.5 text-[13px]"
            >
              <option value="vidlink" className="bg-[#1c1c1e]">VidLink</option>
              <option value="vidfast" className="bg-[#1c1c1e]">VidFast</option>
              <option value="cinesrc" className="bg-[#1c1c1e]">CineSrc</option>
              <option value="twoembed" className="bg-[#1c1c1e]">2Embed</option>
              <option value="vidsrcme" className="bg-[#1c1c1e]">VidSrc.me</option>
              <option value="vidsrcto" className="bg-[#1c1c1e]">VidSrc.to</option>
              <option value="vidsrcsh" className="bg-[#1c1c1e]">VidSrc.sh</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div>
              <p className="text-[14px] font-medium text-white">Default Anime Audio</p>
              <p className="text-[12px] text-[#ebebf5]/50">Preferred track for anime playback</p>
            </div>
            <div className="hig-segmented inline-flex rounded-[10px] p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => updatePref({ preferredAudio: 'sub' })}
                className={`rounded-[8px] px-3.5 py-1 font-medium ${
                  prefs.preferredAudio === 'sub'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-[#ebebf5]/60'
                }`}
              >
                SUB
              </button>
              <button
                type="button"
                onClick={() => updatePref({ preferredAudio: 'dub' })}
                className={`rounded-[8px] px-3.5 py-1 font-medium ${
                  prefs.preferredAudio === 'dub'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-[#ebebf5]/60'
                }`}
              >
                DUB
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. IndexedDB & Browser Local Storage Consumption / Status */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/45">
            Browser Storage (IndexedDB &amp; Local Storage)
          </h2>
          <Link
            to="/library"
            className="inline-flex items-center gap-0.5 text-[12px] font-medium text-[#0a84ff] hover:underline"
          >
            Manage in Library
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="hig-frosted space-y-5 rounded-[18px] p-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#0a84ff]/15 text-[#0a84ff]">
              <HardDrive className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[15px] font-semibold text-white">
                {storageStats?.indexedDbSupported ? 'IndexedDB Active' : 'Local Storage Only'}
              </p>
              <p className="text-[12px] text-[#ebebf5]/55">
                All viewer data is stored locally in this browser with no account required.
              </p>
            </div>
          </div>

          {storageStats && (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="text-[#ebebf5]/70">
                    Used:{' '}
                    <strong className="text-white">{formatBytes(storageStats.usageBytes)}</strong>
                    {' · '}
                    LocalStorage:{' '}
                    <strong className="text-white">
                      {formatBytes(storageStats.localStorageBytes)}
                    </strong>
                  </span>
                  <span className="text-[#ebebf5]/45">
                    {storageStats.quotaBytes > 0
                      ? `Quota: ${formatBytes(storageStats.quotaBytes)} (${storageStats.usagePercent}%)`
                      : 'Browser-managed quota'}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.1]">
                  <div
                    className="h-full rounded-full bg-[#0a84ff] transition-all"
                    style={{ width: `${Math.max(2, Math.min(100, storageStats.usagePercent))}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[12px] bg-white/[0.045] p-3">
                  <p className="text-[11px] text-[#ebebf5]/50">Bookmarks</p>
                  <p className="mt-0.5 text-[18px] font-semibold text-white">
                    {storageStats.counts.watchlist}
                  </p>
                </div>
                <div className="rounded-[12px] bg-white/[0.045] p-3">
                  <p className="text-[11px] text-[#ebebf5]/50">Playlists</p>
                  <p className="mt-0.5 text-[18px] font-semibold text-white">
                    {storageStats.counts.playlists}{' '}
                    <span className="text-[11px] font-normal text-[#ebebf5]/45">
                      ({storageStats.counts.playlistItems} items)
                    </span>
                  </p>
                </div>
                <div className="rounded-[12px] bg-white/[0.045] p-3">
                  <p className="text-[11px] text-[#ebebf5]/50">Watch History</p>
                  <p className="mt-0.5 text-[18px] font-semibold text-white">
                    {storageStats.counts.watchHistory}
                  </p>
                </div>
                <div className="rounded-[12px] bg-white/[0.045] p-3">
                  <p className="text-[11px] text-[#ebebf5]/50">Saved HLS Links</p>
                  <p className="mt-0.5 text-[18px] font-semibold text-white">
                    {storageStats.counts.savedHlsStreams}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 3. Streaming Source Link Status */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/45">
            Streaming Source Status
          </h2>
          <button
            type="button"
            disabled={checkingSources}
            onClick={() => void loadSources(true)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0a84ff] hover:underline disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingSources ? 'animate-spin' : ''}`} />
            {checkingSources ? 'Checking…' : 'Check Now'}
          </button>
        </div>

        <div className="hig-frosted divide-y divide-white/[0.08] overflow-hidden rounded-[18px]">
          {checkingSources && !providerStatus ? (
            <div className="px-5 py-6 text-center text-[13px] text-[#ebebf5]/55">
              Checking source reachability…
            </div>
          ) : (
            (providerStatus?.providers ?? []).map((src) => {
              const dotClass =
                src.status === 'online'
                  ? 'bg-[#30d158]'
                  : src.status === 'degraded'
                    ? 'bg-[#ff9f0a]'
                    : 'bg-[#ff453a]';

              const labelClass =
                src.status === 'online'
                  ? 'text-[#30d158]'
                  : src.status === 'degraded'
                    ? 'text-[#ff9f0a]'
                    : 'text-[#ff453a]';

              const statusText =
                src.status === 'online'
                  ? 'Reachable'
                  : src.status === 'degraded'
                    ? 'Reachable (Protected)'
                    : 'Unreachable';

              return (
                <div
                  key={src.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-white/[0.07] text-[#ebebf5]/80">
                      <Server className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[14px] font-medium text-white">{src.name}</p>
                      <p className="text-[12px] text-[#ebebf5]/45">{src.domain}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-[12px]">
                    {src.latencyMs !== null && (
                      <span className="text-[#ebebf5]/45">{src.latencyMs} ms</span>
                    )}
                    <span className={`inline-flex items-center gap-1.5 font-medium ${labelClass}`}>
                      <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                      {statusText}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 4. Simplified Defense-in-Depth Architecture */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#ebebf5]/45">
          Defense-in-Depth Architecture
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="hig-frosted rounded-[18px] p-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#30d158]/15 text-[#30d158]">
              <Lock className="h-4.5 w-4.5" />
            </span>
            <h3 className="mt-3 text-[15px] font-semibold text-white">1. Credentialless Sandbox</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#ebebf5]/60">
              Strict mode isolates video frames with browser sandboxing and credentialless cookie
              isolation so pop-ups, trackers, downloads, and tab redirects are blocked natively.
            </p>
          </div>

          <div className="hig-frosted rounded-[18px] p-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#0a84ff]/15 text-[#0a84ff]">
              <GlobeLock className="h-4.5 w-4.5" />
            </span>
            <h3 className="mt-3 text-[15px] font-semibold text-white">2. Sanitized Proxy Shield</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#ebebf5]/60">
              Experimental Proxy Shield strips ad scripts server-side and injects a first-run
              runtime blocker inside an opaque sandbox—with automatic fallback if blocked.
            </p>
          </div>

          <div className="hig-frosted rounded-[18px] p-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#bf5af2]/15 text-[#bf5af2]">
              <Radio className="h-4.5 w-4.5" />
            </span>
            <h3 className="mt-3 text-[15px] font-semibold text-white">3. Direct HLS &amp; Hijack Guard</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#ebebf5]/60">
              Native HLS.js plays streams with zero third-party frames, while Balanced mode watches
              for background pop-under tab hijacks and verifies all player messages.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
