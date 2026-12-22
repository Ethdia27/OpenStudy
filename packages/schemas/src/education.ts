import { z } from 'zod';
import { idSchema, nameSchema } from './primitives.js';

export const qualificationSchema = z.strictObject({
  /** Stable machine-readable code, e.g. `a-level`. */
  code: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be lowercase words joined by hyphens'),
  name: nameSchema,
  /** Education system the qualification belongs to, e.g. `England` or `International`. */
  system: nameSchema,
});
export type Qualification = z.infer<typeof qualificationSchema>;

export const examBoardSchema = z.strictObject({
  code: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be lowercase words joined by hyphens'),
  name: nameSchema,
  /** Codes of the qualifications this board awards. */
  qualifications: z.array(z.string()),
});
export type ExamBoard = z.infer<typeof examBoardSchema>;

/**
 * Well-known qualifications. This is reference data for pickers and seeds, not a
 * whitelist: assessments accept any qualification or exam board name.
 */
export const QUALIFICATIONS: readonly Qualification[] = [
  { code: 'gcse', name: 'GCSE', system: 'England, Wales and Northern Ireland' },
  { code: 'igcse', name: 'International GCSE', system: 'International' },
  { code: 'as-level', name: 'AS level', system: 'England, Wales and Northern Ireland' },
  { code: 'a-level', name: 'A-level', system: 'England, Wales and Northern Ireland' },
  { code: 'international-a-level', name: 'International A-level', system: 'International' },
  { code: 'ib-diploma', name: 'IB Diploma Programme', system: 'International' },
  { code: 'ib-myp', name: 'IB Middle Years Programme', system: 'International' },
  { code: 'undergraduate', name: 'Undergraduate degree', system: 'University' },
  { code: 'postgraduate', name: 'Postgraduate degree', system: 'University' },
];

/** Well-known exam boards. Reference data, not a whitelist. */
export const EXAM_BOARDS: readonly ExamBoard[] = [
  { code: 'aqa', name: 'AQA', qualifications: ['gcse', 'as-level', 'a-level'] },
  {
    code: 'cambridge',
    name: 'Cambridge International',
    qualifications: ['igcse', 'international-a-level'],
  },
  { code: 'ccea', name: 'CCEA', qualifications: ['gcse', 'as-level', 'a-level'] },
  {
    code: 'edexcel',
    name: 'Pearson Edexcel',
    qualifications: ['gcse', 'igcse', 'as-level', 'a-level', 'international-a-level'],
  },
  { code: 'ibo', name: 'International Baccalaureate', qualifications: ['ib-diploma', 'ib-myp'] },
  { code: 'ocr', name: 'OCR', qualifications: ['gcse', 'as-level', 'a-level'] },
  {
    code: 'oxfordaqa',
    name: 'OxfordAQA',
    qualifications: ['igcse', 'international-a-level'],
  },
  { code: 'wjec', name: 'WJEC', qualifications: ['gcse', 'as-level', 'a-level'] },
];

/** Finds a qualification by code or display name, ignoring case and punctuation. */
export function findQualification(value: string): Qualification | undefined {
  const wanted = slug(value);
  return QUALIFICATIONS.find((item) => item.code === wanted || slug(item.name) === wanted);
}

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * A student. Deliberately minimal: OpenStudy needs no name, email address or date
 * of birth to do its work. Prefer a pseudonym in `label`.
 */
export const studentSchema = z.strictObject({
  id: idSchema,
  label: nameSchema.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Student = z.infer<typeof studentSchema>;

export const subjectSchema = z.strictObject({
  name: nameSchema,
  topicCount: z.int().nonnegative(),
  assessmentCount: z.int().nonnegative(),
});
export type Subject = z.infer<typeof subjectSchema>;

/** Names one topic within one subject. */
export const topicRefSchema = z.strictObject({ subject: nameSchema, topic: nameSchema });
export type TopicRef = z.infer<typeof topicRefSchema>;

export const topicSchema = z.strictObject({
  subject: nameSchema,
  name: nameSchema,
  assessmentCount: z.int().nonnegative(),
});
export type Topic = z.infer<typeof topicSchema>;
