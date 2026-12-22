import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { buildApp } from './app.js';
import { createUser } from './auth.js';
import { loadConfig } from './config.js';
import { connect, migrateDatabase, type Database } from './db/client.js';
import { safeErrorDetails } from './errors.js';
import { seedDatabase } from './seed.js';

const USAGE = `Usage: openstudy-api <command>

  migrate                      Create or update the database tables
  create-user [--label <text>] Create an account and print its first API key
  seed                         Create an account with synthetic sample data
  openapi <path>               Write the OpenAPI document to a file`;

async function withDatabase<T>(work: (db: Database) => Promise<T>): Promise<T> {
  const { db, close } = connect(loadConfig(process.env).databaseUrl);
  try {
    return await work(db);
  } finally {
    await close();
  }
}

async function run(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { label: { type: 'string' } },
  });
  const [command, argument] = positionals;

  switch (command) {
    case 'migrate':
      await migrateDatabase(loadConfig(process.env).databaseUrl);
      console.log('The database is up to date.');
      return;
    case 'create-user': {
      const { userId, key } = await withDatabase((db) => createUser(db, values.label ?? null));
      console.log(
        `User:    ${userId}\nAPI key: ${key}\n\nStore the key now. It cannot be shown again.`,
      );
      return;
    }
    case 'seed': {
      const today = new Date().toISOString().slice(0, 10);
      const { studentId, key } = await withDatabase((db) => seedDatabase(db, today));
      console.log(`Student: ${studentId}\nAPI key: ${key}\n\nAll records are synthetic.`);
      return;
    }
    case 'openapi': {
      if (!argument) break;
      // Building the document runs no queries, so no database is needed.
      const { db, close } = connect('postgres://unused');
      const app = await buildApp({
        db,
        config: { logLevel: 'silent', rateLimitMax: 1, corsOrigins: [], trustedProxies: 0 },
      });
      await app.ready();
      await mkdir(dirname(argument), { recursive: true });
      await writeFile(argument, `${JSON.stringify(app.swagger(), null, 2)}\n`);
      await app.close();
      await close();
      console.log(`Wrote ${argument}.`);
      return;
    }
  }
  console.error(USAGE);
  process.exitCode = 1;
}

run().catch((error: unknown) => {
  const isConfiguration = error instanceof Error && error.message.startsWith('Invalid config');
  // Database errors can quote records, so only their code is shown.
  console.error(isConfiguration ? error.message : 'The command failed.');
  if (!isConfiguration) console.error(safeErrorDetails(error));
  process.exitCode = 1;
});
