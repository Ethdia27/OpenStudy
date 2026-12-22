import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { buildApp, connect } from '../src/index.js';

it('docs/openapi.json is up to date (run `pnpm openapi` to fix)', async () => {
  const { db, close } = connect('postgres://unused');
  const app = await buildApp({
    db,
    config: { logLevel: 'silent', rateLimitMax: 1, corsOrigins: [], trustedProxies: 0 },
  });
  await app.ready();
  const published: unknown = JSON.parse(await readFile('docs/openapi.json', 'utf8'));
  expect(JSON.parse(JSON.stringify(app.swagger()))).toEqual(published);
  await app.close();
  await close();
});
