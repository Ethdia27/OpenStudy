import type { FastifyInstance, FastifyBaseLogger, RawServerDefault } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { calendarDaySchema } from '@openstudy/schemas';
import { z } from 'zod';
import type { StudentAccess } from './context.js';
import type { Database } from './db/client.js';
import { errorResponseSchema } from './errors.js';

export type App = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse,
  FastifyBaseLogger,
  ZodTypeProvider
>;

export interface RouteContext {
  db: Database;
  access: StudentAccess;
}

/** Every successful response has the shape `{ data }`. */
export const envelope = <T extends z.ZodType>(data: T) => z.object({ data });

export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({
    data: z.array(item),
    meta: z.object({ total: z.int(), limit: z.int(), offset: z.int() }),
  });

export const idParams = z.object({ id: z.uuid() });
export const asOfQuery = z.object({
  asOf: calendarDaySchema
    .optional()
    .describe('Analyse the data as it stood on this day. Defaults to today (UTC).'),
});
export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Error responses to document alongside a route's own responses. */
export const errors = <Code extends number>(...codes: Code[]) =>
  Object.fromEntries(codes.map((code) => [code, errorResponseSchema])) as Record<
    Code,
    typeof errorResponseSchema
  >;

export const noContent = z.null().describe('No content');
