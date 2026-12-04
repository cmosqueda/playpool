import 'dotenv/config';
import { neon } from '@neondatabase/serverless';

async function setupSearch() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('[db:search] DATABASE_URL is not configured in .env');
    process.exit(1);
  }

  const sql = neon(url);

  const ver = await sql`SELECT version()`;
  console.log('[db:search] Connected:', ver[0]?.version);

  const available = await sql`
    SELECT name, default_version, installed_version
    FROM pg_available_extensions
    WHERE name IN ('pg_trgm', 'vector', 'unaccent')
    ORDER BY name
  `;
  console.log('[db:search] Available extensions on Neon:', available);

  // Enable pg_trgm for fast typo-tolerant trigram similarity + partial matching
  await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`;
  console.log('[db:search] Enabled extension: pg_trgm');

  // Create GIN trigram indexes on title and original_title
  await sql`
    CREATE INDEX IF NOT EXISTS media_items_title_trgm_idx
    ON media_items USING gin (title gin_trgm_ops)
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS media_items_original_title_trgm_idx
    ON media_items USING gin (original_title gin_trgm_ops)
  `;

  // Create GIN Full-Text Search index (weighted tsvector across title, original_title, overview)
  await sql`
    CREATE INDEX IF NOT EXISTS media_items_fts_idx
    ON media_items USING gin (
      (
        setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
        setweight(to_tsvector('english', coalesce(original_title, '')), 'B') ||
        setweight(to_tsvector('english', coalesce(overview, '')), 'C')
      )
    )
  `;

  console.log('[db:search] Created GIN trigram + Full-Text Search indexes on media_items.');

  const indexes = await sql`
    SELECT indexname
    FROM pg_indexes
    WHERE tablename = 'media_items'
    ORDER BY indexname
  `;
  console.log(
    '[db:search] Active indexes on media_items:',
    indexes.map((r) => r.indexname).join(', ')
  );
}

setupSearch().catch((err) => {
  console.error('[db:search] Failed:', err);
  process.exit(1);
});
