import type { Confidence } from '@openstudy/schemas';
import type { AnalyticsConfig } from './config.js';
import type { RawEvidence } from './evidence.js';
import { clamp, countDays, recencyWeight, round, typicalVariation } from './math.js';

const FACTOR_WEIGHTS = { quantity: 0.4, recency: 0.3, consistency: 0.2, completeness: 0.1 };
const MEDIUM_FROM = 0.4;
const HIGH_FROM = 0.7;

/**
 * How well the data supports a result. This describes the evidence, not the
 * student: a confident result can be high or low.
 */
export function assessConfidence(
  evidence: readonly RawEvidence[],
  config: AnalyticsConfig,
): Confidence {
  const latest = evidence.at(-1);
  if (!latest) {
    return {
      level: 'none',
      score: 0,
      factors: { quantity: 0, recency: 0, consistency: 0, completeness: 0 },
      explanation: 'There are no results yet.',
    };
  }

  const { targetAssessments, minimumAssessments, variationLimit } = config.confidence;
  // An inferred result counts as a fraction of a result.
  const resultEquivalents = evidence.reduce((sum, item) => sum + item.weights.share, 0);
  const variation = typicalVariation(evidence.map((item) => item.percentage));
  const factors = {
    quantity: clamp(resultEquivalents / targetAssessments, 0, 1),
    recency: recencyWeight(latest.ageDays, config.recencyHalfLifeDays),
    // One result says nothing about consistency, so it earns nothing here.
    consistency: variation === null ? 0 : clamp(1 - variation / variationLimit, 0, 1),
    completeness:
      evidence.reduce((sum, item) => sum + describedFraction(item), 0) / evidence.length,
  };
  const score =
    factors.quantity * FACTOR_WEIGHTS.quantity +
    factors.recency * FACTOR_WEIGHTS.recency +
    factors.consistency * FACTOR_WEIGHTS.consistency +
    factors.completeness * FACTOR_WEIGHTS.completeness;

  let level: Confidence['level'] =
    score >= HIGH_FROM ? 'high' : score >= MEDIUM_FROM ? 'medium' : 'low';
  if (resultEquivalents < minimumAssessments) level = 'low';
  else if (level === 'high' && resultEquivalents < targetAssessments) level = 'medium';

  const count = evidence.length;
  const notes = [
    `${count} ${count === 1 ? 'result' : 'results'}, the latest ${countDays(latest.ageDays)} old`,
  ];
  if (variation !== null) {
    notes.push(`results typically vary by ${Math.round(variation)} points`);
  }
  const inferred = evidence.filter((item) => item.source === 'inferred').length;
  if (inferred > 0) notes.push(`${inferred} inferred from marks shared between topics`);

  return {
    level,
    score: round(score, 2),
    factors: {
      quantity: round(factors.quantity, 2),
      recency: round(factors.recency, 2),
      consistency: round(factors.consistency, 2),
      completeness: round(factors.completeness, 2),
    },
    explanation: `${notes.join('; ')}.`,
  };
}

/** How much of the optional context was recorded for a result. */
function describedFraction(item: RawEvidence): number {
  const known = [
    item.source === 'direct',
    item.difficulty !== null,
    item.assessmentType !== 'other',
  ];
  return known.filter(Boolean).length / known.length;
}
