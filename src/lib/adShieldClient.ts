export const ALLOWED_EMBED_ORIGINS = [
  'https://vidlink.pro',
  'https://vidfast.pro',
  'https://cinesrc.st',
  'https://www.2embed.cc',
  'https://vidsrc.me',
  'https://vidsrc.to',
  'https://vidsrc.sh',
] as const;

/**
 * Strict sandbox tokens for direct cross-origin embeds: intentionally OMITS allow-popups,
 * allow-popups-to-escape-sandbox, allow-top-navigation, allow-modals, allow-downloads.
 */
export const SANDBOX_STRICT_ATTR =
  'allow-scripts allow-same-origin allow-forms allow-presentation';

/**
 * Opaque-origin sandbox tokens for Sanitized Proxy Shield mode.
 * Deliberately OMITS allow-same-origin so proxied third-party code cannot access
 * PlayPool's IndexedDB, localStorage, cookies, or parent DOM.
 */
export const SANDBOX_PROXY_ATTR = 'allow-scripts allow-forms allow-presentation';

export interface ValidatedProgressPayload {
  currentTime: number;
  duration: number;
  eventType: string;
}

export interface ShieldTelemetryCounts {
  scripts: number;
  requests: number;
  popups: number;
  overlays: number;
}

export interface ProxyFallbackEvent {
  reason: string;
  url: string;
}

/**
 * Strictly validates cross-origin postMessage events from allowlisted embed players
 * (or the active proxied player iframe verified by exact event.source match).
 */
export function parseValidatedProgressEvent(
  event: MessageEvent,
  allowedOrigins: string[] = [...ALLOWED_EMBED_ORIGINS],
  expectedProxySource?: Window | null
): ValidatedProgressPayload | null {
  const isTrustedProxySource =
    Boolean(expectedProxySource) && event.source === expectedProxySource;

  if (!isTrustedProxySource && !allowedOrigins.includes(event.origin)) {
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

  // VidLink PLAYER_EVENT format: { type: 'PLAYER_EVENT', data: { event, currentTime, duration } }
  if (record.type === 'PLAYER_EVENT' && record.data && typeof record.data === 'object') {
    const inner = record.data as Record<string, unknown>;
    const currentTime = Number(inner.currentTime);
    const duration = Number(inner.duration);
    if (Number.isFinite(currentTime) && currentTime >= 0) {
      return {
        currentTime,
        duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
        eventType: typeof inner.event === 'string' ? inner.event : 'timeupdate',
      };
    }
  }

  // Fallback progress shape: { currentTime, duration }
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
 * Parses live ad-blocking counts posted by PlayPool's injected proxy runtime.
 * Verified via strict event.source === iframe.contentWindow check (safe for opaque-origin iframes).
 */
export function parseProxyShieldTelemetry(
  event: MessageEvent,
  expectedSource: Window | null
): ShieldTelemetryCounts | null {
  if (!expectedSource || event.source !== expectedSource) return null;
  if (!event.data || typeof event.data !== 'object') return null;
  const record = event.data as Record<string, unknown>;
  if (record.type !== 'PLAYPOOL_SHIELD_TELEMETRY' || !record.counts || typeof record.counts !== 'object') {
    return null;
  }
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

export function parseProxyFallbackEvent(
  event: MessageEvent,
  expectedSource: Window | null
): ProxyFallbackEvent | null {
  if (!expectedSource || event.source !== expectedSource) return null;
  if (!event.data || typeof event.data !== 'object') return null;
  const record = event.data as Record<string, unknown>;
  if (record.type !== 'PLAYPOOL_PROXY_FALLBACK') return null;
  return {
    reason: typeof record.reason === 'string' ? record.reason : 'upstream_blocked',
    url: typeof record.url === 'string' ? record.url : '',
  };
}

export function isProxyReadyEvent(event: MessageEvent, expectedSource: Window | null): boolean {
  if (!expectedSource || event.source !== expectedSource) return false;
  if (!event.data || typeof event.data !== 'object') return false;
  return (event.data as Record<string, unknown>).type === 'PLAYPOOL_PROXY_READY';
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
    // Classic popunder/popup-tab signature: user clicks inside iframe (blur) and <1.2s later tab hides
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
