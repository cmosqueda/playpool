import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import type { CatalogResponse, HealthResponse, HlsStreamItem } from '../shared/types.js';
import { createSwrCache } from './services/responseCache.js';
import { isDatabaseConfigured } from './db/index.js';
import { isTmdbConfigured } from './services/tmdb.js';
import { getCatalog, getHlsStreams, getMediaDetail } from './services/catalogRepo.js';
import { getSearchSuggestions } from './services/search.js';
import { checkProvidersStatus, resolveEmbedProviders } from './services/providers.js';
import { checkMegaplayStream } from './services/providerCheck.js';
import { isSubtitleSearchConfigured, searchSubtitles } from './services/subtitles.js';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { readTextLimited, safeRequest, SafeFetchError } from './security/safeFetch.js';
import {
  apiRateLimitMiddleware,
  hlsProxyRateLimitMiddleware,
  getAllowedEmbedOrigins,
  isAllowedEmbedUrl,
  isSafeHlsUrl,
  SANDBOX_STRICT_TOKENS,
  sanitizeAudioTrack,
  sanitizeMediaType,
  sanitizePositiveInt,
  securityHeadersMiddleware,
} from './security/adShield.js';

const CATALOG_TTL_MS = 120_000;
const CATALOG_STALE_MS = 10 * 60_000;
const catalogCache = createSwrCache<CatalogResponse>();
const hlsStreamsCache = createSwrCache<HlsStreamItem[]>();

const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
const MAX_SUBTITLE_BYTES = 1.5 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 100 * 1024 * 1024;

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Behind Vercel / a reverse proxy req.ip must come from X-Forwarded-For, otherwise
  // every client shares the proxy's IP and the rate limiter is meaningless.
  const trustProxy = process.env.TRUST_PROXY?.trim();
  if (trustProxy) app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy);
  else if (process.env.VERCEL) app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);

  const allowedCorsOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  // Production without CORS_ORIGIN = same-origin only; dev stays permissive.
  const corsOrigin =
    allowedCorsOrigins.length > 0 ? allowedCorsOrigins : process.env.NODE_ENV === 'production' ? false : true;

  app.use(cors({
    origin: corsOrigin,
    methods: ['GET', 'OPTIONS'],
    exposedHeaders: ['Accept-Ranges', 'Content-Range'],
  }));
  app.use('/api', apiRateLimitMiddleware);
  app.use('/api/hls/proxy', hlsProxyRateLimitMiddleware);

  app.get('/api/health', (_req, res) => {
    const dbReady = isDatabaseConfigured();
    const tmdbReady = isTmdbConfigured();

    const payload: HealthResponse = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      services: {
        neonDb: {
          connected: dbReady,
          mode: dbReady ? 'postgresql' : 'fallback',
        },
        tmdb: {
          configured: tmdbReady,
          mode: tmdbReady ? 'live' : 'mock',
        },
        anilist: {
          configured: true,
          mode: 'live',
        },
      },
      security: {
        allowedEmbedOrigins: getAllowedEmbedOrigins(),
        cspEnabled: true,
        referrerPolicy: 'no-referrer',
        sandboxStrictTokens: SANDBOX_STRICT_TOKENS,
      },
    };

    res.json(payload);
  });

  app.get('/api/search/suggest', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
    const rawCat = String(req.query.category ?? 'all').toLowerCase();
    const category =
      rawCat === 'movie' || rawCat === 'tv' || rawCat === 'anime' ? rawCat : 'all';
    const limit = sanitizePositiveInt(req.query.limit, 8, 12);

    try {
      const result = await getSearchSuggestions({ query, category, limit });
      res.json(result);
    } catch (err) {
      console.error('[api/search/suggest] Error:', err);
      res.status(500).json({ error: 'Search suggestion failed.' });
    }
  });

  app.get('/api/catalog', async (req, res) => {
    const rawCat = String(req.query.category ?? 'all').toLowerCase();
    const category =
      rawCat === 'movie' || rawCat === 'tv' || rawCat === 'anime' ? rawCat : 'all';
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : undefined;
    const genre = typeof req.query.genre === 'string' ? req.query.genre.slice(0, 40) : undefined;
    const year = typeof req.query.year === 'string' ? req.query.year.slice(0, 16) : undefined;
    const sort = typeof req.query.sort === 'string' ? req.query.sort.slice(0, 24) : 'trending';
    const page = sanitizePositiveInt(req.query.page, 1, 50);
    const exclude =
      typeof req.query.exclude === 'string'
        ? req.query.exclude
            .split(',')
            .map((s) => s.trim())
            .filter((s) => /^[a-z]+:[a-zA-Z0-9_-]{1,32}$/.test(s))
            .slice(0, 200)
        : undefined;

    try {
      const params: Parameters<typeof getCatalog>[0] = {
        category,
        query,
        genre,
        year,
        sort,
        page,
        exclude,
      };
      // Trending/browse lists are identical for every visitor, so share them. Searches and
      // cross-page `exclude` requests are per-user and always go straight to the sources.
      const cacheable = !query && !exclude?.length && page <= 3;
      if (!cacheable) {
        res.json(await getCatalog(params));
        return;
      }

      const key = JSON.stringify([category, genre, year, sort, page]);
      const data = await catalogCache.get(key, () => getCatalog(params), {
        ttlMs: CATALOG_TTL_MS,
        staleMs: CATALOG_STALE_MS,
        // Degraded (mock fallback) answers should recover quickly once sources come back.
        ttlFor: (v) => (v.dataSource === 'mock' ? 10_000 : CATALOG_TTL_MS),
      });
      res.setHeader(
        'Cache-Control',
        `public, max-age=30, s-maxage=${CATALOG_TTL_MS / 1000}, stale-while-revalidate=${CATALOG_STALE_MS / 1000}`
      );
      res.json(data);
    } catch (err) {
      console.error('[api/catalog] Error:', err);
      res.status(500).json({ error: 'Failed to load catalog.' });
    }
  });

  app.get('/api/media/:type/:id', async (req, res) => {
    const mediaType = sanitizeMediaType(req.params.type);
    const id = String(req.params.id ?? '').trim();

    if (!mediaType || !/^[a-zA-Z0-9_-]{1,32}$/.test(id)) {
      res.status(400).json({ error: 'Invalid media type or ID.' });
      return;
    }

    const season = sanitizePositiveInt(req.query.season, 1, 100);

    try {
      const detail = await getMediaDetail(mediaType, id, season);
      if (!detail) {
        res.status(404).json({ error: 'Media item not found.' });
        return;
      }
      res.json(detail);
    } catch (err) {
      console.error('[api/media] Error:', err);
      res.status(500).json({ error: 'Failed to load media details.' });
    }
  });

  app.get('/api/providers/resolve', async (req, res) => {
    const mediaType = sanitizeMediaType(req.query.type);
    const externalId = String(req.query.id ?? '').trim();

    if (!mediaType || !/^[a-zA-Z0-9_-]{1,32}$/.test(externalId)) {
      res.status(400).json({ error: 'Valid type (movie|tv|anime) and id are required.' });
      return;
    }

    const season = sanitizePositiveInt(req.query.season, 1, 100);
    const episode = sanitizePositiveInt(req.query.episode, 1, 5000);
    const audio = sanitizeAudioTrack(req.query.audio);
    const customHlsUrl =
      typeof req.query.hlsUrl === 'string' ? req.query.hlsUrl.trim() : undefined;

    let tmdbId = req.query.tmdbId ? sanitizePositiveInt(req.query.tmdbId, 0) || null : null;
    let malId = req.query.malId ? sanitizePositiveInt(req.query.malId, 0) || null : null;
    let anilistId = req.query.anilistId
      ? sanitizePositiveInt(req.query.anilistId, 0) || null
      : null;
    let format = typeof req.query.format === 'string' ? req.query.format.slice(0, 20) : null;

    try {
      if (mediaType === 'anime' && (!malId || !tmdbId || !format)) {
        const detail = await getMediaDetail('anime', externalId, 1);
        if (detail) {
          malId = malId ?? detail.malId ?? null;
          tmdbId = tmdbId ?? detail.tmdbId ?? null;
          anilistId = anilistId ?? detail.anilistId ?? null;
          format = format ?? detail.format ?? null;
        }
      }

      const resolved = resolveEmbedProviders({
        mediaType,
        externalId,
        season,
        episode,
        audio,
        tmdbId,
        malId,
        anilistId,
        format,
        customHlsUrl,
      });

      // Ask MegaPlay whether it really has this episode, so an empty player is never the default.
      const megaplay = resolved.providers.find((p) => p.id === 'megaplay');
      if (megaplay?.embedUrl) {
        const check = await checkMegaplayStream(megaplay.embedUrl);
        if (check === 'missing') {
          megaplay.available = false;
          megaplay.reason = 'MegaPlay has no stream for this episode.';
        } else if (check === 'ok') {
          resolved.recommendedProviderId = 'megaplay';
        }
      }

      res.json(resolved);
    } catch (err) {
      console.error('[api/providers/resolve] Error:', err);
      res.status(500).json({ error: 'Failed to resolve providers.' });
    }
  });

  // Optional external subtitles for streams that carry none of their own.
  app.get('/api/subtitles', async (req, res) => {
    if (!isSubtitleSearchConfigured()) {
      res.json({ configured: false, items: [] });
      return;
    }
    const tmdbId = sanitizePositiveInt(req.query.tmdbId, 0);
    if (!tmdbId) {
      res.status(400).json({ error: 'tmdbId is required.' });
      return;
    }
    const isEpisodic = req.query.type === 'tv' || req.query.type === 'anime';
    const season = isEpisodic ? sanitizePositiveInt(req.query.season, 1, 100) : null;
    const episode = isEpisodic ? sanitizePositiveInt(req.query.episode, 1, 5000) : null;
    const lang = /^[a-z]{2,3}$/i.test(String(req.query.lang ?? '')) ? String(req.query.lang).toLowerCase() : 'en';

    try {
      const items = await searchSubtitles(tmdbId, season, episode, lang);
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
      res.json({ configured: true, items });
    } catch (err) {
      console.error('[api/subtitles] Error:', err);
      res.json({ configured: true, items: [] });
    }
  });

  // Same-origin relay for subtitle files, so the browser can read them despite CORS.
  app.get('/api/subtitles/file', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    let hostOk = false;
    try {
      const host = new URL(rawUrl).hostname.toLowerCase();
      hostOk = host === 'sub.wyzie.io' || host.endsWith('.wyzie.io') || host.endsWith('.wyzie.ru');
    } catch {
      hostOk = false;
    }
    if (!rawUrl || !hostOk || !/^https:\/\//i.test(rawUrl) || !isSafeHlsUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid subtitle URL.' });
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    res.on('close', () => controller.abort());
    try {
      const upstream = await safeRequest(rawUrl, {
        headers: { 'User-Agent': 'PlayPool/1.0', Accept: 'text/*,*/*', 'Accept-Encoding': 'identity' },
        signal: controller.signal,
      });
      if (upstream.status < 200 || upstream.status >= 300) {
        upstream.stream.resume();
        res.status(502).json({ error: `Subtitle host returned ${upstream.status}` });
        return;
      }
      const text = await readTextLimited(upstream.stream, MAX_SUBTITLE_BYTES);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      res.send(text);
    } catch (err) {
      if (!res.headersSent) {
        res.status(err instanceof SafeFetchError ? 400 : 502).json({ error: 'Could not load that subtitle file.' });
      }
    } finally {
      clearTimeout(timeout);
    }
  });

  app.get('/api/providers/status', async (req, res) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    try {
      const status = await checkProvidersStatus(forceRefresh);
      res.json(status);
    } catch (err) {
      console.error('[api/providers/status] Error:', err);
      res.status(500).json({ error: 'Failed to check source reachability.' });
    }
  });

  app.get('/api/hls/streams', async (_req, res) => {
    try {
      const streams = await hlsStreamsCache.get('streams', getHlsStreams, {
        ttlMs: 60_000,
        staleMs: 10 * 60_000,
      });
      res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=600');
      res.json({ streams });
    } catch (err) {
      console.error('[api/hls/streams] Error:', err);
      res.status(500).json({ error: 'Failed to load streams.' });
    }
  });

  // SSRF-protected HLS proxy relay for CORS / Referer-protected .m3u8 streams captured from active embeds
  app.get('/api/hls/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawReferer = typeof req.query.referer === 'string' ? req.query.referer.trim() : '';

    if (!rawUrl || !isSafeHlsUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid or disallowed stream URL.' });
      return;
    }

    let targetOrigin = '';
    try {
      targetOrigin = new URL(rawUrl).origin;
    } catch {
      res.status(400).json({ error: 'Malformed stream URL.' });
      return;
    }

    let safeReferer = `${targetOrigin}/`;
    if (rawReferer && (isAllowedEmbedUrl(rawReferer) || isSafeHlsUrl(rawReferer))) {
      try {
        const refParsed = new URL(rawReferer);
        safeReferer = `${refParsed.origin}/`;
      } catch {
        // fallback to targetOrigin
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    res.on('close', () => controller.abort());

    try {
      const upstreamHeaders: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: '*/*',
        'Accept-Encoding': 'identity',
        Referer: safeReferer,
        Origin: safeReferer.replace(/\/$/, ''),
      };
      if (typeof req.headers.range === 'string') {
        upstreamHeaders.Range = req.headers.range;
      }

      const upstream = await safeRequest(rawUrl, {
        headers: upstreamHeaders,
        signal: controller.signal,
      });

      if (upstream.status < 200 || upstream.status >= 300) {
        upstream.stream.resume();
        res.status(upstream.status >= 400 ? upstream.status : 502).json({
          error: `Upstream stream returned ${upstream.status}`,
        });
        return;
      }

      const headerValue = (name: string): string => {
        const v = upstream.headers[name];
        return (Array.isArray(v) ? v[0] : v) ?? '';
      };

      const contentType = headerValue('content-type');
      const upstreamPath = new URL(upstream.url).pathname.toLowerCase();
      const isPlaylist =
        contentType.toLowerCase().includes('mpegurl') ||
        upstreamPath.endsWith('.m3u8') ||
        upstreamPath.endsWith('.m3u');

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (isPlaylist) {
        const text = await readTextLimited(upstream.stream, MAX_PLAYLIST_BYTES);
        if (!text.trimStart().startsWith('#EXTM3U')) {
          res.status(502).json({ error: 'Upstream did not return a valid HLS playlist.' });
          return;
        }

        const baseUrl = upstream.url;
        const buildProxyLink = (uri: string): string => {
          try {
            const abs = new URL(uri, baseUrl).toString();
            if (!isSafeHlsUrl(abs)) return uri;
            return `/api/hls/proxy?url=${encodeURIComponent(abs)}&referer=${encodeURIComponent(safeReferer)}`;
          } catch {
            return uri;
          }
        };

        const rewritten = text
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => {
                return `URI="${buildProxyLink(uri)}"`;
              });
            }
            return buildProxyLink(trimmed);
          })
          .join('\n');

        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.status(200).send(rewritten);
        return;
      }

      res.setHeader('Content-Type', contentType || 'video/mp2t');
      for (const name of ['content-length', 'content-range', 'accept-ranges']) {
        const v = headerValue(name);
        if (v) res.setHeader(name, v);
      }
      res.status(upstream.status);

      let sent = 0;
      const limiter = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          sent += chunk.length;
          if (sent > MAX_SEGMENT_BYTES) cb(new SafeFetchError('Segment exceeds size limit.'));
          else cb(null, chunk);
        },
      });
      await pipeline(upstream.stream, limiter, res);
    } catch (err) {
      if (!res.headersSent) {
        const aborted = err instanceof Error && err.name === 'AbortError';
        const blocked = err instanceof SafeFetchError;
        res.status(aborted ? 504 : blocked ? 400 : 502).json({
          error: aborted
            ? 'HLS upstream timed out.'
            : blocked
              ? 'Stream destination is not allowed.'
              : 'Failed to relay HLS stream.',
        });
      } else if (!res.writableEnded) {
        res.destroy();
      }
    } finally {
      clearTimeout(timeout);
    }
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error('[api] Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

const app = createApp();
export default app;
