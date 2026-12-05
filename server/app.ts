import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import type { HealthResponse } from '../shared/types.js';
import { isDatabaseConfigured } from './db/index.js';
import { isTmdbConfigured } from './services/tmdb.js';
import { getCatalog, getHlsStreams, getMediaDetail } from './services/catalogRepo.js';
import { getSearchSuggestions } from './services/search.js';
import { checkProvidersStatus, resolveEmbedProviders } from './services/providers.js';
import {
  apiRateLimitMiddleware,
  getAllowedEmbedOrigins,
  SANDBOX_STRICT_TOKENS,
  sanitizeAudioTrack,
  sanitizeMediaType,
  sanitizePositiveInt,
  securityHeadersMiddleware,
} from './security/adShield.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);

  const allowedCorsOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedCorsOrigins.length > 0 ? allowedCorsOrigins : true,
      methods: ['GET', 'OPTIONS'],
    })
  );
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', apiRateLimitMiddleware);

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
      const data = await getCatalog({ category, query, genre, year, sort, page, exclude });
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

    res.json(resolved);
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
    const streams = await getHlsStreams();
    res.json({ streams });
  });

  return app;
}

const app = createApp();
export default app;
