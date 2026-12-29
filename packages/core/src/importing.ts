import type { Assessment, AssessmentInput } from '@openstudy/schemas';
import {
  ASSESSMENT_TYPES,
  assessmentInputSchema,
  createId,
  normaliseAssessment,
} from '@openstudy/schemas';
import { CsvSyntaxError, detectDelimiter, parseCsv, unescapeFormula } from './csv.js';
import type { ImportRowError, ValidationIssue } from './errors.js';
import { ImportError, toIssues } from './errors.js';
import { fingerprintAssessment } from './fingerprint.js';

export type ImportFormat = 'csv' | 'json';

export interface ImportOptions {
  /** Detected from the content if omitted. */
  format?: ImportFormat;
  /**
   * How to read dates such as 03/04/2026. Without this only ISO 8601 dates are
   * accepted, because guessing the order would silently corrupt data.
   */
  dateFormat?: 'iso' | 'dmy' | 'mdy';
  /** Rewrites IDs found in the file, for storage that needs a particular format. */
  mapId?: (id: string) => string;
}

export interface ImportEntry {
  /** Rows of the file this assessment came from. */
  rows: number[];
  status: 'new' | 'duplicate';
  /** For duplicates: whether it matches saved data or an earlier entry in the file. */
  duplicateOf: 'saved' | 'file' | null;
  assessment: Assessment;
}

export interface ImportPreview {
  format: ImportFormat;
  entries: ImportEntry[];
  errors: ImportRowError[];
  /** CSV columns that were not recognised and will not be imported. */
  ignoredColumns: string[];
  summary: { new: number; duplicates: number; errors: number };
}

const MAXIMUM_CHARACTERS = 10_000_000;
const MAXIMUM_ROWS = 20_000;

interface Candidate {
  rows: number[];
  input: unknown;
}

interface ParsedFile {
  candidates: Candidate[];
  errors: ImportRowError[];
  ignoredColumns: string[];
}

/**
 * Reads a file and reports exactly what importing it would do. Nothing is saved.
 * Throws an `ImportError` only if the file as a whole cannot be read.
 */
export function buildImportPreview(
  text: string,
  studentId: string,
  existing: readonly Assessment[],
  options: ImportOptions = {},
): ImportPreview {
  if (text.length > MAXIMUM_CHARACTERS) {
    throw new ImportError('The file is too large. Split it into files under 10 MB.');
  }
  if (text.trim() === '') throw new ImportError('The file is empty.');

  const format = options.format ?? (/^\uFEFF?\s*[[{]/.test(text) ? 'json' : 'csv');
  const file = format === 'json' ? parseJsonFile(text) : parseCsvFile(text, options);
  const errors = [...file.errors];

  const savedIds = new Set(existing.map((assessment) => assessment.id));
  const savedFingerprints = new Set(existing.map(fingerprintAssessment));
  const fileIds = new Set<string>();
  const fileFingerprints = new Set<string>();
  const entries: ImportEntry[] = [];

  for (const { rows, input } of file.candidates) {
    const result = assessmentInputSchema.safeParse(input);
    if (!result.success) {
      for (const issue of toIssues(result.error)) {
        errors.push(locateIssue(issue, rows, format));
      }
      continue;
    }
    const { id } = result.data;
    const assessment = normaliseAssessment(result.data, {
      id: id === undefined ? createId() : (options.mapId?.(id) ?? id),
      // The file never decides whose record it is.
      studentId,
    });
    const fingerprint = fingerprintAssessment(assessment);
    const duplicateOf =
      savedIds.has(assessment.id) || savedFingerprints.has(fingerprint)
        ? 'saved'
        : fileIds.has(assessment.id) || fileFingerprints.has(fingerprint)
          ? 'file'
          : null;
    fileIds.add(assessment.id);
    fileFingerprints.add(fingerprint);
    entries.push({ rows, status: duplicateOf ? 'duplicate' : 'new', duplicateOf, assessment });
  }

  errors.sort((a, b) => a.row - b.row);
  const duplicates = entries.filter((entry) => entry.status === 'duplicate').length;
  return {
    format,
    entries,
    errors,
    ignoredColumns: file.ignoredColumns,
    summary: { new: entries.length - duplicates, duplicates, errors: errors.length },
  };
}

/** Points at the CSV row a topic came from; JSON issues keep their full path. */
function locateIssue(issue: ValidationIssue, rows: number[], format: ImportFormat): ImportRowError {
  const topicIssue = format === 'csv' ? /^topics\.(\d+)\.(\w+)$/.exec(issue.path) : null;
  return {
    row: rows[topicIssue ? Number(topicIssue[1]) : 0]!,
    field: topicIssue?.[2] ?? (issue.path || null),
    message: issue.message,
  };
}

function parseJsonFile(text: string): ParsedFile {
  let content: unknown;
  try {
    content = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    // JSON.parse quotes the input in its message, which could be student data.
    throw new ImportError('The file is not valid JSON.');
  }
  const list = Array.isArray(content)
    ? content
    : (content as { assessments?: unknown } | null)?.assessments;
  if (!Array.isArray(list)) {
    throw new ImportError(
      'Expected a list of assessments, or an object with an "assessments" list.',
    );
  }
  checkRowCount(list.length);
  return {
    candidates: list.map((input: unknown, index) => ({ rows: [index + 1], input })),
    errors: [],
    ignoredColumns: [],
  };
}

function checkRowCount(count: number): void {
  if (count > MAXIMUM_ROWS) {
    throw new ImportError(`The file has more than ${MAXIMUM_ROWS} rows. Split it up.`);
  }
}

/** Accepted column names, compared without case, spaces or punctuation. */
const COLUMN_NAMES = {
  id: ['id', 'assessmentid'],
  subject: ['subject', 'course'],
  title: ['title', 'name', 'assessment', 'assessmentname', 'paper'],
  topic: ['topic', 'unit'],
  score: ['score', 'mark', 'marks', 'pointsearned', 'marksobtained'],
  maximumScore: [
    'maximumscore',
    'maxscore',
    'maximum',
    'max',
    'maxmarks',
    'outof',
    'total',
    'pointspossible',
    'maximummarks',
  ],
  overallScore: ['overallscore', 'overallmark', 'overallmarks'],
  overallMaximumScore: ['overallmaximumscore', 'overallmaxscore', 'overallmaximum', 'overallmax'],
  assessedAt: ['assessedat', 'date', 'assessmentdate', 'testdate', 'examdate'],
  assessmentType: ['assessmenttype', 'type'],
  examBoard: ['examboard', 'board'],
  qualification: ['qualification', 'level'],
  topicDifficulty: ['topicdifficulty'],
  difficulty: ['difficulty'],
  weight: ['weight', 'weighting'],
} as const;
type Field = keyof typeof COLUMN_NAMES;

const FIELD_BY_COLUMN = new Map<string, Field>(
  Object.entries(COLUMN_NAMES).flatMap(([field, names]) =>
    names.map((name) => [name, field as Field] as const),
  ),
);

const NO_RESULT = new Set(['', '-', 'absent', 'abs', 'n/a', 'na']);

type Row = { line: number } & Record<Field, string>;

/** Thrown for a problem in one cell; collected rather than shown one at a time. */
class CellError extends Error {
  constructor(
    readonly field: Field,
    message: string,
  ) {
    super(message);
  }
}

function parseCsvFile(text: string, options: ImportOptions): ParsedFile {
  let records;
  try {
    records = parseCsv(text, detectDelimiter(text));
  } catch (error) {
    if (!(error instanceof CsvSyntaxError)) throw error;
    throw new ImportError(`The CSV file is malformed at row ${error.row}. ${error.message}`, [
      { row: error.row, field: null, message: error.message },
    ]);
  }
  const [header, ...body] = records;
  if (!header || body.length === 0) throw new ImportError('The file has no rows after its header.');
  checkRowCount(body.length);

  const columns = header.cells.map((name) =>
    FIELD_BY_COLUMN.get(name.toLowerCase().replace(/[^a-z]/g, '')),
  );
  const ignoredColumns = header.cells.filter((name, index) => !columns[index] && name.trim());
  const repeated = columns.find((field, index) => field && columns.indexOf(field) !== index);
  if (repeated) throw new ImportError(`More than one column maps to "${repeated}".`);
  const has = (field: Field) => columns.includes(field);
  const missing = [
    has('subject') || 'subject',
    has('assessedAt') || 'date',
    has('score') || has('overallScore') || 'score',
    has('maximumScore') || has('overallMaximumScore') || 'maximumScore',
  ].filter((name) => name !== true);
  if (missing.length > 0) {
    throw new ImportError(
      `The header row is missing: ${missing.join(', ')}. The first row must name the columns.`,
    );
  }

  const errors: ImportRowError[] = [];
  const groups = new Map<string, Row[]>();
  for (const { line, cells } of body) {
    if (cells.length > columns.length) {
      errors.push({
        row: line,
        field: null,
        message: `has ${cells.length} cells but there are ${columns.length} columns`,
      });
      continue;
    }
    const row = { line } as Row;
    for (const field of Object.keys(COLUMN_NAMES) as Field[]) {
      const index = columns.indexOf(field);
      row[field] = unescapeFormula((index === -1 ? '' : (cells[index] ?? '')).trim());
    }
    // Rows sharing an ID are topics of the same assessment.
    const key = row.id ? `id:${row.id}` : `line:${line}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }

  const candidates: Candidate[] = [];
  for (const rows of groups.values()) {
    try {
      candidates.push({ rows: rows.map((row) => row.line), input: readGroup(rows, options) });
    } catch (error) {
      if (!(error instanceof RowError)) throw error;
      errors.push(...error.errors);
    }
  }
  return { candidates, errors, ignoredColumns };
}

class RowError extends Error {
  constructor(readonly errors: ImportRowError[]) {
    super('invalid row');
  }
}

/** Fields that describe the whole assessment, so must match on all of its rows. */
const SHARED_FIELDS: readonly Field[] = [
  'subject',
  'title',
  'overallScore',
  'overallMaximumScore',
  'assessedAt',
  'assessmentType',
  'examBoard',
  'qualification',
  'difficulty',
  'weight',
];

function readGroup(rows: Row[], options: ImportOptions): AssessmentInput {
  const errors: ImportRowError[] = [];
  const attempt = <T>(row: Row, work: () => T): T | undefined => {
    try {
      return work();
    } catch (error) {
      if (!(error instanceof CellError)) throw error;
      errors.push({ row: row.line, field: error.field, message: error.message });
      return undefined;
    }
  };

  const first = rows[0]!;
  for (const row of rows.slice(1)) {
    for (const field of SHARED_FIELDS) {
      if (row[field] !== first[field]) {
        errors.push({
          row: row.line,
          field,
          message: `differs from row ${first.line}, which has the same id`,
        });
      }
    }
    if (!row.topic) {
      errors.push({
        row: row.line,
        field: 'topic',
        message: 'is required when several rows share an id',
      });
    }
  }

  const topics = rows.map((row) => ({
    topic: row.topic,
    score: attempt(row, () => readScore(row, 'score')),
    maximumScore: attempt(row, () => readNumber(row, 'maximumScore')),
    difficulty: attempt(row, () => readNumber(row, 'topicDifficulty')),
  }));
  const overallScore = attempt(first, () => readScore(first, 'overallScore'));
  const overallMaximum = attempt(first, () => readNumber(first, 'overallMaximumScore'));
  const shared = {
    assessedAt: attempt(first, () => readDate(first, options.dateFormat ?? 'iso')),
    assessmentType: attempt(first, () => readType(first)),
    difficulty: attempt(first, () => readNumber(first, 'difficulty')),
    weight: attempt(first, () => readNumber(first, 'weight')),
  };

  const hasOverall = first.overallMaximumScore !== '';
  if (!hasOverall) {
    for (const row of rows) {
      if (row.maximumScore === '') {
        errors.push({ row: row.line, field: 'maximumScore', message: 'is required' });
      }
    }
  }
  if (!first.subject) errors.push({ row: first.line, field: 'subject', message: 'is required' });
  if (errors.length > 0) throw new RowError(errors);

  // Without overall columns, the assessment is the sum of its topic rows. One
  // missing topic result makes the overall result unknown, not lower.
  const score = hasOverall
    ? overallScore!
    : topics.some((topic) => topic.score === null)
      ? null
      : topics.reduce((sum, topic) => sum + topic.score!, 0);
  const maximumScore = hasOverall
    ? overallMaximum!
    : topics.reduce((sum, topic) => sum + topic.maximumScore!, 0);

  return {
    id: first.id || undefined,
    subject: first.subject,
    title: first.title || null,
    topics: !first.topic
      ? []
      : rows.length === 1 && !hasOverall
        ? // The row's marks are the overall marks, so give them once.
          [{ topic: first.topic, difficulty: topics[0]!.difficulty }]
        : topics,
    score,
    maximumScore,
    assessedAt: shared.assessedAt!,
    assessmentType: shared.assessmentType,
    examBoard: first.examBoard || null,
    qualification: first.qualification || null,
    difficulty: shared.difficulty,
    weight: shared.weight,
  };
}

function readNumber(row: Row, field: Field): number | null {
  const value = row[field];
  if (value === '') return null;
  if (!/^-?\d+(\.\d+)?$/.test(value)) {
    throw new CellError(field, 'must be a plain number such as 42 or 42.5');
  }
  return Number(value);
}

function readScore(row: Row, field: Field): number | null {
  return NO_RESULT.has(row[field].toLowerCase()) ? null : readNumber(row, field);
}

function readType(row: Row) {
  if (row.assessmentType === '') return null;
  const wanted = row.assessmentType.toLowerCase().replace(/[\s-]+/g, '_');
  const type = ASSESSMENT_TYPES.find((name) => name === wanted);
  if (!type) {
    throw new CellError('assessmentType', `must be one of: ${ASSESSMENT_TYPES.join(', ')}`);
  }
  return type;
}

function readDate(row: Row, format: 'iso' | 'dmy' | 'mdy'): string {
  const value = row.assessedAt;
  if (value === '') throw new CellError('assessedAt', 'is required');
  const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (!parts) return value; // ISO 8601 is checked by the schema.
  if (format === 'iso') {
    throw new CellError(
      'assessedAt',
      'is ambiguous; use ISO 8601 (2026-06-22) or choose a date format',
    );
  }
  const [, first, second, year] = parts as unknown as [string, string, string, string];
  const [day, month] = format === 'dmy' ? [first, second] : [second, first];
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}
