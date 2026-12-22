import { z } from 'zod';
import { assessmentTypeSchema } from './assessment.js';

const percentage = z.number().min(0).max(100);
const unitInterval = z.number().min(0).max(1);
const count = z.int().min(1).max(1000);
const days = z.number().positive().max(36_500);

/**
 * Settings for the analytics engine. Every field is optional; see
 * `DEFAULT_ANALYTICS_CONFIG` in `@openstudy/analytics` for the defaults and
 * docs/analytics-methodology.md for what each one does.
 */
export const analyticsSettingsSchema = z.strictObject({
  recencyHalfLifeDays: days.optional(),
  /** Relative importance of each assessment type. Types not listed count as 1. */
  assessmentTypeWeights: z
    .partialRecord(assessmentTypeSchema, z.number().positive().max(100))
    .optional(),
  improvementPeriodDays: z.int().min(1).max(36_500).optional(),
  trend: z
    .strictObject({
      /** Results needed, on different days, before any trend is reported. */
      minimumAssessments: z.int().min(3).max(1000),
      minimumSpanDays: z.int().min(1).max(36_500),
      /** Only results this recent, counted back from the latest one, form the trend. */
      windowDays: days,
      /** Smallest change, in percentage points, that counts as a trend. */
      changeThreshold: z.number().min(0).max(100),
      /** Smallest absolute Kendall's tau that counts as a consistent direction. */
      consistencyThreshold: unitInterval,
      /** Results needed before a trend is called established rather than tentative. */
      establishedAssessments: count,
    })
    .partial()
    .optional(),
  mastery: z
    .strictObject({
      /** Share given to recency-weighted performance; the rest goes to the long-run mean. */
      recentShare: unitInterval,
      /** Neutral starting estimate that limited evidence is pulled towards. */
      priorEstimate: percentage,
      /** Strength of that pull, measured in fresh assessments. */
      priorStrength: z.number().min(0).max(100),
      /** Points added at 50% for each difficulty step above 3 (removed below 3). */
      difficultyAdjustment: z.number().min(0).max(10),
      /** Points removed per point of typical variation between results. */
      inconsistencyPenalty: unitInterval,
      developingFrom: percentage,
      secureFrom: percentage,
      strongFrom: percentage,
    })
    .partial()
    .optional(),
  confidence: z
    .strictObject({
      /** Results needed for full marks on quantity, and for high confidence. */
      targetAssessments: count,
      /** Fewer results than this always means low confidence. */
      minimumAssessments: count,
      /** Typical variation, in points, at which consistency scores zero. */
      variationLimit: z.number().positive().max(100),
    })
    .partial()
    .optional(),
  attention: z
    .strictObject({
      /** Weighted performance below this may need attention. */
      performanceThreshold: percentage,
      /** Low results needed before a topic is said to need attention. */
      minimumAssessments: z.int().min(2).max(1000),
      /** Points below the subject's performance at which a topic is watched. */
      relativeGap: percentage,
    })
    .partial()
    .optional(),
});
export type AnalyticsSettings = z.infer<typeof analyticsSettingsSchema>;

/**
 * Settings for the revision engine. Every field is optional; see
 * `DEFAULT_REVISION_CONFIG` in `@openstudy/revision` for the defaults.
 */
export const revisionSettingsSchema = z.strictObject({
  /** Relative importance of each priority factor. Rescaled to add up to 1. */
  factorWeights: z
    .strictObject({
      performance: z.number().min(0),
      trend: z.number().min(0),
      staleness: z.number().min(0),
      upcomingAssessment: z.number().min(0),
      userPriority: z.number().min(0),
    })
    .partial()
    .optional(),
  /** Mastery estimate at which performance no longer adds priority. */
  targetMastery: z.number().min(1).max(100).optional(),
  /** Results needed before low performance counts in full. */
  fullEvidenceAssessments: count.optional(),
  /** Days without an assessment after which staleness is at its maximum. */
  staleAfterDays: days.optional(),
  /** How far ahead an upcoming assessment starts to add priority. */
  assessmentHorizonDays: days.optional(),
  sessionMinutes: z.int().min(5).max(480).optional(),
  /** Leftover time shorter than this is not scheduled. */
  minimumSessionMinutes: z.int().min(5).max(480).optional(),
  /** Days before the same topic may be scheduled again. 1 means at most once a day. */
  minimumGapDays: z.int().min(1).max(365).optional(),
  /** Plan at most this many topics, highest priority first. */
  maximumTopics: z.int().min(1).max(1000).optional(),
});
export type RevisionSettings = z.infer<typeof revisionSettingsSchema>;
