import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import {
  MIGRATIONS_FOLDER,
  buildApp,
  connect,
  createUser,
  insertReferenceData,
  migrateDatabase,
  type AppOptions,
  type Database,
} from '@openstudy/api';

export const TODAY = '2026-06-30';

/**
 * A new, empty, migrated database. Uses the PostgreSQL server named by
 * TEST_DATABASE_URL if set, or PostgreSQL compiled to WebAssembly otherwise, so the
 * tests need no setup but can also run against the real thing.
 */
export async function createTestDatabase(): Promise<{ db: Database; close: () => Promise<void> }> {
  const server = process.env.TEST_DATABASE_URL;
  if (!server) {
    const client = new PGlite();
    const db = drizzlePglite(client);
    await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
    await insertReferenceData(db);
    return { db, close: () => client.close() };
  }

  const name = `openstudy_test_${randomUUID().replaceAll('-', '')}`;
  const admin = async (statement: string) => {
    const client = new pg.Client({ connectionString: server });
    await client.connect();
    await client.query(statement).finally(() => client.end());
  };
  await admin(`create database ${name}`);
  const url = new URL(server);
  url.pathname = `/${name}`;
  await migrateDatabase(url.href);
  const connection = connect(url.href);
  return {
    db: connection.db,
    close: async () => {
      await connection.close();
      await admin(`drop database ${name}`);
    },
  };
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export async function createTestApi(options: Partial<AppOptions['config']> = {}) {
  const { db, close } = await createTestDatabase();
  const logs: string[] = [];
  const app = await buildApp({
    db,
    config: {
      logLevel: 'info',
      rateLimitMax: 100_000,
      corsOrigins: [],
      trustedProxies: 0,
      ...options,
    },
    today: () => TODAY,
    logStream: { write: (line) => void logs.push(line) },
  });

  /** Sends requests as a new account. */
  async function signUp() {
    const { key, userId } = await createUser(db, null);
    const as = (apiKey: string) => async (method: Method, url: string, payload?: object) => {
      const response = await app.inject({
        method,
        url,
        payload,
        headers: { authorization: `Bearer ${apiKey}` },
      });
      return {
        status: response.statusCode,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        body: (response.body ? response.json() : null) as any,
        headers: response.headers,
      };
    };
    const send = as(key);
    const createStudent = async () =>
      (await send('POST', '/v1/students', {})).body.data.id as string;
    return { key, userId, as, send, createStudent };
  }

  return {
    app,
    db,
    logs,
    signUp,
    close: async () => {
      await app.close();
      await close();
    },
  };
}

export const RESULT = {
  subject: 'Chemistry',
  topic: 'Energetics',
  score: 87,
  maximumScore: 100,
  assessedAt: '2026-06-22',
};
