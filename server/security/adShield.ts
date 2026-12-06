import { isIP } from 'node:net';
import type { Request, Response, NextFunction } from 'express';
import type { AudioTrack, MediaType } from '../../shared/types.js';

export const CORE_EMBED_ORIGINS = [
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
 * Browser-enforced iframe sandbox policy for Strict Ad Shield mode.
 * Deliberately OMITS:
 *  - allow-popups
 *  - allow-popups-to-escape-sandbox
 *  - allow-top-navigation
 *  - allow-top-navigation-by-user-activation
 *  - allow-modals
 *  - allow-downloads
 */
export const SANDBOX_STRICT_TOKENS =
  'allow-scripts allow-same-origin allow-forms allow-presentation';

export function getAllowedEmbedOrigins(): string[] {
  const extra = (process.env.EXTRA_FRAME_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^https:\/\/[a-z0-9.-]+$/i.test(s));
  return Array.from(new Set([...CORE_EMBED_ORIGINS, ...extra]));
}

export function isAllowedEmbedUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return getAllowedEmbedOrigins().includes(parsed.origin);
  } catch {
    return false;
  }
}

function isPrivateIpv4(ip: string): boolean {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function expandIpv6(ip: string): number[] | null {
  let addr = ip.split('%')[0].toLowerCase();
  const lastColon = addr.lastIndexOf(':');
  const tail = addr.slice(lastColon + 1);
  if (tail.includes('.')) {
    if (isIP(tail) !== 4) return null;
    const [a, b, c, d] = tail.split('.').map(Number);
    addr = `${addr.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 0) return null;
  const groups = [...head, ...(halves.length === 2 ? Array(missing).fill('0') : []), ...rest];
  const nums = groups.map((g) => parseInt(g, 16));
  return nums.length === 8 && nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff)
    ? nums
    : null;
}

/** True when the IP is loopback, private, link-local, multicast, reserved, or unparseable. */
export function isPrivateIp(ip: string): boolean {
  const host = ip.replace(/^\[|\]$/g, '');
  const kind = isIP(host);
  if (kind === 4) return isPrivateIpv4(host);
  if (kind !== 6) return true;

  const g = expandIpv6(host);
  if (!g) return true;
  const embeddedV4 = (hi: number, lo: number) =>
    `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

  if (g.slice(0, 7).every((n) => n === 0) && (g[7] === 0 || g[7] === 1)) return true;
  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d)
  if (g.slice(0, 5).every((n) => n === 0) && (g[5] === 0xffff || g[5] === 0)) {
    return isPrivateIpv4(embeddedV4(g[6], g[7]));
  }
  // NAT64 64:ff9b::/96
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0)) {
    return isPrivateIpv4(embeddedV4(g[6], g[7]));
  }
  // 6to4 2002::/16
  if (g[0] === 0x2002) return isPrivateIpv4(embeddedV4(g[1], g[2]));
  if ((g[0] & 0xfe00) === 0xfc00) return true; // unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  return false;
}

/**
 * Synchronous, hostname-level SSRF pre-check. DNS-level protection happens
 * in safeFetch.ts, which validates every resolved address at connect time.
 */
export function isSafeHlsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return false;
    if (isIP(host)) return !isPrivateIp(host);

    return !(
      !host.includes('.') ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.internal') ||
      host.endsWith('.local') ||
      host.endsWith('.localdomain') ||
      host.endsWith('.lan')
    );
  } catch {
    return false;
  }
}

export function sanitizePositiveInt(value: unknown, fallback = 1, max = 99999999): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > max) return fallback;
  return num;
}

export function sanitizeMediaType(value: unknown): MediaType | null {
  if (value === 'movie' || value === 'tv' || value === 'anime') return value;
  return null;
}

export function sanitizeAudioTrack(value: unknown): AudioTrack {
  return value === 'dub' ? 'dub' : 'sub';
}

export function buildCspHeader(): string {
  const frames = ["'self'", ...getAllowedEmbedOrigins(), 'https://www.youtube-nocookie.com'].join(' ');
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://image.tmdb.org https://s4.anilist.co https://cdn.myanimelist.net https://*.anilist.co https://images.unsplash.com",
    "media-src 'self' blob: https:",
    "connect-src 'self' https: blob:",
    `frame-src ${frames}`,
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export function buildPermissionsPolicyHeader(): string {
  return [
    'accelerometer=()',
    'camera=()',
    'display-capture=()',
    'geolocation=()',
    'gyroscope=()',
    'magnetometer=()',
    'microphone=()',
    'payment=()',
    'usb=()',
    'interest-cohort=()',
  ].join(', ');
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', buildPermissionsPolicyHeader());
  res.setHeader('Content-Security-Policy', buildCspHeader());
  next();
}

/**
 * Fixed-window, per-IP, in-memory limiter. State is per process: on serverless
 * hosts it is best-effort only, so pair it with a platform firewall or a shared
 * store for hard guarantees.
 */
export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  skip?: (req: Request) => boolean;
}) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  const MAX_TRACKED = 10_000;

  const sweep = () => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  };
  setInterval(sweep, options.windowMs).unref?.();

  return function rateLimit(req: Request, res: Response, next: NextFunction): void {
    if (options.skip?.(req)) {
      next();
      return;
    }
    const now = Date.now();
    const key = req.ip || 'unknown';
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      if (hits.size >= MAX_TRACKED) sweep();
      if (hits.size >= MAX_TRACKED) hits.clear();
      entry = { count: 0, resetAt: now + options.windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > options.max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    next();
  };
}

const isHlsProxyRequest = (req: Request) => req.path.startsWith('/hls/proxy');

// The HLS proxy fetches many small segments per playback, so it gets its own bucket.
export const apiRateLimitMiddleware = createRateLimiter({
  windowMs: 60_000,
  max: 180,
  skip: isHlsProxyRequest,
});
export const hlsProxyRateLimitMiddleware = createRateLimiter({ windowMs: 60_000, max: 1200 });
