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
 * Strict sandbox tokens: intentionally OMITS allow-popups,
 * allow-popups-to-escape-sandbox, allow-top-navigation, allow-modals, allow-downloads.
 */
export const SANDBOX_STRICT_ATTR =
  'allow-scripts allow-same-origin allow-forms allow-presentation';

export interface ValidatedProgressPayload {
  currentTime: number;
  duration: number;
  eventType: string;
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
      duration: typeof record.duration === 'number' && Number.isFinite(record.duration) ? record.duration : 0,
      eventType: 'progress',
    };
  }

  return null;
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
    // Allow explicit same-origin downloads/actions if ever needed, block unexpected third-party popups
    if (typeof url === 'string' && url.startsWith(window.location.origin)) {
      return nativeOpen(url, target, features);
    }
    blockedHostPopups += 1;
    popupListeners.forEach((fn) => fn(blockedHostPopups));
    return null;
  };
}
