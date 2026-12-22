import {
  analyticsSettingsSchema,
  nameSchema,
  revisionSettingsSchema,
} from '@openstudy/schemas';
import { resolveAnalyticsConfig } from '@openstudy/analytics';
import { resolveRevisionConfig } from '@openstudy/revision';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createApiKey } from '../auth.js';
import { readSettings } from '../context.js';
import { apiKeys, userSettings, users } from '../db/schema.js';
import { HttpError, notFound } from '../errors.js';
import { type App, type RouteContext, envelope, errors, idParams, noContent } from '../http.js';

const apiKeySchema = z.object({
  id: z.uuid(),
  label: z.string().nullable(),
  hint: z.string().describe('First characters of the key'),
  scope: z.enum(['read', 'write']),
  expiresAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

const settingsSchema = z.object({
  analytics: analyticsSettingsSchema,
  revision: revisionSettingsSchema,
});

function presentKey(row: typeof apiKeys.$inferSelect) {
  return {
    id: row.id,
    label: row.label,
    hint: row.hint,
    scope: row.scope,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function accountRoutes(app: App, { db }: RouteContext): void {
  const tags = ['Account'];

  app.get(
    '/api-keys',
    {
      schema: {
        tags,
        summary: 'List your API keys',
        response: { 200: envelope(z.array(apiKeySchema)), ...errors(401) },
      },
    },
    async (request) => {
      const rows = await db
        .select()
        .from(apiKeys)
        .where(eq(apiKeys.userId, request.identity.userId))
        .orderBy(asc(apiKeys.createdAt), asc(apiKeys.id));
      return { data: rows.map(presentKey) };
    },
  );

  app.post(
    '/api-keys',
    {
      schema: {
        tags,
        summary: 'Create an API key',
        description: 'The key is returned once and cannot be retrieved again.',
        body: z.strictObject({
          label: nameSchema.optional(),
          scope: z.enum(['read', 'write']),
          expiresAt: z.iso.datetime({ offset: true }).optional(),
        }),
        response: {
          201: envelope(apiKeySchema.extend({ key: z.string() })),
          ...errors(400, 401, 403),
        },
      },
    },
    async (request, reply) => {
      const { label, scope, expiresAt } = request.body;
      const { key, row } = await createApiKey(db, {
        userId: request.identity.userId,
        label,
        scope,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      });
      return reply.code(201).send({ data: { ...presentKey(row), key } });
    },
  );

  app.delete(
    '/api-keys/:id',
    {
      schema: {
        tags,
        summary: 'Revoke an API key',
        params: idParams,
        response: { 204: noContent, ...errors(401, 403, 404, 409) },
      },
    },
    async (request, reply) => {
      const { userId, keyId } = request.identity;
      if (request.params.id === keyId) {
        throw new HttpError(409, 'key_in_use', 'A key cannot revoke itself. Use another key.');
      }
      const deleted = await db
        .delete(apiKeys)
        .where(and(eq(apiKeys.id, request.params.id), eq(apiKeys.userId, userId)))
        .returning({ id: apiKeys.id });
      if (deleted.length === 0) throw notFound('API key');
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/settings',
    {
      schema: {
        tags,
        summary: 'Get analytics and revision settings',
        description: 'Only settings that differ from the defaults are returned.',
        response: { 200: envelope(settingsSchema), ...errors(401) },
      },
    },
    async (request) => ({ data: await readSettings(db, request.identity.userId) }),
  );

  app.put(
    '/settings',
    {
      schema: {
        tags,
        summary: 'Replace analytics and revision settings',
        description: 'Applies to all of your students. Anything left out returns to its default.',
        body: settingsSchema.partial().strict(),
        response: { 200: envelope(settingsSchema), ...errors(400, 401, 403) },
      },
    },
    async (request) => {
      const { analytics = {}, revision = {} } = request.body;
      try {
        resolveAnalyticsConfig(analytics);
        resolveRevisionConfig(revision);
      } catch (error) {
        throw new HttpError(400, 'validation_failed', (error as Error).message);
      }
      const values = { analytics, revision, updatedAt: new Date() };
      await db
        .insert(userSettings)
        .values({ userId: request.identity.userId, ...values })
        .onConflictDoUpdate({ target: userSettings.userId, set: values });
      return { data: { analytics, revision } };
    },
  );

  app.delete(
    '/account',
    {
      schema: {
        tags,
        summary: 'Erase your account and all of its students',
        description:
          'Irreversible. Send `?confirm=erase-everything` to show that this is intended.',
        querystring: z.object({ confirm: z.literal('erase-everything') }),
        response: { 204: noContent, ...errors(400, 401, 403) },
      },
    },
    async (request, reply) => {
      await db.delete(users).where(eq(users.id, request.identity.userId));
      return reply.code(204).send(null);
    },
  );
}

