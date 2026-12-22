import { z } from 'zod';
import { calendarDaySchema, idSchema, isoDateSchema, nameKey, nameSchema } from './primitives.js';

export const ASSESSMENT_TYPES = [
  'exam',
  'mock',
  'past_paper',
  'test',
  'quiz',
  'homework',
  'essay',
  'coursework',
  'practical',
  'other',
] as const;
export const assessmentTypeSchema = z.enum(ASSESSMENT_TYPES);
export type AssessmentType = z.infer<typeof assessmentTypeSchema>;

/** Marks beyond this are almost certainly a data error, and guard against overflow. */
const MAX_MARKS = 1_000_000;

const scoreSchema = z.number().min(0, 'must not be negative').max(MAX_MARKS);
const maximumScoreSchema = z.number().positive('must be greater than zero').max(MAX_MARKS);

/** 1 (much easier than usual) to 5 (much harder than usual); 3 is typical. */
export const difficultySchema = z.number().min(1).max(5);

export const metadataSchema = z
  .record(
    z.string().min(1).max(100),
    z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]),
  )
  .refine((value) => Object.keys(value).length <= 50, 'must have at most 50 entries');

/**
 * What one assessment says about one topic.
 *
 * - Both marks present: the topic was marked separately ("direct" evidence).
 * - `score` null, `maximumScore` present: the topic was assessed but has no result.
 * - Both null: the topic was covered but not marked separately. Analytics then use
 *   the marks not claimed by other topics, at a reduced weight ("inferred" evidence).
 */
export const topicResultSchema = z.strictObject({
  topic: nameSchema,
  score: scoreSchema.nullable(),
  maximumScore: maximumScoreSchema.nullable(),
  difficulty: difficultySchema.nullable(),
});
export type TopicResult = z.infer<typeof topicResultSchema>;

/** A stored, normalised assessment. Every field is always present. */
export const assessmentSchema = z.strictObject({
  id: idSchema,
  studentId: idSchema,
  subject: nameSchema,
  title: nameSchema.nullable(),
  /** Overall marks. Null means there is no result, which is never treated as zero. */
  score: scoreSchema.nullable(),
  maximumScore: maximumScoreSchema,
  topics: z.array(topicResultSchema).max(200),
  assessedAt: isoDateSchema,
  assessmentType: assessmentTypeSchema,
  examBoard: nameSchema.nullable(),
  qualification: nameSchema.nullable(),
  difficulty: difficultySchema.nullable(),
  /** Relative importance multiplier. 1 is a normal assessment. */
  weight: z.number().positive().max(100),
  metadata: metadataSchema,
});
export type Assessment = z.infer<typeof assessmentSchema>;

export const topicResultInputSchema = z.strictObject({
  topic: nameSchema,
  score: scoreSchema.nullish(),
  maximumScore: maximumScoreSchema.nullish(),
  difficulty: difficultySchema.nullish(),
});
export type TopicResultInput = z.input<typeof topicResultInputSchema>;

/** Input shape without cross-field rules. Extend this to build custom input schemas. */
export const assessmentInputShape = {
  id: idSchema.optional(),
  studentId: idSchema.optional(),
  subject: nameSchema,
  title: nameSchema.nullish(),
  /** Shorthand for an assessment that covers exactly one topic. */
  topic: nameSchema.nullish(),
  /** Topic breakdown for an assessment that covers several topics. */
  topics: z.array(topicResultInputSchema).max(200).nullish(),
  score: scoreSchema.nullable(),
  maximumScore: maximumScoreSchema,
  assessedAt: isoDateSchema,
  assessmentType: assessmentTypeSchema.nullish(),
  examBoard: nameSchema.nullish(),
  qualification: nameSchema.nullish(),
  difficulty: difficultySchema.nullish(),
  weight: z.number().positive().max(100).nullish(),
  metadata: metadataSchema.nullish(),
};

interface AssessmentRuleInput {
  topic?: string | null | undefined;
  topics?: z.output<typeof topicResultInputSchema>[] | null | undefined;
  score: number | null;
  maximumScore: number;
}

/** Tolerance for comparing sums of fractional marks. */
const MARK_EPSILON = 1e-6;

/** Cross-field rules shared by every assessment input schema. */
export function checkAssessmentRules(
  value: AssessmentRuleInput,
  addIssue: (path: (string | number)[], message: string) => void,
): void {
  if (value.score !== null && value.score > value.maximumScore) {
    addIssue(['score'], `must not exceed maximumScore (${value.maximumScore})`);
  }
  if (value.topic && value.topics?.length) {
    addIssue(['topic'], 'use either topic or topics, not both');
  }

  const seen = new Set<string>();
  let topicScore = 0;
  let topicMaximum = 0;
  for (const [index, result] of (value.topics ?? []).entries()) {
    const key = nameKey(result.topic);
    if (seen.has(key)) addIssue(['topics', index, 'topic'], 'is listed more than once');
    seen.add(key);

    const score = result.score ?? null;
    const maximumScore = result.maximumScore ?? null;
    if (score !== null && maximumScore === null) {
      addIssue(['topics', index, 'maximumScore'], 'is required when score is given');
    }
    if (score !== null && maximumScore !== null && score > maximumScore) {
      addIssue(['topics', index, 'score'], `must not exceed maximumScore (${maximumScore})`);
    }
    topicScore += score ?? 0;
    topicMaximum += maximumScore ?? 0;
  }

  // Topic marks are parts of the overall result. Allowing them to add up to more
  // than the whole would count some marks twice.
  if (topicMaximum > value.maximumScore + MARK_EPSILON) {
    addIssue(
      ['topics'],
      `topic maximum scores add up to ${topicMaximum}, more than the overall maximum of ${value.maximumScore}`,
    );
  }
  if (value.score !== null && topicScore > value.score + MARK_EPSILON) {
    addIssue(
      ['topics'],
      `topic scores add up to ${topicScore}, more than the overall score of ${value.score}`,
    );
  }
}

/** What callers provide when recording an assessment. */
export const assessmentInputSchema = z
  .strictObject(assessmentInputShape)
  .superRefine((value, context) => {
    checkAssessmentRules(value, (path, message) =>
      context.addIssue({ code: 'custom', path, message }),
    );
  });
export type AssessmentInput = z.input<typeof assessmentInputSchema>;

/** Fills defaults and expands the `topic` shorthand. Expects validated input. */
export function normaliseAssessment(
  input: AssessmentInput,
  identity: { id: string; studentId: string },
): Assessment {
  const topics: TopicResult[] = (input.topic ? [{ topic: input.topic }] : (input.topics ?? [])).map(
    (result: TopicResultInput) => ({
      topic: result.topic,
      score: result.score ?? null,
      maximumScore: result.maximumScore ?? null,
      difficulty: result.difficulty ?? null,
    }),
  );
  // With a single topic, the overall marks are that topic's marks.
  const [onlyTopic] = topics;
  if (topics.length === 1 && onlyTopic && onlyTopic.maximumScore === null) {
    onlyTopic.score = input.score;
    onlyTopic.maximumScore = input.maximumScore;
  }

  return {
    id: identity.id,
    studentId: identity.studentId,
    subject: input.subject,
    title: input.title ?? null,
    score: input.score,
    maximumScore: input.maximumScore,
    topics,
    assessedAt: input.assessedAt,
    assessmentType: input.assessmentType ?? 'other',
    examBoard: input.examBoard ?? null,
    qualification: input.qualification ?? null,
    difficulty: input.difficulty ?? null,
    weight: input.weight ?? 1,
    metadata: input.metadata ?? {},
  };
}

/** An assessment that has not happened yet, used to time revision. */
export const upcomingAssessmentInputSchema = z.strictObject({
  id: idSchema.optional(),
  subject: nameSchema,
  title: nameSchema.nullish(),
  date: calendarDaySchema,
  /** Topics it will cover. Empty or omitted means the whole subject. */
  topics: z.array(nameSchema).max(200).nullish(),
});
export type UpcomingAssessmentInput = z.input<typeof upcomingAssessmentInputSchema>;

export const upcomingAssessmentSchema = z.strictObject({
  id: idSchema,
  subject: nameSchema,
  title: nameSchema.nullable(),
  date: calendarDaySchema,
  topics: z.array(nameSchema),
});
export type UpcomingAssessment = z.infer<typeof upcomingAssessmentSchema>;
