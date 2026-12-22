import type { Mastery } from '@openstudy/schemas';
import type { AnalyticsConfig } from './config.js';
import type { RawEvidence } from './evidence.js';
import { baseWeight, relativeWeights } from './evidence.js';
import { clamp, round, typicalVariation, weightedMean } from './math.js';

const TYPICAL_DIFFICULTY = 3;
const MAXIMUM_INCONSISTENCY_PENALTY = 10;

/**
 * Adjusts a percentage for difficulty: p + a·(d − 3)·4·(p/100)·(1 − p/100).
 *
 * The adjustment is largest at 50% and vanishes at 0% and 100%, so the result
 * stays within range and never changes the order of two results of equal difficulty.
 */
export function adjustForDifficulty(
  percentage: number,
  difficulty: number | null,
  pointsPerStep: number,
): number {
  if (difficulty === null) return percentage;
  const fraction = percentage / 100;
  return (
    percentage + pointsPerStep * (difficulty - TYPICAL_DIFFICULTY) * 4 * fraction * (1 - fraction)
  );
}

/**
 * Estimates topic mastery. A transparent heuristic, not a psychometric model: see
 * docs/analytics-methodology.md for the reasoning and its limits.
 */
export function estimateMastery(
  evidence: readonly RawEvidence[],
  config: AnalyticsConfig,
): Mastery {
  if (evidence.length === 0) {
    return {
      estimate: null,
      level: 'not_assessed',
      steps: [],
      explanation: 'There are no results to base an estimate on.',
    };
  }
  const settings = config.mastery;
  const adjusted = evidence.map((item) =>
    adjustForDifficulty(item.percentage, item.difficulty, settings.difficultyAdjustment),
  );
  const recencyWeights = relativeWeights(evidence, config.recencyHalfLifeDays);

  const recent = weightedMean(
    adjusted.map((value, index) => ({ value, weight: recencyWeights[index]! })),
  )!;
  const historical = weightedMean(
    adjusted.map((value, index) => ({ value, weight: baseWeight(evidence[index]!) })),
  )!;
  const blended = settings.recentShare * recent + (1 - settings.recentShare) * historical;

  // How many brand-new, fully marked results the evidence is worth.
  const freshEquivalents = evidence.reduce(
    (sum, item) => sum + item.weights.recency * item.weights.share,
    0,
  );
  const pull = settings.priorStrength;
  const supported =
    freshEquivalents + pull > 0
      ? (freshEquivalents * blended + pull * settings.priorEstimate) / (freshEquivalents + pull)
      : blended;

  const variation = typicalVariation(evidence.map((item) => item.percentage)) ?? 0;
  const penalty = Math.min(
    MAXIMUM_INCONSISTENCY_PENALTY,
    variation * settings.inconsistencyPenalty,
  );
  const estimate = Math.round(clamp(supported - penalty, 0, 100));

  const level =
    estimate >= settings.strongFrom
      ? 'strong'
      : estimate >= settings.secureFrom
        ? 'secure'
        : estimate >= settings.developingFrom
          ? 'developing'
          : 'emerging';

  return {
    estimate,
    level,
    steps: [
      {
        name: 'recent_performance',
        value: round(recent, 1),
        description: 'Recency-weighted mean after adjusting each result for difficulty.',
      },
      {
        name: 'historical_performance',
        value: round(historical, 1),
        description: 'The same mean without recency weighting.',
      },
      {
        name: 'blended',
        value: round(blended, 1),
        description: `${round(settings.recentShare * 100, 0)}% recent and ${round((1 - settings.recentShare) * 100, 0)}% historical performance.`,
      },
      {
        name: 'adjusted_for_evidence',
        value: round(supported, 1),
        description: `Pulled towards ${settings.priorEstimate} because the evidence is worth ${round(freshEquivalents, 2)} new results. Less evidence means a stronger pull.`,
      },
      {
        name: 'inconsistency_penalty',
        value: round(-penalty, 1),
        description: `Results typically vary by ${round(variation, 1)} points.`,
      },
    ],
    explanation: `Estimated from ${evidence.length} ${evidence.length === 1 ? 'result' : 'results'}. This summarises recorded marks; it does not measure knowledge directly.`,
  };
}
