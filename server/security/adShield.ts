import type { Request, Response, NextFunction } from 'express';
import type { AudioTrack, MediaType } from '../../shared/types.js';

export const CORE_EMBED_ORIGINS = [
  'https://vidlink.pro',
  'https://vidfast.pro',
  'https://cinesrc.st',
  'https://www.2embed.cc',
  'https://vidsrc.me',
  'https://vidsrc.to',
  'https://vidsrc.sh',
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

/**
 * Opaque-origin sandbox tokens for Sanitized Proxy Shield mode.
 * Deliberately OMITS allow-same-origin (so proxied third-party scripts CANNOT access
 * PlayPool's IndexedDB, localStorage, cookies, or parent DOM), plus omits popups,
 * top-navigation, modals, and downloads.
 */
export const SANDBOX_PROXY_TOKENS = 'allow-scripts allow-forms allow-presentation';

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

export function isSafeHlsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('169.254.') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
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
  const frames = ["'self'", ...getAllowedEmbedOrigins()].join(' ');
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

const ipHits = new Map<string, { count: number; resetAt: number }>();

export function apiRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();
  const key = req.ip || 'unknown';
  const entry = ipHits.get(key);

  if (!entry || entry.resetAt <= now) {
    ipHits.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }

  entry.count += 1;
  if (entry.count > 180) {
    res.status(429).json({ error: 'Too many requests. Please slow down.' });
    return;
  }
  next();
}
