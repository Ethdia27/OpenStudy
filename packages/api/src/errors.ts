import { OpenStudyError, ImportError, ValidationError } from '@openstudy/core';
import type { FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { z } from 'zod';

export const errorResponseSchema = z.object({
  error: z.object({
    /** Stable, machine-readable reason. */
    code: z.string(),
    message: z.string(),
    /** Individual problems, for validation and import errors. */
    details: z
      .array(
        z.object({
          path: z.string(),
          message: z.string(),
          row: z.number().optional(),
        }),
      )
      .optional(),
    requestId: z.string(),
  }),
});
type ErrorBody = z.infer<typeof errorResponseSchema>['error'];

/** An error with a message that is safe to show to the caller. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what: string) =>
  new HttpError(404, 'not_found', `There is no ${what} with this ID.`);

const STATUS_BY_CODE: Record<OpenStudyError['code'], number> = {
  validation_failed: 400,
  duplicate_assessment: 409,
  not_found: 404,
  import_failed: 422,
  storage_failed: 500,
};

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({
      error: { code: 'not_found', message: 'There is no such endpoint.', requestId: request.id },
    }),
  );

  app.setErrorHandler((error, request, reply) => {
    const { status, body } = describe(error);
    if (status >= 500) request.log.error(safeErrorDetails(error), 'request failed');
    return reply.code(status).send({ error: { ...body, requestId: request.id } });
  });
}

function describe(error: unknown): { status: number; body: Omit<ErrorBody, 'requestId'> } {
  if (hasZodFastifySchemaValidationErrors(error)) {
    return {
      status: 400,
      body: {
        code: 'validation_failed',
        message: 'The request is invalid.',
        details: error.validation.map((issue) => ({
          path: issue.instancePath.slice(1).replaceAll('/', '.'),
          message: issue.message ?? 'is invalid',
        })),
      },
    };
  }
  if (error instanceof OpenStudyError && STATUS_BY_CODE[error.code] < 500) {
    const details =
      error instanceof ValidationError
        ? error.issues.map(({ path, message }) => ({ path, message }))
        : error instanceof ImportError
          ? error.errors.map(({ field, message, row }) => ({ path: field ?? '', message, row }))
          : undefined;
    return {
      status: STATUS_BY_CODE[error.code],
      body: { code: error.code, message: error.message, details },
    };
  }
  if (error instanceof HttpError) {
    return { status: error.statusCode, body: { code: error.code, message: error.message } };
  }
  // Errors raised by Fastify itself: malformed JSON, oversized bodies and so on.
  const { statusCode, message } = error as { statusCode?: number; message?: string };
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
    return {
      status: statusCode,
      body: {
        code: statusCode === 429 ? 'rate_limited' : 'bad_request',
        message: message ?? 'The request could not be processed.',
      },
    };
  }
  return {
    status: 500,
    body: { code: 'internal_error', message: 'Something went wrong. Please try again.' },
  };
}

/**
 * What may be logged about an unexpected error. Messages are left out because
 * database errors quote query parameters, which include students' marks.
 */
export function safeErrorDetails(error: unknown) {
  if (!(error instanceof Error)) return { errorName: typeof error };
  const cause = error.cause as { code?: unknown } | undefined;
  const code = (error as { code?: unknown }).code ?? cause?.code;
  return {
    errorName: error.name,
    errorCode: typeof code === 'string' ? code : undefined,
    location: error.stack
      ?.split('\n')
      .filter((line) => /^\s+at /.test(line))
      .slice(0, 10)
      .map((line) => line.trim()),
  };
}
