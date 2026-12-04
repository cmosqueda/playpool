import 'dotenv/config';
import { getDb, isDatabaseConfigured } from './index.js';
import { animeMappings, customStreams, mediaItems, syncLogs } from './schema.js';
import { ALL_MOCK_MEDIA, ANIME_ID_MAP, DEMO_HLS_STREAMS } from '../data/mockCatalog.js';

async function seed() {
  if (!isDatabaseConfigured()) {
    console.error(
      '[seed] DATABASE_URL is not configured. Copy .env.example to .env and add your Neon PostgreSQL URL first.'
    );
    process.exit(1);
  }

  const db = getDb();
  if (!db) {
    process.exit(1);
  }

  console.log(`[seed] Seeding ${ALL_MOCK_MEDIA.length} catalog items into Neon...`);

  for (const item of ALL_MOCK_MEDIA) {
    await db
      .insert(mediaItems)
      .values({
        slug: item.id,
        externalId: item.externalId,
        source: item.source,
        mediaType: item.mediaType,
        title: item.title,
        originalTitle: item.originalTitle ?? null,
        overview: item.overview,
        posterUrl: item.posterUrl,
        backdropUrl: item.backdropUrl,
        releaseYear: item.releaseYear,
        rating: item.rating,
        genres: item.genres,
        popularity: item.popularity,
        tmdbId: item.tmdbId ?? null,
        malId: item.malId ?? null,
        anilistId: item.anilistId ?? null,
        imdbId: item.imdbId ?? null,
        seasonsCount: item.seasonsCount ?? null,
        episodesCount: item.episodesCount ?? null,
        status: item.status ?? null,
        hasDub: Boolean(item.hasDub),
        format: item.format ?? null,
      })
      .onConflictDoUpdate({
        target: mediaItems.slug,
        set: {
          title: item.title,
          overview: item.overview,
          posterUrl: item.posterUrl,
          backdropUrl: item.backdropUrl,
          rating: item.rating,
          popularity: item.popularity,
          updatedAt: new Date(),
        },
      });
  }

  for (const [anilistIdStr, mapping] of Object.entries(ANIME_ID_MAP)) {
    const anilistId = Number(anilistIdStr);
    await db
      .insert(animeMappings)
      .values({
        anilistId,
        malId: mapping.malId,
        tmdbId: mapping.tmdbId,
        tmdbMediaType: mapping.tmdbType ?? 'tv',
        hasDub: mapping.hasDub,
      })
      .onConflictDoUpdate({
        target: animeMappings.anilistId,
        set: {
          malId: mapping.malId,
          tmdbId: mapping.tmdbId,
          hasDub: mapping.hasDub,
          updatedAt: new Date(),
        },
      });
  }

  for (const stream of DEMO_HLS_STREAMS) {
    await db
      .insert(customStreams)
      .values({
        slug: stream.id,
        title: stream.title,
        description: stream.description,
        streamUrl: stream.streamUrl,
        posterUrl: stream.posterUrl,
        durationLabel: stream.durationLabel ?? null,
        tags: stream.tags,
      })
      .onConflictDoUpdate({
        target: customStreams.slug,
        set: {
          title: stream.title,
          description: stream.description,
          streamUrl: stream.streamUrl,
        },
      });
  }

  await db.insert(syncLogs).values({
    jobName: 'seed-initial-catalog',
    itemsUpserted: ALL_MOCK_MEDIA.length,
    status: 'ok',
  });

  console.log('[seed] Neon database seeded successfully.');
}

seed().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
