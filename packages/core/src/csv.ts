import type { Assessment } from '@openstudy/schemas';

export class CsvSyntaxError extends Error {
  constructor(
    readonly row: number,
    message: string,
  ) {
    super(message);
  }
}

export interface CsvRecord {
  /** Line the record starts on, counting from 1. */
  line: number;
  cells: string[];
}

/** Parses RFC 4180 CSV, including quoted commas, quotes and line breaks. */
export function parseCsv(text: string, delimiter: string): CsvRecord[] {
  const source = stripByteOrderMark(text);
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let afterQuotes = false;
  let line = 1;
  let startLine = 1;

  const endCell = () => {
    cells.push(cell);
    cell = '';
    afterQuotes = false;
  };
  const endRecord = () => {
    endCell();
    if (cells.some((value) => value.trim() !== '')) records.push({ line: startLine, cells });
    cells = [];
  };

  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    if (inQuotes) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
        afterQuotes = true;
      } else {
        if (char === '\n') line += 1;
        cell += char;
      }
    } else if (char === delimiter) {
      endCell();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      endRecord();
      line += 1;
      startLine = line;
    } else if (char === '"' && cell.trim() === '' && !afterQuotes) {
      cell = '';
      inQuotes = true;
    } else if (afterQuotes) {
      if (char.trim() !== '') {
        throw new CsvSyntaxError(line, 'There is text after a closing quotation mark.');
      }
    } else {
      cell += char;
    }
  }
  if (inQuotes) throw new CsvSyntaxError(startLine, 'A quotation mark is never closed.');
  if (cell !== '' || cells.length > 0) endRecord();
  return records;
}

/** Picks the separator that appears most in the first line: comma, semicolon or tab. */
export function detectDelimiter(text: string): string {
  const firstLine = stripByteOrderMark(text).split(/\r?\n|\r/, 1)[0] ?? '';
  let best = ',';
  let bestCount = 0;
  for (const delimiter of [',', ';', '\t']) {
    const count = firstLine.split(delimiter).length - 1;
    if (count > bestCount) [best, bestCount] = [delimiter, count];
  }
  return best;
}

function stripByteOrderMark(text: string): string {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

const EXPORT_COLUMNS = [
  'id',
  'subject',
  'title',
  'topic',
  'score',
  'maximumScore',
  'overallScore',
  'overallMaximumScore',
  'assessedAt',
  'assessmentType',
  'examBoard',
  'qualification',
  'topicDifficulty',
  'difficulty',
  'weight',
] as const;

/**
 * Writes assessments as CSV that `previewImport` can read back, with one row per
 * topic. Metadata is not included; use the JSON export for a complete copy.
 */
export function assessmentsToCsv(assessments: readonly Assessment[]): string {
  const rows = assessments.flatMap((assessment) => {
    const topics = assessment.topics.length > 0 ? assessment.topics : [null];
    return topics.map((topic) => [
      assessment.id,
      assessment.subject,
      assessment.title,
      topic?.topic ?? null,
      topic?.score ?? null,
      topic?.maximumScore ?? null,
      assessment.score,
      assessment.maximumScore,
      assessment.assessedAt,
      assessment.assessmentType,
      assessment.examBoard,
      assessment.qualification,
      topic?.difficulty ?? null,
      assessment.difficulty,
      assessment.weight,
    ]);
  });
  return (
    [EXPORT_COLUMNS, ...rows].map((row) => row.map(formatCell).join(',')).join('\r\n') + '\r\n'
  );
}

function formatCell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  // A leading =, +, - or @ makes spreadsheets run the cell as a formula. The
  // apostrophe stops that, and the importer removes it again.
  const safe = /^['=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",;\t\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Undoes the apostrophe added by `assessmentsToCsv`. */
export function unescapeFormula(value: string): string {
  return /^'['=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}
