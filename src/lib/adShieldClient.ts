export const ALLOWED_EMBED_ORIGINS = [
  'https://vidlink.pro',
  'https://vidfast.vc',
  'https://vidfast.pro',
  'https://cinesrc.st',
  'https://www.2embed.cc',
  'https://vidsrc.me',
  'https://vidsrc.to',
  'https://vidsrc.sh',
  'https://vidcore.io',
  'https://megaplay.buzz',
] as const;

/**
 * Strict sandbox tokens for direct cross-origin embeds: intentionally OMITS allow-popups,
 * allow-popups-to-escape-sandbox, allow-top-navigation, allow-modals, allow-downloads.
 */
export const SANDBOX_STRICT_ATTR =
  'allow-scripts allow-same-origin allow-forms allow-presentation';

export interface ValidatedProgressPayload {
  currentTime: number;
  duration: number;
  eventType: string;
}

export function isFromPlaybackFrame(source: MessageEventSource | null, frame: Window | null): boolean {
  if (!source || !frame) return false;
  let cursor = source as Window;
  try {
    while (cursor) {
      if (cursor === frame) return true;
      if (cursor.parent === cursor) return false;
      cursor = cursor.parent;
    }
  } catch {
    return false;
  }
  return false;
}

export interface ShieldTelemetryCounts {
  scripts: number;
  requests: number;
  popups: number;
  overlays: number;
}

export interface CompanionShieldState {
  active: boolean;
  source: 'extension' | 'userscript' | null;
  version: string | null;
  adBlockerEnabled: boolean;
  pipCapable: boolean;
  capabilities?: string[];
}

function versionAtLeast(version: string | null, min: string): boolean {
  if (!version) return false;
  const a = version.split('.').map((n) => parseInt(n, 10) || 0);
  const b = min.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return true;
}

/** True when the installed extension/userscript can boost audio inside embeds. */
export function companionSupportsVolumeBoost(state: CompanionShieldState): boolean {
  if (!state.active) return false;
  if (state.capabilities?.includes('volume-boost')) return true;
  return versionAtLeast(state.version, state.source === 'extension' ? '2.4.0' : '2.3.0');
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface CapturedSubtitleTrack {
  id: string;
  label: string;
  capturedAt?: number;
  cues: SubtitleCue[];
}

export interface CapturedHlsStream {
  url: string;
  isMaster: boolean;
  providerOrigin: string;
  referer: string;
  label: string;
  capturedAt: number;
}

export function parseCapturedHlsStream(event: MessageEvent): CapturedHlsStream | null {
  if (!event.data || typeof event.data !== 'object') return null;
  const r = event.data as Record<string, unknown>;
  if (r.type !== 'PLAYPOOL_HLS_STREAM_CAPTURED' || !r.stream || typeof r.stream !== 'object') {
    return null;
  }
  const s = r.stream as Record<string, unknown>;
  if (typeof s.url !== 'string' || !/^https?:\/\//i.test(s.url.trim())) return null;
  const url = s.url.trim();
  if (url.includes('test-streams.mux.dev/x36xhzz')) return null;
  return {
    url,
    isMaster: Boolean(s.isMaster),
    providerOrigin: typeof s.providerOrigin === 'string' ? s.providerOrigin.slice(0, 180) : '',
    referer: typeof s.referer === 'string' ? s.referer.slice(0, 400) : '',
    label: typeof s.label === 'string' && s.label.trim() ? s.label.trim().slice(0, 60) : 'Direct HLS',
    capturedAt: typeof s.capturedAt === 'number' && Number.isFinite(s.capturedAt) ? s.capturedAt : Date.now(),
  };
}

export interface ExtractedSubtitleTrack {
  id: string;
  label: string;
  cueCount: number;
}

export interface EmbedMediaState {
  currentTime: number;
  duration: number;
  paused: boolean;
  muted: boolean;
  playbackRate: number;
  subtitleText: string;
  tracks: ExtractedSubtitleTrack[];
  activeTrackId: string;
  domSkipIntro: { active: boolean; label: string } | null;
}

export function parseCapturedSubtitleTrack(event: MessageEvent): CapturedSubtitleTrack | null {
  if (!event.data || typeof event.data !== 'object') return null;
  const r = event.data as Record<string, unknown>;
  if (r.type !== 'PLAYPOOL_SUBTITLE_TRACK_CAPTURED' || !r.track || typeof r.track !== 'object') {
    return null;
  }
  const t = r.track as Record<string, unknown>;
  if (typeof t.id !== 'string' || typeof t.label !== 'string' || !Array.isArray(t.cues)) {
    return null;
  }
  const cues: SubtitleCue[] = [];
  for (const item of t.cues.slice(0, 5000)) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    if (
      typeof c.start === 'number' &&
      typeof c.end === 'number' &&
      typeof c.text === 'string' &&
      Number.isFinite(c.start) &&
      Number.isFinite(c.end)
    ) {
      cues.push({ start: c.start, end: c.end, text: c.text.slice(0, 320) });
    }
  }
  if (cues.length === 0) return null;
  const capturedAt = typeof t.capturedAt === 'number' && Number.isFinite(t.capturedAt) ? t.capturedAt : Date.now();
  return { id: t.id, label: t.label.slice(0, 40), capturedAt, cues };
}

export function parseCrossFrameSubtitleText(event: MessageEvent): string | null {
  if (!event.data || typeof event.data !== 'object') return null;
  const r = event.data as Record<string, unknown>;
  if (r.type !== 'PLAYPOOL_LIVE_SUBTITLE_TEXT' || typeof r.text !== 'string') return null;
  return r.text.slice(0, 320);
}

export function parseEmbedMediaState(event: MessageEvent): EmbedMediaState | null {
  if (!event.data || typeof event.data !== 'object') return null;
  const r = event.data as Record<string, unknown>;
  if (r.type !== 'PLAYPOOL_MEDIA_STATE') return null;

  const rawTracks = Array.isArray(r.tracks) ? r.tracks : [];
  const tracks: ExtractedSubtitleTrack[] = rawTracks
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t, idx) => ({
      id: typeof t.id === 'string' ? t.id : `sub-${idx + 1}`,
      label: typeof t.label === 'string' ? t.label : `Subtitle #${idx + 1}`,
      cueCount: typeof t.cueCount === 'number' ? t.cueCount : 0,
    }));

  const domSkip =
    r.domSkipIntro && typeof r.domSkipIntro === 'object'
      ? {
          active: Boolean((r.domSkipIntro as Record<string, unknown>).active),
          label:
            typeof (r.domSkipIntro as Record<string, unknown>).label === 'string'
              ? String((r.domSkipIntro as Record<string, unknown>).label)
              : 'Skip Intro',
        }
      : null;

  return {
    currentTime: typeof r.currentTime === 'number' && Number.isFinite(r.currentTime) ? r.currentTime : 0,
    duration: typeof r.duration === 'number' && Number.isFinite(r.duration) ? r.duration : 0,
    paused: Boolean(r.paused),
    muted: Boolean(r.muted),
    playbackRate:
      typeof r.playbackRate === 'number' && Number.isFinite(r.playbackRate) ? r.playbackRate : 1,
    subtitleText: typeof r.subtitleText === 'string' ? r.subtitleText.slice(0, 320) : '',
    tracks,
    activeTrackId: typeof r.activeTrackId === 'string' ? r.activeTrackId : 'auto',
    domSkipIntro: domSkip,
  };
}

/**
 * Strictly validates cross-origin postMessage events from allowlisted embed players
 * (e.g. VidLink PLAYER_EVENT / MEDIA_DATA) so untrusted origins cannot inject data into IndexedDB.
 */
export function parseValidatedProgressEvent(
  event: MessageEvent,
  allowedOrigins: string[] = [...ALLOWED_EMBED_ORIGINS]
): ValidatedProgressPayload | null {
  if (!allowedOrigins.includes(event.origin)) {
    return null;
  }

  let data = event.data;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }

  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;

  if (record.type === 'PLAYER_EVENT' && record.data && typeof record.data === 'object') {
    const inner = record.data as Record<string, unknown>;
    const currentTime = Number(inner.currentTime);
    const duration = Number(inner.duration);
    const eventType = typeof inner.event === 'string' ? inner.event : 'timeupdate';
    if (eventType.toLowerCase() === 'ended') {
      const endDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
      return {
        currentTime: Number.isFinite(currentTime) && currentTime > 0 ? currentTime : endDuration,
        duration: endDuration,
        eventType: 'ended',
      };
    }
    if (Number.isFinite(currentTime) && currentTime >= 0) {
      return {
        currentTime,
        duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
        eventType,
      };
    }
  }

  if (typeof record.currentTime === 'number' && Number.isFinite(record.currentTime)) {
    return {
      currentTime: Math.max(0, record.currentTime),
      duration:
        typeof record.duration === 'number' && Number.isFinite(record.duration)
          ? record.duration
          : 0,
      eventType: 'progress',
    };
  }

  return null;
}

/**
 * Parses live blocked ad/popup telemetry posted by the PlayPool Shield Chrome Extension
 * or Tampermonkey userscript running inside embed frames.
 */
export function parseCompanionTelemetry(event: MessageEvent): ShieldTelemetryCounts | null {
  if (!event.data || typeof event.data !== 'object') return null;
  const record = event.data as Record<string, unknown>;
  if (
    record.type !== 'PLAYPOOL_COMPANION_TELEMETRY' ||
    !record.counts ||
    typeof record.counts !== 'object'
  ) {
    return null;
  }
  if (record.source !== 'extension' && record.source !== 'userscript') return null;

  const c = record.counts as Record<string, unknown>;
  const safeNum = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 10000 ? Math.floor(v) : 0;

  return {
    scripts: safeNum(c.scripts),
    requests: safeNum(c.requests),
    popups: safeNum(c.popups),
    overlays: safeNum(c.overlays),
  };
}

/**
 * Detects whether the PlayPool Chrome MV3 Extension or Tampermonkey Userscript is installed
 * and subscribes to live handshake updates.
 */
export function subscribeCompanionShield(cb: (state: CompanionShieldState) => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    cb({ active: false, source: null, version: null, adBlockerEnabled: false, pipCapable: false });
    return () => {};
  }

  const readFromDataset = (): CompanionShieldState => {
    const src = document.documentElement.dataset.playpoolShield;
    if (src === 'extension' || src === 'userscript') {
      const adOn = document.documentElement.dataset.playpoolAdBlocker !== 'false';
      const pipOn = document.documentElement.dataset.playpoolPipCapable === 'true';
      return {
        active: true,
        source: src,
        version: document.documentElement.dataset.playpoolShieldVersion || '2.1.0',
        adBlockerEnabled: adOn,
        pipCapable: pipOn,
      };
    }
    return { active: false, source: null, version: null, adBlockerEnabled: false, pipCapable: false };
  };

  cb(readFromDataset());

  const handleMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin || !event.data || typeof event.data !== 'object') {
      return;
    }
    const record = event.data as Record<string, unknown>;
    if (
      record.type === 'PLAYPOOL_COMPANION_HELLO' &&
      (record.source === 'extension' || record.source === 'userscript')
    ) {
      const caps = Array.isArray(record.capabilities) ? record.capabilities : [];
      const adOn =
        typeof record.adBlockerEnabled === 'boolean'
          ? record.adBlockerEnabled
          : document.documentElement.dataset.playpoolAdBlocker !== 'false';
      const pipOn =
        typeof record.pipEnabled === 'boolean'
          ? record.pipEnabled
          : caps.includes('pip-bridge') ||
            document.documentElement.dataset.playpoolPipCapable === 'true';

      cb({
        active: true,
        source: record.source,
        version: typeof record.version === 'string' ? record.version : '2.1.0',
        adBlockerEnabled: adOn,
        pipCapable: pipOn,
        capabilities: caps.filter((c): c is string => typeof c === 'string'),
      });
    }
  };

  window.addEventListener('message', handleMessage);

  // Ping any already-loaded companion content script
  try {
    window.postMessage({ type: 'PLAYPOOL_COMPANION_PING' }, window.location.origin);
  } catch {
    // ignore
  }

  const retryTimer = window.setTimeout(() => {
    const current = readFromDataset();
    if (current.active) cb(current);
  }, 600);

  return () => {
    window.removeEventListener('message', handleMessage);
    window.clearTimeout(retryTimer);
  };
}

export function validateClientHlsUrl(rawUrl: string): { valid: boolean; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: false, reason: 'Please enter a stream URL.' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, reason: 'Only http:// and https:// stream URLs are permitted.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Invalid URL format.' };
  }
}

let blockedHostPopups = 0;
const popupListeners = new Set<(count: number) => void>();

export function getBlockedHostPopupCount(): number {
  return blockedHostPopups;
}

export function subscribeBlockedPopups(cb: (count: number) => void): () => void {
  popupListeners.add(cb);
  cb(blockedHostPopups);
  return () => {
    popupListeners.delete(cb);
  };
}

let hostGuardInstalled = false;

/**
 * Installs a host-window guard that prevents accidental programmatic popups
 * initiated from our own host context and notifies the UI shield badge.
 */
export function installHostPopupGuard(): void {
  if (hostGuardInstalled || typeof window === 'undefined') return;
  hostGuardInstalled = true;

  const nativeOpen = window.open.bind(window);
  window.open = function guardedOpen(
    url?: string | URL,
    target?: string,
    features?: string
  ): Window | null {
    if (typeof url === 'string' && url.startsWith(window.location.origin)) {
      return nativeOpen(url, target, features);
    }
    blockedHostPopups += 1;
    popupListeners.forEach((fn) => fn(blockedHostPopups));
    return null;
  };
}

/**
 * Detects suspected popunder / tab-hijack events when clicking inside an unsandboxed
 * player causes the browser tab to abruptly lose visibility right after iframe focus.
 */
export function attachPopunderDetector(options: {
  isPointerOverPlayer: () => boolean;
  onHijackDetected: () => void;
}): () => void {
  let lastIframeFocusAt = 0;
  let lastReportedAt = 0;

  const handleWindowBlur = () => {
    if (options.isPointerOverPlayer()) {
      lastIframeFocusAt = Date.now();
    }
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState !== 'hidden') return;
    const now = Date.now();
    if (now - lastIframeFocusAt <= 1200 && now - lastReportedAt > 4000) {
      lastReportedAt = now;
      options.onHijackDetected();
    }
  };

  window.addEventListener('blur', handleWindowBlur);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  return () => {
    window.removeEventListener('blur', handleWindowBlur);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
