import type { AnalyticsSettings, AssessmentType } from '@openstudy/schemas';
import { analyticsSettingsSchema } from '@openstudy/schemas';

/** Fully resolved analytics settings. */
export interface AnalyticsConfig {
  recencyHalfLifeDays: number;
  assessmentTypeWeights: Partial<Record<AssessmentType, number>>;
  improvementPeriodDays: number;
  trend: Required<NonNullable<AnalyticsSettings['trend']>>;
  mastery: Required<NonNullable<AnalyticsSettings['mastery']>>;
  confidence: Required<NonNullable<AnalyticsSettings['confidence']>>;
  attention: Required<NonNullable<AnalyticsSettings['attention']>>;
}

export const DEFAULT_ANALYTICS_CONFIG: Readonly<AnalyticsConfig> = {
  recencyHalfLifeDays: 180,
  assessmentTypeWeights: {},
  improvementPeriodDays: 90,
  trend: {
    minimumAssessments: 3,
    minimumSpanDays: 14,
    windowDays: 365,
    changeThreshold: 5,
    consistencyThreshold: 0.4,
    establishedAssessments: 6,
  },
  mastery: {
    recentShare: 0.75,
    priorEstimate: 50,
    priorStrength: 0.5,
    difficultyAdjustment: 5,
    inconsistencyPenalty: 0.15,
    developingFrom: 40,
    secureFrom: 60,
    strongFrom: 80,
  },
  confidence: { targetAssessments: 5, minimumAssessments: 3, variationLimit: 25 },
  attention: { performanceThreshold: 60, minimumAssessments: 2, relativeGap: 15 },
};

/** Validates settings and fills in defaults. Throws a ZodError on invalid settings. */
export function resolveAnalyticsConfig(settings: AnalyticsSettings = {}): AnalyticsConfig {
  const parsed = analyticsSettingsSchema.parse(settings);
  const defaults = DEFAULT_ANALYTICS_CONFIG;
  return {
    recencyHalfLifeDays: parsed.recencyHalfLifeDays ?? defaults.recencyHalfLifeDays,
    assessmentTypeWeights: { ...defaults.assessmentTypeWeights, ...parsed.assessmentTypeWeights },
    improvementPeriodDays: parsed.improvementPeriodDays ?? defaults.improvementPeriodDays,
    trend: { ...defaults.trend, ...defined(parsed.trend) },
    mastery: { ...defaults.mastery, ...defined(parsed.mastery) },
    confidence: { ...defaults.confidence, ...defined(parsed.confidence) },
    attention: { ...defaults.attention, ...defined(parsed.attention) },
  };
}

/** Removes keys set to undefined so they do not overwrite defaults when spread. */
function defined<T extends object>(value: T | undefined): Partial<T> {
  return Object.fromEntries(
    Object.entries(value ?? {}).filter(([, item]) => item !== undefined),
  ) as Partial<T>;
}
