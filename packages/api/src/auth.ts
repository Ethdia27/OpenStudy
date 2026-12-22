import { createId } from '@openstudy/schemas';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import type { Database } from './db/client.js';
import { apiKeys, users } from './db/schema.js';
import { HttpError } from './errors.js';

export type KeyScope = 'read' | 'write';

export interface Identity {
  userId: string;
  keyId: string;
  scope: KeyScope;
}

declare module 'fastify' {
  interface FastifyRequest {
    identity: Identity;
  }
}

/**
 * Keys carry 256 bits of randomness, so a plain SHA-256 is enough to store them
 * safely; slow password hashes exist to protect secrets that can be guessed.
 */
function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export interface NewKey {
  userId: string;
  scope: KeyScope;
  label?: string | null;
  expiresAt?: Date | null;
}

/** Creates a key. The full value is only available here and cannot be recovered. */
export async function createApiKey(db: Database, options: NewKey) {
  const key = `ostudy_${randomBytes(32).toString('base64url')}`;
  const [row] = await db
    .insert(apiKeys)
    .values({
      id: createId(),
      userId: options.userId,
      label: options.label ?? null,
      scope: options.scope,
      hash: hashKey(key),
      hint: key.slice(0, 12),
      expiresAt: options.expiresAt ?? null,
    })
    .returning();
  return { key, row: row! };
}

/** Creates an account together with its first key. */
export async function createUser(db: Database, label: string | null) {
  const userId = createId();
  return db.transaction(async (tx) => {
    await tx.insert(users).values({ id: userId, label });
    const { key } = await createApiKey(tx, { userId, scope: 'write', label: 'Initial key' });
    return { userId, key };
  });
}

/** Requires a valid API key on every route registered on `app`. */
export function requireAuthentication(app: FastifyInstance, db: Database): void {
  app.decorateRequest('identity');
  // preParsing runs after the rate limiter, so failed attempts are limited too, and
  // before the body is read, so strangers cannot make the server parse anything.
  app.addHook('preParsing', async (request, reply) => {
    const [, key] = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '') ?? [];
    const [row] = key
      ? await db
          .select({
            keyId: apiKeys.id,
            userId: apiKeys.userId,
            scope: apiKeys.scope,
            expiresAt: apiKeys.expiresAt,
          })
          .from(apiKeys)
          .where(eq(apiKeys.hash, hashKey(key)))
      : [];
    if (!row || (row.expiresAt !== null && row.expiresAt <= new Date())) {
      void reply.header('www-authenticate', 'Bearer');
      throw new HttpError(
        401,
        'unauthenticated',
        'Send a valid API key in the Authorization header: Bearer <key>.',
      );
    }
    if (row.scope === 'read' && request.method !== 'GET' && request.method !== 'HEAD') {
      throw new HttpError(403, 'forbidden', 'This API key is read-only.');
    }
    request.identity = { userId: row.userId, keyId: row.keyId, scope: row.scope };
  });
}
