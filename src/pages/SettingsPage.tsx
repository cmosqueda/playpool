import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Check,
  Palette,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  GlobeLock,
  HardDrive,
  Lock,
  Puzzle,
  Radio,
  RefreshCw,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ProviderStatusResponse } from '@shared/types';
import { fetchProviderStatus } from '@/lib/api';
import { subscribeCompanionShield, type CompanionShieldState } from '@/lib/adShieldClient';
import {
  getBrowserStorageStats,
  getPreferences,
  getUserConsent,
  savePreferences,
  type BrowserStorageStats,
  type RenderQuality,
  type UserPreferences,
} from '@/lib/storage';
import { toast } from '@/lib/toast';
import { THEMES } from '@/lib/theme';
import { HigSwitch } from '@/components/HigSwitch';
import { InstallAppCard } from '@/components/InstallAppCard';
import { AppVersionsCard } from '@/components/AppVersionsCard';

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
  const [companion, setCompanion] = useState<CompanionShieldState>({
    active: false,
    source: null,
    version: null,
    adBlockerEnabled: false,
    pipCapable: false,
  });
  const consentRecord = getUserConsent();

  const openPolicyModal = (tab: 'overview' | 'privacy' | 'terms') => {
    window.dispatchEvent(new CustomEvent('playpool:open-consent', { detail: { tab } }));
  };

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
    return subscribeCompanionShield(setCompanion);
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
        <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-(--c-accent)/80">
          <Settings className="h-3.5 w-3.5" />
          Preferences &amp; System
        </p>
        <h1 className="text-[32px] font-bold tracking-[-0.03em] text-(--c-text)">Settings</h1>
        <p className="text-[14px] text-(--c-sub)/65">
          Rendering performance, browser protections, local storage, and live streaming source availability.
        </p>
      </div>

      <InstallAppCard />
      <AppVersionsCard />

      {/* 1. Browser Protections & Playback Preferences */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-line)/60">
          Display, Performance &amp; Protections
        </h2>
        <div className="hig-frosted divide-y divide-(--c-line)/[0.1] overflow-hidden rounded-[20px]">
          <div className="space-y-3.5 px-5 py-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-(--c-primary)/18 text-(--c-accent) ring-1 ring-(--c-accent)/25">
                <Palette className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-(--c-text)">Theme</p>
                <p className="text-[12px] text-(--c-sub)/58">Pick the colors PlayPool uses. Saved on this device.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {THEMES.map((t) => {
                const active = prefs.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => updatePref({ theme: t.id }, `Theme: ${t.label}`, t.hint)}
                    aria-pressed={active}
                    className={`hig-press rounded-[16px] p-2 text-left transition ${
                      active
                        ? 'bg-(--c-accent)/[0.14] ring-2 ring-(--c-accent)/70'
                        : 'ring-1 ring-(--c-line)/20 hover:bg-(--c-accent)/[0.07]'
                    }`}
                  >
                    <span
                      className="relative block h-14 overflow-hidden rounded-[11px] ring-1 ring-black/15"
                      style={{ background: t.swatch[0] }}
                    >
                      <span className="absolute inset-x-2 top-2 h-2.5 rounded-full" style={{ background: t.swatch[1] }} />
                      <span className="absolute bottom-2 left-2 h-3 w-8 rounded-full" style={{ background: t.swatch[2] }} />
                      <span className="absolute bottom-2 right-2 h-3 w-3 rounded-full" style={{ background: t.swatch[1] }} />
                    </span>
                    <span className="mt-2 flex items-center justify-between px-0.5">
                      <span className="text-[13px] font-semibold text-(--c-text)">{t.label}</span>
                      {active && <Check className="h-3.5 w-3.5 text-(--c-accent)" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-(--c-primary)/18 text-(--c-accent) ring-1 ring-(--c-accent)/25">
                <Sparkles className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-(--c-text)">Rendering Quality</p>
                <p className="text-[12px] text-(--c-sub)/58">
                  High &amp; Balanced both include Apple HIG fluid spring transitions. Balanced uses matte cards for 60fps on mobile; Performance disables motion &amp; blur.
                </p>
              </div>
            </div>
            <div className="hig-segmented inline-flex rounded-[10px] p-0.5 text-[12px]">
              {(
                [
                  { id: 'high', label: 'High' },
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'performance', label: 'Performance' },
                ] as Array<{ id: RenderQuality; label: string }>
              ).map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() =>
                    updatePref(
                      { renderQuality: tier.id },
                      `Rendering Quality: ${tier.label}`,
                      tier.id === 'high'
                        ? 'Full Opal Blue acrylic blur and rich Apple HIG spring motion active.'
                        : tier.id === 'balanced'
                          ? 'Matte opal cards with fluid 60fps Apple HIG spring transitions and lightweight bar blur.'
                          : 'Zero backdrop-blur and instant transitions enabled for maximum speed.'
                    )
                  }
                  className={`rounded-[8px] px-3 py-1 font-medium transition ${
                    prefs.renderQuality === tier.id
                      ? 'hig-segmented-active font-semibold'
                      : 'text-(--c-sub)/60 hover:text-(--c-text)'
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-(--c-green)/15 text-(--c-green)">
                <Lock className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-(--c-white)">Embed Sandbox Mode</p>
                <p className="text-[12px] text-(--c-label)/50">
                  Strict blocks pop-ups and redirects. Auto-relaxes when PlayPool Chrome Shield is active.
                </p>
              </div>
            </div>
            <div className="hig-segmented inline-flex rounded-[10px] p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() =>
                  updatePref({ adShieldMode: 'strict' }, 'Strict Sandbox Enabled', 'Pop-ups and tab redirects blocked.')
                }
                className={`rounded-[8px] px-3.5 py-1 font-medium ${
                  prefs.adShieldMode === 'strict'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-(--c-label)/60'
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
                className={`rounded-[8px] px-3.5 py-1 font-medium ${
                  prefs.adShieldMode === 'balanced'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-(--c-label)/60'
                }`}
              >
                Balanced
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-(--c-orange)/15 text-(--c-orange)">
                <GlobeLock className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-(--c-white)">Credentialless Cookie Isolation</p>
                <p className="text-[12px] text-(--c-label)/50">
                  Optional Chrome iframe cookie isolation. Leave off if video servers fail to load.
                </p>
              </div>
            </div>
            <HigSwitch
              checked={prefs.credentiallessEmbeds}
              onChange={(checked) =>
                updatePref(
                  { credentiallessEmbeds: checked },
                  checked ? 'Cookie Isolation Enabled' : 'Cookie Isolation Disabled',
                  checked
                    ? 'Embeds run credentialless (turn off if a mirror refuses playback).'
                    : 'Standard embed compatibility restored.'
                )
              }
              ariaLabel="Credentialless Cookie Isolation"
            />
          </div>

          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-(--c-primary)/18 text-(--c-accent)">
                <Shield className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-(--c-white)">Top-Window Redirect Guard</p>
                <p className="text-[12px] text-(--c-label)/50">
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
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-(--c-purple)/15 text-(--c-purple)">
                <Sparkles className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-[14px] font-medium text-(--c-white)">Fluid Transitions &amp; Animations</p>
                <p className="text-[12px] text-(--c-label)/50">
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
              <p className="text-[14px] font-medium text-(--c-white)">Default Video Source</p>
              <p className="text-[12px] text-(--c-label)/50">Preferred server when opening a title</p>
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
              <option value="vidlink" className="bg-(--c-surface)">VidLink</option>
              <option value="vidfast" className="bg-(--c-surface)">VidFast</option>
              <option value="cinesrc" className="bg-(--c-surface)">CineSrc</option>
              <option value="twoembed" className="bg-(--c-surface)">2Embed</option>
              <option value="vidsrcme" className="bg-(--c-surface)">VidSrc.me</option>
              <option value="vidsrcto" className="bg-(--c-surface)">VidSrc.to</option>
              <option value="vidsrcsh" className="bg-(--c-surface)">VidSrc.sh</option>
              <option value="vidcore" className="bg-(--c-surface)">VidCore</option>
              <option value="megaplay" className="bg-(--c-surface)">MegaPlay (anime)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
            <div>
              <p className="text-[14px] font-medium text-(--c-white)">Default Anime Audio</p>
              <p className="text-[12px] text-(--c-label)/50">Preferred track for anime playback</p>
            </div>
            <div className="hig-segmented inline-flex rounded-[10px] p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => updatePref({ preferredAudio: 'sub' })}
                className={`rounded-[8px] px-3.5 py-1 font-medium ${
                  prefs.preferredAudio === 'sub'
                    ? 'hig-segmented-active font-semibold'
                    : 'text-(--c-label)/60'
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
                    : 'text-(--c-label)/60'
                }`}
              >
                DUB
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 1.5 Chrome & Browser Companion Ad Shield */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/45">
            Chrome &amp; Browser Ad Shield Companion
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              companion.active
                ? 'bg-(--c-green)/15 text-(--c-green)'
                : 'bg-(--c-white)/[0.08] text-(--c-label)/60'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                companion.active ? 'bg-(--c-green)' : 'bg-(--c-orange)'
              }`}
            />
            {companion.active
              ? companion.source === 'extension'
                ? `Extension Active (v${companion.version ?? '1.0.0'})`
                : `Userscript Active (v${companion.version ?? '1.0.0'})`
              : 'Not Installed'}
          </span>
        </div>

        <div className="hig-frosted space-y-4 rounded-[18px] p-5">
          <div className="flex items-start gap-3.5">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ${
                companion.active
                  ? 'bg-(--c-green)/15 text-(--c-green)'
                  : 'bg-(--c-primary)/18 text-(--c-accent)'
              }`}
            >
              {companion.active ? <ShieldCheck className="h-5 w-5" /> : <Puzzle className="h-5 w-5" />}
            </span>
            <div>
              <p className="text-[15px] font-semibold text-(--c-white)">
                {companion.active
                  ? 'Ironclad Ad Blocking & Subtitle PiP Active in This Browser'
                  : 'Block Nested Ad Redirects + Unlock Subtitle PiP in Chrome'}
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-(--c-label)/60">
                PlayPool Shield v2.0 auto-closes spawned popup/redirect tabs from any nested video
                iframe, blocks 100+ ad networks, extracts subtitles (.vtt/.srt/DOM), detects intros,
                and unlocks interactive Document Picture-in-Picture with Skip Intro, Scrubbing,
                -10s/+10s/+85s jumps, and Playback Speed.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-[14px] bg-(--c-white)/[0.045] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold text-(--c-white)">Chrome MV3 Extension v2.1</h3>
                <span className="rounded-full bg-(--c-green)/15 px-2 py-0.5 text-[10px] font-semibold text-(--c-green)">
                  Tab Killer + PiP + CC
                </span>
              </div>
              <ol className="mt-2 list-inside list-decimal space-y-1 text-[12px] text-(--c-label)/60">
                <li>Download and extract the zip archive below.</li>
                <li>
                  Visit <code className="text-(--c-white)">chrome://extensions</code> and toggle{' '}
                  <strong className="text-(--c-white)">Developer mode</strong> on.
                </li>
                <li>
                  Click <strong className="text-(--c-white)">Load unpacked</strong>, pick the extracted
                  folder, and reload PlayPool.
                </li>
              </ol>
              <a
                href="/playpool-shield-extension.zip"
                download="playpool-shield-extension.zip"
                className="hig-btn-opal mt-3.5 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                Download Extension (.zip)
              </a>
            </div>

            <div className="rounded-[14px] bg-(--c-white)/[0.045] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold text-(--c-white)">Tampermonkey Userscript</h3>
                <span className="rounded-full bg-(--c-blue2)/15 px-2 py-0.5 text-[10px] font-semibold text-(--c-blue2)">
                  Chrome · Edge · Safari · Firefox
                </span>
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-(--c-label)/60">
                Already using Tampermonkey or Violentmonkey? Install PlayPool&apos;s{' '}
                <code className="text-(--c-white)">document-start</code> shield script in one click for
                automatic popup, network, and click-trap overlay blocking on all embed mirrors.
              </p>
              <a
                href="/playpool-shield.user.js"
                target="_blank"
                rel="noreferrer"
                className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-(--c-white)/[0.12] px-4 py-1.5 text-[12px] font-semibold text-(--c-white) transition hover:bg-(--c-white)/[0.18]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Install Userscript (.user.js)
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 2. IndexedDB & Browser Local Storage Consumption / Status */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/45">
            Browser Storage (IndexedDB &amp; Local Storage)
          </h2>
          <Link
            to="/library"
            className="inline-flex items-center gap-0.5 text-[12px] font-medium text-(--c-accent) hover:underline"
          >
            Manage in Library
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="hig-frosted space-y-5 rounded-[18px] p-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-(--c-primary)/18 text-(--c-accent)">
              <HardDrive className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[15px] font-semibold text-(--c-white)">
                {storageStats?.indexedDbSupported ? 'IndexedDB Active' : 'Local Storage Only'}
              </p>
              <p className="text-[12px] text-(--c-label)/55">
                All viewer data is stored locally in this browser with no account required.
              </p>
            </div>
          </div>

          {storageStats && (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="text-(--c-label)/70">
                    Used:{' '}
                    <strong className="text-(--c-white)">{formatBytes(storageStats.usageBytes)}</strong>
                    {' · '}
                    LocalStorage:{' '}
                    <strong className="text-(--c-white)">
                      {formatBytes(storageStats.localStorageBytes)}
                    </strong>
                  </span>
                  <span className="text-(--c-label)/45">
                    {storageStats.quotaBytes > 0
                      ? `Quota: ${formatBytes(storageStats.quotaBytes)} (${storageStats.usagePercent}%)`
                      : 'Browser-managed quota'}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-(--c-accent)/[0.12]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-(--c-primary) to-(--c-accent) transition-all"
                    style={{ width: `${Math.max(2, Math.min(100, storageStats.usagePercent))}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-[12px] bg-(--c-white)/[0.045] p-3">
                  <p className="text-[11px] text-(--c-label)/50">Bookmarks</p>
                  <p className="mt-0.5 text-[18px] font-semibold text-(--c-white)">
                    {storageStats.counts.watchlist}
                  </p>
                </div>
                <div className="rounded-[12px] bg-(--c-white)/[0.045] p-3">
                  <p className="text-[11px] text-(--c-label)/50">Playlists</p>
                  <p className="mt-0.5 text-[18px] font-semibold text-(--c-white)">
                    {storageStats.counts.playlists}{' '}
                    <span className="text-[11px] font-normal text-(--c-label)/45">
                      ({storageStats.counts.playlistItems} items)
                    </span>
                  </p>
                </div>
                <div className="rounded-[12px] bg-(--c-white)/[0.045] p-3">
                  <p className="text-[11px] text-(--c-label)/50">Watch History</p>
                  <p className="mt-0.5 text-[18px] font-semibold text-(--c-white)">
                    {storageStats.counts.watchHistory}
                  </p>
                </div>
                <div className="rounded-[12px] bg-(--c-white)/[0.045] p-3">
                  <p className="text-[11px] text-(--c-label)/50">Saved HLS Links</p>
                  <p className="mt-0.5 text-[18px] font-semibold text-(--c-white)">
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
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/45">
            Streaming Source Status
          </h2>
          <button
            type="button"
            disabled={checkingSources}
            onClick={() => void loadSources(true)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-(--c-accent) hover:underline disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingSources ? 'animate-spin' : ''}`} />
            {checkingSources ? 'Checking…' : 'Check Now'}
          </button>
        </div>

        <div className="hig-frosted divide-y divide-(--c-white)/[0.08] overflow-hidden rounded-[18px]">
          {checkingSources && !providerStatus ? (
            <div className="px-5 py-6 text-center text-[13px] text-(--c-label)/55">
              Checking source reachability…
            </div>
          ) : (
            (providerStatus?.providers ?? []).map((src) => {
              const dotClass =
                src.status === 'online'
                  ? 'bg-(--c-green)'
                  : src.status === 'degraded'
                    ? 'bg-(--c-orange)'
                    : 'bg-(--c-red)';

              const labelClass =
                src.status === 'online'
                  ? 'text-(--c-green)'
                  : src.status === 'degraded'
                    ? 'text-(--c-orange)'
                    : 'text-(--c-red)';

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
                    <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-(--c-white)/[0.07] text-(--c-label)/80">
                      <Server className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[14px] font-medium text-(--c-white)">{src.name}</p>
                      <p className="text-[12px] text-(--c-label)/45">{src.domain}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-[12px]">
                    {src.latencyMs !== null && (
                      <span className="text-(--c-label)/45">{src.latencyMs} ms</span>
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

      {/* 4. Data Privacy Policy, Terms & Local Consent */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/45">
          Privacy Policy, Terms &amp; Local Storage Consent
        </h2>
        <div className="hig-frosted flex flex-wrap items-center justify-between gap-4 rounded-[18px] p-5">
          <div className="flex items-start gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-(--c-green)/15 text-(--c-green)">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[15px] font-semibold text-(--c-white)">
                Zero Personal Data · Local Browser Storage Only
              </p>
              <p className="mt-0.5 text-[12px] text-(--c-label)/60">
                {consentRecord
                  ? `Agreement v${consentRecord.version} accepted on ${new Date(
                      consentRecord.acceptedAt
                    ).toLocaleDateString()}. Only playlists, bookmarks, Up Next, watch history, and settings are stored locally.`
                  : 'Review PlayPool’s Data Privacy Policy, Terms & Conditions, and local storage usage.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openPolicyModal('privacy')}
              className="hig-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-(--c-white)"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => openPolicyModal('terms')}
              className="hig-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-(--c-white)"
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </section>

      {/* 5. Simplified Defense-in-Depth Architecture */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-label)/45">
          Defense-in-Depth Architecture
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="hig-frosted rounded-[18px] p-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-(--c-green)/15 text-(--c-green)">
              <Puzzle className="h-4.5 w-4.5" />
            </span>
            <h3 className="mt-3 text-[15px] font-semibold text-(--c-white)">1. Chrome MV3 &amp; Userscript</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-(--c-label)/60">
              Bundled Manifest V3 extension and Tampermonkey script block 75+ ad networks, popups,
              VAST pre-rolls, and invisible click-traps directly inside embed frames.
            </p>
          </div>

          <div className="hig-frosted rounded-[18px] p-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-(--c-blue2)/15 text-(--c-blue2)">
              <Lock className="h-4.5 w-4.5" />
            </span>
            <h3 className="mt-3 text-[15px] font-semibold text-(--c-white)">2. Sandbox &amp; Hijack Guard</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-(--c-label)/60">
              Without the companion, Strict Sandbox blocks popups natively while Balanced mode adds
              unload prompts, pop-under hijack detection, and strict CSP/Referrer policies.
            </p>
          </div>

          <div className="hig-frosted rounded-[18px] p-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-(--c-purple)/15 text-(--c-purple)">
              <Radio className="h-4.5 w-4.5" />
            </span>
            <h3 className="mt-3 text-[15px] font-semibold text-(--c-white)">3. Direct HLS.js Option</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-(--c-label)/60">
              Native HLS.js streams video directly with zero third-party frames, while embed
              watch-progress messages are origin-verified before saving locally.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
