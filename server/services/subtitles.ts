import type { SubtitleOption } from '../../shared/types.js';
import { createSwrCache } from './responseCache.js';

const SEARCH_TTL_MS = 60 * 60_000;
const SEARCH_STALE_MS = 24 * 60 * 60_000;
const searchCache = createSwrCache<SubtitleOption[]>();

/**
 * External subtitle lookup (Wyzie). The service now requires a free API key
 * (https://sub.wyzie.io/redeem), so the feature stays off until WYZIE_API_KEY is set.
 */
export function isSubtitleSearchConfigured(): boolean {
  return Boolean(process.env.WYZIE_API_KEY?.trim());
}

interface WyzieItem {
  id?: string | number;
  url?: string;
  format?: string;
  display?: string;
  language?: string;
  isHearingImpaired?: boolean;
  release?: string;
}

async function fetchWyzie(tmdbId: number, season: number | null, episode: number | null, lang: string) {
  const params = new URLSearchParams({ id: String(tmdbId), language: lang, key: process.env.WYZIE_API_KEY!.trim() });
  if (season && episode) {
    params.set('season', String(season));
    params.set('episode', String(episode));
  }
  const res = await fetch(`https://sub.wyzie.io/search?${params.toString()}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'PlayPool/1.0' },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`Subtitle search failed (${res.status})`);
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) return [];

  const items: SubtitleOption[] = [];
  for (const raw of data as WyzieItem[]) {
    if (!raw?.url || typeof raw.url !== 'string' || !/^https:\/\//i.test(raw.url)) continue;
    items.push({
      id: String(raw.id ?? raw.url).slice(0, 80),
      url: raw.url,
      format: String(raw.format ?? '').toLowerCase().slice(0, 8),
      language: String(raw.language ?? lang).slice(0, 12),
      label: [raw.display || raw.language || 'Subtitles', raw.isHearingImpaired ? 'CC' : '', raw.format ? String(raw.format).toUpperCase() : '']
        .filter(Boolean)
        .join(' · ')
        .slice(0, 48),
      hearingImpaired: Boolean(raw.isHearingImpaired),
    });
  }
  // Regional variants such as "English (Australia)" are copies of the same file, so keep one of each
  // kind. Plain subtitles come first, closed-caption versions after, and never more than a handful.
  const seen = new Set<string>();
  const unique = items.filter((item) => {
    const base = `${item.label.replace(/\s*\([^)]*\)/g, '')}|${item.format}|${item.hearingImpaired}`;
    if (seen.has(base) && /\(/.test(item.label)) return false;
    seen.add(base);
    return true;
  });
  return unique.sort((a, b) => Number(a.hearingImpaired) - Number(b.hearingImpaired)).slice(0, 6);
}

export function searchSubtitles(
  tmdbId: number,
  season: number | null,
  episode: number | null,
  lang: string
): Promise<SubtitleOption[]> {
  const key = `${tmdbId}:${season ?? 0}:${episode ?? 0}:${lang}`;
  return searchCache.get(key, () => fetchWyzie(tmdbId, season, episode, lang), {
    ttlMs: SEARCH_TTL_MS,
    staleMs: SEARCH_STALE_MS,
  });
}
