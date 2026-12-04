import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import * as schema from './schema.js';

let cachedDb: NeonHttpDatabase<typeof schema> | null = null;
let cachedSql: NeonQueryFunction<false, false> | null = null;
let cachedUrl: string | null = null;

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith('postgres://') || url.startsWith('postgresql://')));
}

export function getNeonSql(): NeonQueryFunction<false, false> | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url || (!url.startsWith('postgres://') && !url.startsWith('postgresql://'))) {
    cachedSql = null;
    cachedDb = null;
    cachedUrl = null;
    return null;
  }

  if (cachedSql && cachedUrl === url) {
    return cachedSql;
  }

  const sql = neon(url);
  cachedSql = sql;
  cachedDb = drizzle(sql, { schema });
  cachedUrl = url;
  return cachedSql;
}

export function getDb(): NeonHttpDatabase<typeof schema> | null {
  const sql = getNeonSql();
  if (!sql) return null;
  return cachedDb;
}
