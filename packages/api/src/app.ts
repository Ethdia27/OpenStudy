import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyServerOptions } from 'fastify';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAuthentication } from './auth.js';
import type { Config } from './config.js';
import { StudentAccess } from './context.js';
import type { Database } from './db/client.js';
import { registerErrorHandling } from './errors.js';
import type { App } from './http.js';
import { removeUnusedComponents } from './openapi.js';
import { accountRoutes } from './routes/account.js';
import { assessmentRoutes } from './routes/assessments.js';
import { revisionRoutes } from './routes/revision.js';
import { studentRoutes } from './routes/students.js';

export interface AppOptions {
  db: Database;
  config: Pick<Config, 'logLevel' | 'rateLimitMax' | 'corsOrigins' | 'trustedProxies'>;
  /** Fixes "today", for tests. */
  today?: () => string;
  /** Receives log lines instead of standard output, for tests. */
  logStream?: { write(line: string): void };
}

export async function buildApp(options: AppOptions): Promise<App> {
  const { db, config } = options;
  const app: App = Fastify({
    logger: loggerOptions(config.logLevel, options.logStream),
    genReqId: () => randomUUID(),
    // Trust only the proxies nearest to us; further addresses can be forged.
    trustProxy: (_address, hop) => hop < config.trustedProxies,
    bodyLimit: 1024 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  await app.register(helmet, {
    // The interactive documentation sets its own, stricter hashes.
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
  });
  await app.register(cors, {
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(rateLimit, { max: config.rateLimitMax, timeWindow: '1 minute' });
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'OpenStudy API',
        version: '0.1.0',
        description:
          'Store assessment results and get explainable analytics and revision plans. Successful responses have the shape `{ "data": … }`; errors have the shape `{ "error": { "code", "message", "requestId" } }`.',
        license: { name: 'MIT', identifier: 'MIT' },
      },
      components: { securitySchemes: { apiKey: { type: 'http', scheme: 'bearer' } } },
    },
    transform: jsonSchemaTransform,
    transformObject: (document) => removeUnusedComponents(jsonSchemaTransformObject(document)),
  });
  await app.register(swaggerUi, { routePrefix: '/docs', staticCSP: true });

  // Student data must never be kept by browsers or shared caches.
  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/v1/')) void reply.header('cache-control', 'no-store');
  });

  app.get('/openapi.json', { schema: { hide: true } }, () => app.swagger());

  const statusSchema = z.object({ status: z.enum(['ok', 'unavailable']) });
  app.get(
    '/health',
    {
      schema: {
        tags: ['Service'],
        summary: 'Check that the service is running',
        response: { 200: statusSchema },
      },
    },
    () => ({ status: 'ok' as const }),
  );
  app.get(
    '/ready',
    {
      schema: {
        tags: ['Service'],
        summary: 'Check that the service can reach its database',
        response: { 200: statusSchema, 503: statusSchema },
      },
    },
    async (_request, reply) => {
      try {
        await db.execute(sql`select 1`);
        return { status: 'ok' as const };
      } catch {
        return reply.code(503).send({ status: 'unavailable' as const });
      }
    },
  );

  await app.register(
    (instance, _options, done) => {
      const v1 = instance.withTypeProvider<ZodTypeProvider>();
      requireAuthentication(v1, db);
      v1.addHook('onRoute', (route) => {
        route.schema = { ...route.schema, security: [{ apiKey: [] }] };
      });
      const context = { db, access: new StudentAccess(db, options.today ?? utcToday) };
      accountRoutes(v1, context);
      studentRoutes(v1, context);
      assessmentRoutes(v1, context);
      revisionRoutes(v1, context);
      done();
    },
    { prefix: '/v1' },
  );

  return app;
}

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Logs the route rather than the URL, whose query can name subjects and topics.
 * Request and response bodies and headers are never logged.
 */
function loggerOptions(
  level: Config['logLevel'],
  stream: AppOptions['logStream'],
): FastifyServerOptions['logger'] {
  return {
    level,
    ...(stream && { stream }),
    serializers: {
      req: (request) => ({ method: request.method, route: request.routeOptions?.url }),
      res: (reply) => ({ statusCode: reply.statusCode }),
      err: () => ({ type: 'Error', message: '[hidden]', stack: '' }),
    },
  };
}
