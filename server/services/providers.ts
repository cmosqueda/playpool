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
  SANDBOX_PROXY_TOKENS,
  SANDBOX_STRICT_TOKENS,
} from '../security/adShield.js';
import { ANIME_ID_MAP, DEMO_HLS_STREAMS } from '../data/mockCatalog.js';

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

function buildProxyUrl(url: string | null): string | null {
  if (!url) return null;
  return `/api/embed/proxy?url=${encodeURIComponent(url)}`;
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
  let vidlinkUrl: string | null = null;
  let vidlinkReason: string | undefined;
  const themeParams = 'primaryColor=0a84ff&secondaryColor=1c1c1e&iconColor=f5f5f7&autoplay=false';

  if (mediaType === 'movie' && tmdbId) {
    vidlinkUrl = `https://vidlink.pro/movie/${tmdbId}?${themeParams}`;
  } else if (mediaType === 'tv' && tmdbId) {
    vidlinkUrl = `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}?${themeParams}`;
  } else if (mediaType === 'anime') {
    if (malId) {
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

  // 5) VidFast (vidfast.pro) — fast TMDB embed with theme customization & postMessage progress
  let vidfastUrl: string | null = null;
  let vidfastReason: string | undefined;
  if (mediaType === 'movie' && tmdbId) {
    vidfastUrl = `https://vidfast.pro/movie/${tmdbId}?autoPlay=false&theme=0a84ff`;
  } else if (mediaType === 'tv' && tmdbId) {
    vidfastUrl = `https://vidfast.pro/tv/${tmdbId}/${season}/${episode}?autoPlay=false&theme=0a84ff`;
  } else if (mediaType === 'anime') {
    if (tmdbId) {
      vidfastUrl = isAnimeMovie
        ? `https://vidfast.pro/movie/${tmdbId}?autoPlay=false&theme=0a84ff`
        : `https://vidfast.pro/tv/${tmdbId}/${season}/${episode}?autoPlay=false&theme=0a84ff`;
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

  const safeVidlink = validateUrl(vidlinkUrl);
  const safeVidfast = validateUrl(vidfastUrl);
  const safeCinesrc = validateUrl(cinesrcUrl);
  const safeTwoembed = validateUrl(twoembedUrl);
  const safeVidsrcme = validateUrl(vidsrcmeUrl);
  const safeVidsrcto = validateUrl(vidsrctoUrl);
  const safeVidsrcsh = validateUrl(vidsrcshUrl);

  const providers: ResolvedProvider[] = [
    {
      id: 'vidlink',
      name: 'VidLink',
      domain: 'vidlink.pro',
      embedUrl: safeVidlink,
      proxyUrl: buildProxyUrl(safeVidlink),
      available: Boolean(safeVidlink),
      reason: vidlinkReason,
      supportsSubDub: mediaType === 'anime' && Boolean(malId),
      supportsProgressPostMessage: true,
      sandboxCompatible: true,
      proxySupported: true,
      adPressure: 'low',
      recommendedShieldMode: 'strict',
      notes:
        mediaType === 'anime'
          ? `Direct MAL anime endpoint (${audio.toUpperCase()}) with watch-progress events.`
          : 'Cleanest default source. Supports Strict Sandbox and watch-progress sync.',
    },
    {
      id: 'vidfast',
      name: 'VidFast',
      domain: 'vidfast.pro',
      embedUrl: safeVidfast,
      proxyUrl: buildProxyUrl(safeVidfast),
      available: Boolean(safeVidfast),
      reason: vidfastReason,
      supportsSubDub: false,
      supportsProgressPostMessage: true,
      sandboxCompatible: true,
      proxySupported: true,
      adPressure: 'low',
      recommendedShieldMode: 'strict',
      notes: 'High-speed TMDB embed player with adaptive streams, Strict Sandbox, and progress sync.',
    },
    {
      id: 'cinesrc',
      name: 'CineSrc',
      domain: 'cinesrc.st',
      embedUrl: safeCinesrc,
      proxyUrl: buildProxyUrl(safeCinesrc),
      available: Boolean(safeCinesrc),
      reason: cinesrcReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: true,
      proxySupported: true,
      adPressure: 'medium',
      recommendedShieldMode: 'strict',
      notes:
        'TMDB-backed embed mirror. Works with Strict Sandbox and experimental Proxy Shield.',
    },
    {
      id: 'twoembed',
      name: '2Embed',
      domain: 'www.2embed.cc',
      embedUrl: safeTwoembed,
      proxyUrl: buildProxyUrl(safeTwoembed),
      available: Boolean(safeTwoembed),
      reason: twoembedReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: true,
      proxySupported: true,
      adPressure: 'medium',
      recommendedShieldMode: 'proxy',
      notes: 'Multi-mirror TMDB embed. Proxy Shield strips injected popunder scripts.',
    },
    {
      id: 'vidsrcme',
      name: 'VidSrc.me',
      domain: 'vidsrc.me',
      embedUrl: safeVidsrcme,
      proxyUrl: buildProxyUrl(safeVidsrcme),
      available: Boolean(safeVidsrcme),
      reason: vidsrcmeReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: false,
      proxySupported: true,
      adPressure: 'high',
      recommendedShieldMode: 'proxy',
      notes:
        'Classic VidSrc embed (anti-sandbox). Try Proxy Shield first; switch to Balanced if blocked.',
    },
    {
      id: 'vidsrcto',
      name: 'VidSrc.to',
      domain: 'vidsrc.to',
      embedUrl: safeVidsrcto,
      proxyUrl: buildProxyUrl(safeVidsrcto),
      available: Boolean(safeVidsrcto),
      reason: vidsrctoReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: false,
      proxySupported: true,
      adPressure: 'high',
      recommendedShieldMode: 'proxy',
      notes:
        'Mirror embed (anti-sandbox). Try Proxy Shield first; switch to Balanced if the mirror blocks sandboxing.',
    },
    {
      id: 'vidsrcsh',
      name: 'VidSrc.sh',
      domain: 'vidsrc.sh',
      embedUrl: safeVidsrcsh,
      proxyUrl: buildProxyUrl(safeVidsrcsh),
      available: Boolean(safeVidsrcsh),
      reason: vidsrcshReason,
      supportsSubDub: false,
      supportsProgressPostMessage: false,
      sandboxCompatible: false,
      proxySupported: true,
      adPressure: 'high',
      recommendedShieldMode: 'proxy',
      notes:
        'Backup embed (anti-sandbox). Try Proxy Shield first or switch to Balanced with Focus Guard.',
    },
  ];

  const validCustomHls =
    input.customHlsUrl && isSafeHlsUrl(input.customHlsUrl)
      ? input.customHlsUrl
      : DEMO_HLS_STREAMS[0].streamUrl;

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
      sandboxProxyTokens: SANDBOX_PROXY_TOKENS,
      proxyEndpoint: '/api/embed/proxy',
      recommendedMode: 'strict',
    },
  };
}

const PROVIDER_TARGETS: Array<{ id: EmbedProviderId; name: string; domain: string; url: string }> = [
  { id: 'vidlink', name: 'VidLink', domain: 'vidlink.pro', url: 'https://vidlink.pro/' },
  { id: 'vidfast', name: 'VidFast', domain: 'vidfast.pro', url: 'https://vidfast.pro/' },
  { id: 'cinesrc', name: 'CineSrc', domain: 'cinesrc.st', url: 'https://cinesrc.st/' },
  { id: 'twoembed', name: '2Embed', domain: 'www.2embed.cc', url: 'https://www.2embed.cc/' },
  { id: 'vidsrcme', name: 'VidSrc.me', domain: 'vidsrc.me', url: 'https://vidsrc.me/' },
  { id: 'vidsrcto', name: 'VidSrc.to', domain: 'vidsrc.to', url: 'https://vidsrc.to/' },
  { id: 'vidsrcsh', name: 'VidSrc.sh', domain: 'vidsrc.sh', url: 'https://vidsrc.sh/' },
];

let cachedProviderStatus: { expiresAt: number; payload: ProviderStatusResponse } | null = null;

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
  if (!forceRefresh && cachedProviderStatus && cachedProviderStatus.expiresAt > now) {
    return cachedProviderStatus.payload;
  }

  const providers = await Promise.all(PROVIDER_TARGETS.map(probeSingleProvider));
  const payload: ProviderStatusResponse = {
    checkedAt: new Date().toISOString(),
    providers,
  };
  cachedProviderStatus = {
    expiresAt: now + 60_000,
    payload,
  };
  return payload;
}
