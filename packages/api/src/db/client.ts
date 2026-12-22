import { QUALIFICATIONS, createId } from '@openstudy/schemas';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { qualifications } from './schema.js';

/** Any Drizzle PostgreSQL database, whichever driver is behind it. */
export type Database = PgDatabase<PgQueryResultHKT>;

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));

export interface DatabaseConnection {
  db: Database;
  close: () => Promise<void>;
}

export function connect(databaseUrl: string): DatabaseConnection {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  // Without a listener, losing an idle connection would crash the process.
  pool.on('error', () => undefined);
  return { db: drizzle(pool), close: () => pool.end() };
}

/** Brings a database up to date. Safe to run repeatedly. */
export async function migrateDatabase(databaseUrl: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    await insertReferenceData(db);
  } finally {
    await pool.end();
  }
}

/** Adds built-in qualifications that are not in the database yet. */
export async function insertReferenceData(db: Database): Promise<void> {
  await db
    .insert(qualifications)
    .values(QUALIFICATIONS.map((item) => ({ id: createId(), ...item })))
    .onConflictDoNothing();
}
