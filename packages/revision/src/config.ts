import type { RevisionSettings } from '@openstudy/schemas';
import { revisionSettingsSchema } from '@openstudy/schemas';

/** Fully resolved revision settings. */
export type RevisionConfig = Required<Omit<RevisionSettings, 'factorWeights'>> & {
  /** Adds up to 1. */
  factorWeights: Required<NonNullable<RevisionSettings['factorWeights']>>;
};

export const DEFAULT_REVISION_CONFIG: Readonly<RevisionConfig> = {
  factorWeights: {
    performance: 0.45,
    trend: 0.15,
    staleness: 0.15,
    upcomingAssessment: 0.15,
    userPriority: 0.1,
  },
  targetMastery: 85,
  fullEvidenceAssessments: 2,
  staleAfterDays: 120,
  assessmentHorizonDays: 60,
  sessionMinutes: 45,
  minimumSessionMinutes: 20,
  minimumGapDays: 2,
  maximumTopics: 1000,
};

/** Validates settings and fills in defaults. Throws on invalid settings. */
export function resolveRevisionConfig(settings: RevisionSettings = {}): RevisionConfig {
  const parsed = revisionSettingsSchema.parse(settings);
  const given = Object.fromEntries(
    Object.entries(parsed).filter(([, value]) => value !== undefined),
  ) as RevisionSettings;
  const config = { ...DEFAULT_REVISION_CONFIG, ...given };

  const weights = { ...DEFAULT_REVISION_CONFIG.factorWeights };
  for (const [factor, weight] of Object.entries(parsed.factorWeights ?? {})) {
    if (weight !== undefined) weights[factor as keyof typeof weights] = weight;
  }
  const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) throw new RangeError('At least one revision factor weight must be above zero.');

  return {
    ...config,
    factorWeights: {
      performance: weights.performance / total,
      trend: weights.trend / total,
      staleness: weights.staleness / total,
      upcomingAssessment: weights.upcomingAssessment / total,
      userPriority: weights.userPriority / total,
    },
    // A session shorter than the minimum could otherwise never be scheduled.
    minimumSessionMinutes: Math.min(config.minimumSessionMinutes, config.sessionMinutes),
  };
}
