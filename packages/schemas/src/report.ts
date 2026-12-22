import { z } from 'zod';
import { assessmentTypeSchema } from './assessment.js';
import {
  confidenceSchema,
  improvementSchema,
  masterySchema,
  topicAttentionSchema,
  trendSchema,
} from './progress.js';
import { calendarDaySchema, isoDateSchema } from './primitives.js';
import { revisionPrioritySchema } from './revision.js';

const percentage = z.number().min(0).max(100);

const reportPerformanceShape = {
  weightedPerformance: percentage.nullable(),
  meanPerformance: percentage.nullable(),
  assessmentCount: z.int().nonnegative(),
  missingResultCount: z.int().nonnegative(),
  trend: trendSchema,
  confidence: confidenceSchema,
  improvement: improvementSchema.nullable(),
};

export const chartSeriesSchema = z.object({
  /** Subject name. */
  name: z.string(),
  points: z.array(
    z.object({ date: calendarDaySchema, percentage, weightedPerformance: percentage }),
  ),
});
export type ChartSeries = z.infer<typeof chartSeriesSchema>;

export const performanceReportSchema = z.object({
  /** Version of this structure. Changes only when the report format changes. */
  schemaVersion: z.literal(1),
  studentId: z.string(),
  asOf: calendarDaySchema,
  overall: z.object({
    performance: percentage.nullable(),
    subjectCount: z.int().nonnegative(),
    topicCount: z.int().nonnegative(),
    assessmentCount: z.int().nonnegative(),
  }),
  subjects: z.array(
    z.object({
      subject: z.string(),
      ...reportPerformanceShape,
      topics: z.array(
        z.object({
          topic: z.string(),
          ...reportPerformanceShape,
          mastery: masterySchema.pick({ estimate: true, level: true, explanation: true }),
        }),
      ),
    }),
  ),
  /** Topics whose status is `needs_attention` or `watch`, most urgent first. */
  areasRequiringAttention: z.array(topicAttentionSchema),
  /** Topics that rose over the improvement period, largest gain first. */
  improvements: z.array(
    z.object({ subject: z.string(), topic: z.string(), ...improvementSchema.shape }),
  ),
  revisionPriorities: z.array(revisionPrioritySchema),
  /** Most recent first. `percentage` is null when there was no result. */
  assessmentHistory: z.array(
    z.object({
      assessmentId: z.string(),
      subject: z.string(),
      title: z.string().nullable(),
      topics: z.array(z.string()),
      assessedAt: isoDateSchema,
      assessmentType: assessmentTypeSchema,
      score: z.number().nullable(),
      maximumScore: z.number(),
      percentage: percentage.nullable(),
    }),
  ),
  charts: z.object({ subjectPerformance: z.array(chartSeriesSchema) }),
  methodology: z.object({
    recencyHalfLifeDays: z.number(),
    notes: z.array(z.string()),
  }),
});
export type PerformanceReport = z.infer<typeof performanceReportSchema>;
