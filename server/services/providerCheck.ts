import { createSwrCache } from './responseCache.js';

export type StreamCheck = 'ok' | 'missing' | 'unknown';

const CHECK_TTL_MS = 10 * 60_000;
const CHECK_STALE_MS = 60 * 60_000;
const CHECK_TIMEOUT_MS = 4500;
const cache = createSwrCache<StreamCheck>();

/**
 * MegaPlay answers with a normal page when it has the title and with an "Error - MegaPlay" page
 * (HTTP 200) when it does not, so the page title tells us whether a stream exists before the viewer
 * ever opens an empty player. It also refuses requests that carry no Referer, so one is sent.
 */
async function probeMegaplay(url: string): Promise<StreamCheck> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; PlayPool/1.0)', referer: 'https://playpool.app/' },
      redirect: 'follow',
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (!res.ok) return 'unknown';
    const head = (await res.text()).slice(0, 2000);
    const title = /<title>([^<]*)<\/title>/i.exec(head)?.[1] ?? '';
    if (/^\s*error\b/i.test(title)) return 'missing';
    return /megaplay/i.test(title) ? 'ok' : 'unknown';
  } catch {
    return 'unknown';
  }
}

export function checkMegaplayStream(url: string): Promise<StreamCheck> {
  if (!url.startsWith('https://megaplay.buzz/')) return Promise.resolve('unknown');
  return cache.get(url, () => probeMegaplay(url), {
    ttlMs: CHECK_TTL_MS,
    staleMs: CHECK_STALE_MS,
    // A failed probe should be retried soon rather than remembered for ten minutes.
    ttlFor: (v) => (v === 'unknown' ? 20_000 : CHECK_TTL_MS),
  });
}
