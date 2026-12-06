import type {
  AudioTrack,
  EmbedProviderId,
  MediaType,
  ProviderReachabilityItem,
  ProviderResolveResponse,
  ProviderStatusResponse,
  ResolvedProvider,
} from '../../shared/types.js';
import {
  getAllowedEmbedOrigins,
  isAllowedEmbedUrl,
  isSafeHlsUrl,
  SANDBOX_STRICT_TOKENS,
} from '../security/adShield.js';
import { ANIME_ID_MAP } from '../data/mockCatalog.js';

export interface ResolveInput {
  mediaType: MediaType;
  externalId: string;
  season: number;
  episode: number;
  audio: AudioTrack;
  tmdbId?: number | null;
  malId?: number | null;
  anilistId?: number | null;
  format?: string | null;
  customHlsUrl?: string | null;
}

function validateUrl(url: string | null): string | null {
  if (!url) return null;
  return isAllowedEmbedUrl(url) ? url : null;
}

export function resolveEmbedProviders(input: ResolveInput): ProviderResolveResponse {
  const { mediaType, externalId, season, episode, audio, format } = input;

  // Hydrate known AniList -> MAL/TMDB mappings when present
  const staticAnimeMap =
    mediaType === 'anime' ? ANIME_ID_MAP[Number(input.anilistId ?? externalId)] : undefined;

  const tmdbId =
    input.tmdbId ??
    staticAnimeMap?.tmdbId ??
    (mediaType !== 'anime' ? Number(externalId) || null : null);

  const malId = input.malId ?? staticAnimeMap?.malId ?? null;
  const isAnimeMovie =
    mediaType === 'anime' && (format === 'MOVIE' || staticAnimeMap?.tmdbType === 'movie');

  // 1) VidLink (vidlink.pro) — native AniList/MAL anime SUB/DUB + TMDB movie/tv + progress postMessage
  //    For anime movies (format=MOVIE), prefer VidLink's TMDB /movie/{tmdbId} pool for SUB because
  //    the episodic /anime/{malId}/1/sub scraper often misses theatrical films. Keep MAL /anime/ for DUB.
  let vidlinkUrl: string | null = null;
  let vidlinkReason: string | undefined;
  const themeParams = 'primaryColor=38bdf8&secondaryColor=0b1726&iconColor=f0f9ff&autoplay=false';

  if (mediaType === 'movie' && tmdbId) {
    vidlinkUrl = `https://vidlink.pro/movie/${tmdbId}?${themeParams}`;
  } else if (mediaType === 'tv' && tmdbId) {
    vidlinkUrl = `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}?${themeParams}`;
  } else if (mediaType === 'anime') {
    if (isAnimeMovie && tmdbId && audio === 'sub') {
      vidlinkUrl = `https://vidlink.pro/movie/${tmdbId}?${themeParams}`;
    } else if (malId) {
      vidlinkUrl = `https://vidlink.pro/anime/${malId}/${episode}/${audio}?fallback=true&${themeParams}`;
    } else if (tmdbId) {
      vidlinkUrl = isAnimeMovie
        ? `https://vidlink.pro/movie/${tmdbId}?${themeParams}`
        : `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}?${themeParams}`;
    } else {
      vidlinkReason = 'Missing MAL/TMDB mapping for this anime title.';
    }
  }

  // 2) VidSrc.to (vidsrc.to)
  let vidsrctoUrl: string | null = null;
  let vidsrctoReason: string | undefined;
  if (mediaType === 'movie' && tmdbId) {
    vidsrctoUrl = `https://vidsrc.to/embed/movie/${tmdbId}`;
  } else if (mediaType === 'tv' && tmdbId) {
    vidsrctoUrl = `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`;
  } else if (mediaType === 'anime') {
    if (tmdbId) {
      vidsrctoUrl = isAnimeMovie
        ? `https://vidsrc.to/embed/movie/${tmdbId}`
        : `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`;
    } else {
      vidsrctoReason =
        'VidSrc.to requires a TMDB ID mapping. Add TMDB_API_KEY in .env to auto-resolve TMDB IDs for AniList titles.';
    }
  }

  // 3) VidSrc.sh (vidsrc.sh)
  let vidsrcshUrl: string | null = null;
  let vidsrcshReason: string | undefined;
  if (mediaType === 'movie' && tmdbId) {
    vidsrcshUrl = `https://vidsrc.sh/embed/movie/${tmdbId}`;
  } else if (mediaType === 'tv' && tmdbId) {
    vidsrcshUrl = `https://vidsrc.sh/embed/tv/${tmdbId}/${season}/${episode}`;
  } else if (mediaType === 'anime') {
    if (tmdbId) {
      vidsrcshUrl = isAnimeMovie
        ? `https://vidsrc.sh/embed/movie/${tmdbId}`
        : `https://vidsrc.sh/embed/tv/${tmdbId}/${season}/${episode}`;
    } else {
      vidsrcshReason =
        'VidSrc.sh requires a TMDB ID mapping. Use VidLink for direct AniList/MAL SUB/DUB streaming.';
    }
  }

  // 4) CineSrc (cinesrc.st) — uses TMDB IDs with ?s=&e= query params for TV
  let cinesrcUrl: string | null = null;
  let cinesrcReason: string | undefined;
  if (mediaType === 'movie' && tmdbId) {
    cinesrcUrl = `https://cinesrc.st/embed/movie/${tmdbId}`;
  } else if (mediaType === 'tv' && tmdbId) {
    cinesrcUrl = `https://cinesrc.st/embed/tv/${tmdbId}?s=${season}&e=${episode}`;
  } else if (mediaType === 'anime') {
    if (tmdbId) {
      cinesrcUrl = isAnimeMovie
        ? `https://cinesrc.st/embed/movie/${tmdbId}`
        : `https://cinesrc.st/embed/tv/${tmdbId}?s=${season}&e=${episode}`;
    } else {
      cinesrcReason =
        'CineSrc requires a TMDB ID mapping. Use VidLink for direct AniList/MAL SUB/DUB streaming.';
    }
  }

  // 5) VidFast (vidfast.vc — canonical domain; vidfast.pro 301-redirects here)
  let vidfastUrl: string | null = null;
  let vidfastReason: string | undefined;
  if (mediaType === 'movie' && tmdbId) {
    vidfastUrl = `https://vidfast.vc/movie/${tmdbId}?autoPlay=false&theme=38bdf8`;
  } else if (mediaType === 'tv' && tmdbId) {
    vidfastUrl = `https://vidfast.vc/tv/${tmdbId}/${season}/${episode}?autoPlay=false&theme=38bdf8`;
  } else if (mediaType === 'anime') {
    if (tmdbId) {
      vidfastUrl = isAnimeMovie
        ? `https://vidfast.vc/movie/${tmdbId}?autoPlay=false&theme=38bdf8`
        : `https://vidfast.vc/tv/${tmdbId}/${season}/${episode}?autoPlay=false&theme=38bdf8`;
    } else {
      vidfastReason = 'VidFast requires a TMDB ID mapping. Use VidLink for direct MAL SUB/DUB.';
    }
  }

  // 6) 2Embed (www.2embed.cc) — reliable TMDB embed mirror
  let twoembedUrl: string | null = null;
  let twoembedReason: string | undefined;
  if (mediaType === 'movie' && tmdbId) {
    twoembedUrl = `https://www.2embed.cc/embed/${tmdbId}`;
  } else if (mediaType === 'tv' && tmdbId) {
    twoembedUrl = `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}`;
  } else if (mediaType === 'anime') {
    if (tmdbId) {
      twoembedUrl = isAnimeMovie
        ? `https://www.2embed.cc/embed/${tmdbId}`
        : `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}`;
    } else {
      twoembedReason = '2Embed requires a TMDB ID mapping. Use VidLink for direct MAL SUB/DUB.';
    }
  }

  // 7) VidSrc.me (vidsrc.me) — classic TMDB query-based embed
  let vidsrcmeUrl: string | null = null;
  let vidsrcmeReason: string | undefined;
  if (mediaType === 'movie' && tmdbId) {
    vidsrcmeUrl = `https://vidsrc.me/embed/movie?tmdb=${tmdbId}`;
  } else if (mediaType === 'tv' && tmdbId) {
    vidsrcmeUrl = `https://vidsrc.me/embed/tv?tmdb=${tmdbId}&season=${season}&episode=${episode}`;
  } else if (mediaType === 'anime') {
    if (tmdbId) {
      vidsrcmeUrl = isAnimeMovie
        ? `https://vidsrc.me/embed/movie?tmdb=${tmdbId}`
        : `https://vidsrc.me/embed/tv?tmdb=${tmdbId}&season=${season}&episode=${episode}`;
    } else {
      vidsrcmeReason = 'VidSrc.me requires a TMDB ID mapping. Use VidLink for direct MAL SUB/DUB.';
    }
  }

  // 8) VidCore (vidcore.io) — TMDB movie/tv embed with theme + autoplay options
  let vidcoreUrl: string | null = null;
  let vidcoreReason: string | undefined;
  const vidcoreParams = 'autoPlay=false&theme=38bdf8';
  if (mediaType === 'movie' && tmdbId) {
    vidcoreUrl = `https://vidcore.io/movie/${tmdbId}?${vidcoreParams}`;
  } else if (mediaType === 'tv' && tmdbId) {
    vidcoreUrl = `https://vidcore.io/tv/${tmdbId}/${season}/${episode}?${vidcoreParams}`;
  } else if (mediaType === 'anime') {
    if (tmdbId) {
      vidcoreUrl = isAnimeMovie
        ? `https://vidcore.io/movie/${tmdbId}?${vidcoreParams}`
        : `https://vidcore.io/tv/${tmdbId}/${season}/${episode}?${vidcoreParams}`;
    } else {
      vidcoreReason = 'VidCore requires a TMDB ID mapping. Use VidLink for direct MAL SUB/DUB.';
    }
  }

  // 9) MegaPlay (megaplay.buzz) — anime only, keyed by MAL / AniList ids with real SUB and DUB.
  //    Its catalogue reaches much older series than the TMDB-based mirrors.
  let megaplayUrl: string | null = null;
  let megaplayReason: string | undefined;
  if (mediaType === 'anime') {
    const lang = audio === 'dub' ? 'dub' : 'sub';
    if (malId) megaplayUrl = `https://megaplay.buzz/stream/mal/${malId}/${isAnimeMovie ? 1 : episode}/${lang}`;
    else if (input.anilistId) megaplayUrl = `https://megaplay.buzz/stream/ani/${input.anilistId}/${isAnimeMovie ? 1 : episode}/${lang}`;
    else megaplayReason = 'MegaPlay needs a MAL or AniList id for this title.';
  }

  const safeVidlink = validateUrl(vidlinkUrl);
  const safeVidlinkAnime =
    isAnimeMovie && malId && tmdbId
      ? validateUrl(`https://vidlink.pro/anime/${malId}/${episode}/${audio}?fallback=true&${themeParams}`)
      : null;
  const safeVidfast = validateUrl(vidfastUrl);
  const safeCinesrc = validateUrl(cinesrcUrl);
  const safeTwoembed = validateUrl(twoembedUrl);
  const safeVidsrcme = validateUrl(vidsrcmeUrl);
  const safeVidsrcto = validateUrl(vidsrctoUrl);
  const safeVidsrcsh = validateUrl(vidsrcshUrl);
  const safeVidcore = validateUrl(vidcoreUrl);
  const safeMegaplay = validateUrl(megaplayUrl);

  const providers: ResolvedProvider[] = [
    {
      id: 'vidlink',
      name: 'VidLink',
      domain: 'vidlink.pro',
      embedUrl: safeVidlink,
      available: Boolean(safeVidlink),
      reason: vidlinkReason,
      supportsSubDub: mediaType === 'anime' && Boolean(malId),
      supportsProgressPostMessage: true,
      sandboxCompatible: true,
      adPressure: 'low',
      recommendedShieldMode: 'strict',
      notes:
        mediaType === 'anime'
          ? isAnimeMovie && tmdbId && audio === 'sub'
            ? 'Direct TMDB movie pool for highest anime film reliability. Try VidLink Anime if external subtitles drift.'
            : `Direct MAL anime endpoint (${audio.toUpperCase()}) with watch-progress events.`
          : 'Cleanest default source. Works with Strict Sandbox and watch-progress sync.',
    },
    ...(safeVidlinkAnime
      ? [
          {
            id: 'vidlink_anime' as const,
            name: 'VidLink Anime',
            domain: 'vidlink.pro',
            embedUrl: safeVidlinkAnime,
            available: true,
            supportsSubDub: true,
            supportsProgressPostMessage: true,
            sandboxCompatible: true,
            adPressure: 'low' as const,
            recommendedShieldMode: 'strict' as const,
            notes: `Native MAL anime host (${audio.toUpperCase()}) with hard-synced anime subtitles.`,
          },
        ]
      : []),
    ...(mediaType === 'anime'
      ? [
          {
            id: 'megaplay' as const,
            name: 'MegaPlay',
            domain: 'megaplay.buzz',
            embedUrl: safeMegaplay,
            available: Boolean(safeMegaplay),
            reason: megaplayReason,
            supportsSubDub: true,
            supportsProgressPostMessage: false,
            sandboxCompatible: false,
            adPressure: 'medium' as const,
            recommendedShieldMode: 'balanced' as const,
            notes: 'Anime specialist with a deep back catalogue and real SUB/DUB. Needs Balanced mode or the Chrome Shield.',
          },
        ]
      : []),
    {
      id: 'vidfast',
      name: 'VidFast',
      domain: 'vidfast.vc',
      embedUrl: safeVidfast,
      available: Boolean(safeVidfast),
      reason: vidfastReason,
      supportsSubDub: false,
      supportsProgressPostMessage: true,
      sandboxCompatible: true,
      adPressure: 'low',
      recommendedShieldMode: 'strict',
      notes: 'High-speed TMDB embed player with adaptive streams and watch-progress sync.',
    },
    {
      id: 'vidcore',
      name: 'VidCore',
      domain: 'vidcore.io',
      embedUrl: safeVidcore,
      available: Boolean(safeVidcore),
      reason: vidcoreReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: false,
      adPressure: 'medium',
      recommendedShieldMode: 'balanced',
      notes: 'TMDB embed player with multiple servers and subtitles. Use PlayPool Chrome Shield or Balanced mode.',
    },
    {
      id: 'cinesrc',
      name: 'CineSrc',
      domain: 'cinesrc.st',
      embedUrl: safeCinesrc,
      available: Boolean(safeCinesrc),
      reason: cinesrcReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: true,
      adPressure: 'medium',
      recommendedShieldMode: 'strict',
      notes: 'TMDB-backed embed mirror. Pair with PlayPool Chrome Shield for zero pop-ups.',
    },
    {
      id: 'twoembed',
      name: '2Embed',
      domain: 'www.2embed.cc',
      embedUrl: safeTwoembed,
      available: Boolean(safeTwoembed),
      reason: twoembedReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: false,
      adPressure: 'high',
      recommendedShieldMode: 'balanced',
      notes: 'Anti-sandbox mirror (blocks sandboxed iframes). Use PlayPool Chrome Shield or Balanced mode.',
    },
    {
      id: 'vidsrcme',
      name: 'VidSrc.me',
      domain: 'vidsrc.me',
      embedUrl: safeVidsrcme,
      available: Boolean(safeVidsrcme),
      reason: vidsrcmeReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: false,
      adPressure: 'high',
      recommendedShieldMode: 'balanced',
      notes: 'Anti-sandbox mirror. Use PlayPool Chrome Shield (or Balanced mode) for playback.',
    },
    {
      id: 'vidsrcto',
      name: 'VidSrc.to',
      domain: 'vidsrc.to',
      embedUrl: safeVidsrcto,
      available: Boolean(safeVidsrcto),
      reason: vidsrctoReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: false,
      adPressure: 'high',
      recommendedShieldMode: 'balanced',
      notes: 'Anti-sandbox mirror. Use PlayPool Chrome Shield (or Balanced mode) for playback.',
    },
    {
      id: 'vidsrcsh',
      name: 'VidSrc.sh',
      domain: 'vidsrc.sh',
      embedUrl: safeVidsrcsh,
      available: Boolean(safeVidsrcsh),
      reason: vidsrcshReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: false,
      adPressure: 'high',
      recommendedShieldMode: 'balanced',
      notes: 'Anti-sandbox backup mirror. Use PlayPool Chrome Shield (or Balanced mode) for playback.',
    },
  ];

  const validCustomHls =
    input.customHlsUrl && isSafeHlsUrl(input.customHlsUrl) ? input.customHlsUrl : null;

  return {
    mediaType,
    externalId,
    season,
    episode,
    audio,
    providers,
    hlsStreamUrl: validCustomHls,
    securityPolicy: {
      allowedEmbedOrigins: getAllowedEmbedOrigins(),
      sandboxStrictTokens: SANDBOX_STRICT_TOKENS,
      recommendedMode: 'strict',
    },
  };
}

const PROVIDER_TARGETS: Array<{ id: EmbedProviderId; name: string; domain: string; url: string }> = [
  { id: 'vidlink', name: 'VidLink', domain: 'vidlink.pro', url: 'https://vidlink.pro/' },
  { id: 'vidfast', name: 'VidFast', domain: 'vidfast.vc', url: 'https://vidfast.vc/' },
  { id: 'vidcore', name: 'VidCore', domain: 'vidcore.io', url: 'https://vidcore.io/' },
  { id: 'megaplay', name: 'MegaPlay', domain: 'megaplay.buzz', url: 'https://megaplay.buzz/' },
  { id: 'cinesrc', name: 'CineSrc', domain: 'cinesrc.st', url: 'https://cinesrc.st/' },
  { id: 'twoembed', name: '2Embed', domain: 'www.2embed.cc', url: 'https://www.2embed.cc/' },
  { id: 'vidsrcme', name: 'VidSrc.me', domain: 'vidsrc.me', url: 'https://vidsrc.me/' },
  { id: 'vidsrcto', name: 'VidSrc.to', domain: 'vidsrc.to', url: 'https://vidsrc.to/' },
  { id: 'vidsrcsh', name: 'VidSrc.sh', domain: 'vidsrc.sh', url: 'https://vidsrc.sh/' },
];

const MIN_FORCE_REFRESH_MS = 15_000;
let cachedProviderStatus: {
  checkedAtMs: number;
  expiresAt: number;
  payload: ProviderStatusResponse;
} | null = null;
let inflightProviderCheck: Promise<ProviderStatusResponse> | null = null;

async function probeSingleProvider(target: {
  id: EmbedProviderId;
  name: string;
  domain: string;
  url: string;
}): Promise<ProviderReachabilityItem> {
  const started = Date.now();
  const checkedAt = new Date().toISOString();

  const tryFetch = async (method: 'HEAD' | 'GET') => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(target.url, {
        method,
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        },
        signal: controller.signal,
      });
      return res.status;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let httpStatus = await tryFetch('HEAD');
    // Some CDNs reject HEAD with 405/403 while GET works
    if (httpStatus === 405 || httpStatus === 403 || httpStatus === 400) {
      httpStatus = await tryFetch('GET');
    }
    const latencyMs = Date.now() - started;

    // 2xx / 3xx = online; 403/429/503 often means host is alive behind Cloudflare challenge
    const isOnline = httpStatus >= 200 && httpStatus < 400;
    const isDegraded = httpStatus === 403 || httpStatus === 429 || httpStatus === 503;

    return {
      id: target.id,
      name: target.name,
      domain: target.domain,
      status: isOnline ? 'online' : isDegraded ? 'degraded' : 'offline',
      reachable: isOnline || isDegraded,
      httpStatus,
      latencyMs,
      checkedAt,
    };
  } catch {
    return {
      id: target.id,
      name: target.name,
      domain: target.domain,
      status: 'offline',
      reachable: false,
      httpStatus: null,
      latencyMs: null,
      checkedAt,
    };
  }
}

export async function checkProvidersStatus(forceRefresh = false): Promise<ProviderStatusResponse> {
  const now = Date.now();
  if (cachedProviderStatus) {
    const age = now - cachedProviderStatus.checkedAtMs;
    // A forced refresh is honored at most once per MIN_FORCE_REFRESH_MS so the public
    // endpoint cannot be used to hammer the provider hosts.
    const fresh = forceRefresh ? age < MIN_FORCE_REFRESH_MS : cachedProviderStatus.expiresAt > now;
    if (fresh) return cachedProviderStatus.payload;
  }

  if (inflightProviderCheck) return inflightProviderCheck;

  inflightProviderCheck = (async () => {
    try {
      const providers = await Promise.all(PROVIDER_TARGETS.map(probeSingleProvider));
      const payload: ProviderStatusResponse = {
        checkedAt: new Date().toISOString(),
        providers,
      };
      const checkedAtMs = Date.now();
      cachedProviderStatus = { checkedAtMs, expiresAt: checkedAtMs + 60_000, payload };
      return payload;
    } finally {
      inflightProviderCheck = null;
    }
  })();
  return inflightProviderCheck;
}
