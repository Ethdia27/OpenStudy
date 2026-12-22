import type { z } from 'zod';

export interface ValidationIssue {
  /** Dotted path to the invalid field, e.g. `topics.0.score`. Empty for the whole value. */
  path: string;
  message: string;
}

export type OpenStudyErrorCode =
  | 'validation_failed'
  | 'duplicate_assessment'
  | 'not_found'
  | 'import_failed'
  | 'storage_failed';

/** Base class of every error the engine throws on purpose. */
export class OpenStudyError extends Error {
  override readonly name: string = 'OpenStudyError';
  constructor(
    readonly code: OpenStudyErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export class ValidationError extends OpenStudyError {
  override readonly name = 'ValidationError';
  constructor(
    what: string,
    readonly issues: readonly ValidationIssue[],
  ) {
    const details = issues.map(({ path, message }) => (path ? `${path}: ${message}` : message));
    super('validation_failed', `Invalid ${what}. ${details.join('; ')}`);
  }
}

export class DuplicateAssessmentError extends OpenStudyError {
  override readonly name = 'DuplicateAssessmentError';
  constructor(
    message = 'This assessment has already been recorded. Pass { onDuplicate: "allow" } to record it again, or "skip" to ignore it.',
  ) {
    super('duplicate_assessment', message);
  }
}

export class NotFoundError extends OpenStudyError {
  override readonly name = 'NotFoundError';
  constructor(message: string) {
    super('not_found', message);
  }
}

export interface ImportRowError {
  /** Line in the file for CSV (the header is row 1), position in the list for JSON. */
  row: number;
  /** The column or property at fault, or null if the whole row is. */
  field: string | null;
  message: string;
}

export class ImportError extends OpenStudyError {
  override readonly name = 'ImportError';
  constructor(
    message: string,
    readonly errors: readonly ImportRowError[] = [],
  ) {
    super('import_failed', message);
  }
}

export function toIssues(error: z.core.$ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
}

/** Parses with a schema, throwing a ValidationError that names what was invalid. */
export function parse<S extends z.ZodType>(schema: S, value: unknown, what: string): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new ValidationError(what, toIssues(result.error));
  return result.data;
}
