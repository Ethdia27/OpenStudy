import { z } from 'zod';
import { assessmentTypeSchema } from './assessment.js';
import { calendarDaySchema, isoDateSchema } from './primitives.js';

const percentage = z.number().min(0).max(100);
const unitInterval = z.number().min(0).max(1);

/** One assessment's contribution to a weighted performance figure. */
export const evidenceSchema = z.object({
  assessmentId: z.string(),
  title: z.string().nullable(),
  assessedAt: isoDateSchema,
  assessmentType: assessmentTypeSchema,
  percentage,
  /** Marks behind the percentage. Inferred evidence uses marks not claimed by a topic. */
  score: z.number(),
  maximumScore: z.number(),
  difficulty: z.number().nullable(),
  /** `inferred` means the topic had no marks of its own, so shared marks were used. */
  source: z.enum(['direct', 'inferred']),
  ageDays: z.int().nonnegative(),
  weights: z.object({
    /** 2^(-ageDays / recencyHalfLifeDays) */
    recency: z.number(),
    assessmentType: z.number(),
    assessment: z.number(),
    /** 1 for direct evidence; 1 / (number of unmarked topics) for inferred evidence. */
    share: z.number(),
  }),
  /** Product of the individual weights. */
  weight: z.number(),
  /** This assessment's fraction of the total weight. */
  influence: unitInterval,
});
export type Evidence = z.infer<typeof evidenceSchema>;

export const trendSchema = z.object({
  direction: z.enum(['improving', 'declining', 'stable', 'insufficient_data']),
  /** `tentative` while there are few results; null when there is no trend to describe. */
  strength: z.enum(['tentative', 'established']).nullable(),
  /** Estimated change across the observed period, in percentage points. */
  changeInPoints: z.number().nullable(),
  /** Kendall's tau: 1 if every later result is higher, -1 if every later result is lower. */
  consistency: z.number().min(-1).max(1).nullable(),
  assessmentCount: z.int().nonnegative(),
  spanDays: z.int().nonnegative(),
  explanation: z.string(),
});
export type Trend = z.infer<typeof trendSchema>;

export const confidenceSchema = z.object({
  /** How much the data supports the result. Prefer this over `score` in interfaces. */
  level: z.enum(['none', 'low', 'medium', 'high']),
  score: unitInterval,
  factors: z.object({
    quantity: unitInterval,
    recency: unitInterval,
    consistency: unitInterval,
    completeness: unitInterval,
  }),
  explanation: z.string(),
});
export type Confidence = z.infer<typeof confidenceSchema>;

export const masterySchema = z.object({
  /**
   * Estimated mastery from 0 to 100, rounded to a whole number. A heuristic
   * summary of the recorded results, not a measurement of knowledge.
   */
  estimate: z.int().min(0).max(100).nullable(),
  level: z.enum(['not_assessed', 'emerging', 'developing', 'secure', 'strong']),
  /** Every intermediate step, in the order it was applied. */
  steps: z.array(
    z.object({ name: z.string(), value: z.number(), description: z.string() }),
  ),
  explanation: z.string(),
});
export type Mastery = z.infer<typeof masterySchema>;

export const latestAssessmentSchema = z.object({
  assessmentId: z.string(),
  title: z.string().nullable(),
  assessedAt: isoDateSchema,
  percentage,
  ageDays: z.int().nonnegative(),
});

/** Weighted performance as it stood on the day of each result. Ready to chart. */
export const historyPointSchema = z.object({
  assessmentId: z.string(),
  assessedAt: isoDateSchema,
  percentage,
  weightedPerformance: percentage,
});
export type HistoryPoint = z.infer<typeof historyPointSchema>;

export const improvementSchema = z.object({
  periodDays: z.int().positive(),
  previousPerformance: percentage,
  currentPerformance: percentage,
  /** Current minus previous, in percentage points. */
  change: z.number(),
});
export type Improvement = z.infer<typeof improvementSchema>;

const performanceShape = {
  asOf: calendarDaySchema,
  /** Recency-weighted mean percentage, or null when there are no results. */
  weightedPerformance: percentage.nullable(),
  /** Unweighted mean percentage over all results. */
  meanPerformance: percentage.nullable(),
  /** Results counted in the figures above. */
  assessmentCount: z.int().nonnegative(),
  /** Assessments recorded without a result. Listed, never scored as zero. */
  missingResultCount: z.int().nonnegative(),
  latestAssessment: latestAssessmentSchema.nullable(),
  trend: trendSchema,
  confidence: confidenceSchema,
  /** Change against the same calculation `periodDays` earlier; null without older data. */
  improvement: improvementSchema.nullable(),
  history: z.array(historyPointSchema),
  explanation: z.object({
    summary: z.string(),
    formula: z.string(),
    totalWeight: z.number(),
    evidence: z.array(evidenceSchema),
  }),
};

export const topicProgressSchema = z.object({
  subject: z.string(),
  topic: z.string(),
  ...performanceShape,
  mastery: masterySchema,
});
export type TopicProgress = z.infer<typeof topicProgressSchema>;

export const subjectProgressSchema = z.object({
  subject: z.string(),
  ...performanceShape,
  topics: z.array(topicProgressSchema),
});
export type SubjectProgress = z.infer<typeof subjectProgressSchema>;

export const studentProgressSchema = z.object({
  studentId: z.string(),
  asOf: calendarDaySchema,
  /** Mean of the subjects' weighted performances, so each subject counts equally. */
  overallPerformance: percentage.nullable(),
  assessmentCount: z.int().nonnegative(),
  subjects: z.array(subjectProgressSchema),
});
export type StudentProgress = z.infer<typeof studentProgressSchema>;

export const attentionStatusSchema = z.enum([
  'needs_attention',
  'watch',
  'on_track',
  'not_enough_evidence',
]);
export type AttentionStatus = z.infer<typeof attentionStatusSchema>;

export const topicAttentionSchema = z.object({
  subject: z.string(),
  topic: z.string(),
  status: attentionStatusSchema,
  weightedPerformance: percentage.nullable(),
  masteryEstimate: z.int().min(0).max(100).nullable(),
  assessmentCount: z.int().nonnegative(),
  trend: trendSchema.shape.direction,
  confidence: confidenceSchema.shape.level,
  reasons: z.array(z.string()),
});
export type TopicAttention = z.infer<typeof topicAttentionSchema>;

export const assessmentComparisonSchema = z.object({
  earlier: z.object({ assessmentId: z.string(), assessedAt: isoDateSchema, percentage }),
  later: z.object({ assessmentId: z.string(), assessedAt: isoDateSchema, percentage }),
  daysApart: z.int().nonnegative(),
  /** Later minus earlier, in percentage points. */
  change: z.number(),
  /** Only topics with their own marks in both assessments. */
  topics: z.array(
    z.object({
      topic: z.string(),
      earlierPercentage: percentage,
      laterPercentage: percentage,
      change: z.number(),
    }),
  ),
  /** Reasons the two results may not be directly comparable. */
  caveats: z.array(z.string()),
});
export type AssessmentComparison = z.infer<typeof assessmentComparisonSchema>;
