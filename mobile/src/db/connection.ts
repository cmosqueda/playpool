import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { randomUUID } from 'expo-crypto';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useMemo } from 'react';
import migrations from '../../migrations/migrations';
import { createLibrary } from './library';

export async function initializeLibrary(database: SQLiteDatabase) {
  try {
    await database.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    await migrate(drizzle(database), migrations);
  } catch (error) {
    await database.closeAsync();
    throw error;
  }
}

export function useLibrary() {
  const database = useSQLiteContext();
  return useMemo(() => createLibrary(drizzle(database), randomUUID), [database]);
}
