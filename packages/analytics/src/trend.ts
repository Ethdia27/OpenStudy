import type { Trend } from '@openstudy/schemas';
import type { AnalyticsConfig } from './config.js';
import type { RawEvidence } from './evidence.js';
import { pairwiseTrend, round } from './math.js';

/**
 * Pairwise methods compare every result with every other. Beyond this many results
 * the newest ones already determine the trend, so older ones are left out to keep
 * the cost bounded.
 */
const MAXIMUM_RESULTS = 500;

/** Classifies the direction of travel. Expects evidence sorted oldest first. */
export function classifyTrend(
  evidence: readonly RawEvidence[],
  config: AnalyticsConfig['trend'],
): Trend {
  const latestAge = evidence.at(-1)?.ageDays ?? 0;
  const points = evidence
    .filter((item) => item.ageDays - latestAge <= config.windowDays)
    .slice(-MAXIMUM_RESULTS)
    .map((item) => ({ day: -item.ageDays, value: item.percentage }));

  const spanDays = points.length > 0 ? points.at(-1)!.day - points[0]!.day : 0;
  const distinctDays = new Set(points.map((point) => point.day)).size;
  const insufficient = (explanation: string): Trend => ({
    direction: 'insufficient_data',
    strength: null,
    changeInPoints: null,
    consistency: null,
    assessmentCount: points.length,
    spanDays,
    explanation,
  });

  if (distinctDays < config.minimumAssessments) {
    return insufficient(
      `A trend needs results on at least ${config.minimumAssessments} different days; there ${distinctDays === 1 ? 'is' : 'are'} ${distinctDays || 'none'}.`,
    );
  }
  if (spanDays < config.minimumSpanDays) {
    return insufficient(
      `A trend needs results spread over at least ${config.minimumSpanDays} days; these cover ${spanDays}.`,
    );
  }

  const { slopePerDay, tau } = pairwiseTrend(points)!;
  const change = slopePerDay * spanDays;
  const largeEnough = Math.abs(change) >= config.changeThreshold;
  const consistentEnough =
    Math.abs(tau) >= config.consistencyThreshold && Math.sign(tau) === Math.sign(change);

  const direction =
    largeEnough && consistentEnough ? (change > 0 ? 'improving' : 'declining') : 'stable';
  const strength = points.length >= config.establishedAssessments ? 'established' : 'tentative';

  const period = `${points.length} results over ${spanDays} days`;
  const explanations = {
    improving: `Results rose by about ${round(Math.abs(change), 1)} points across ${period}.`,
    declining: `Results fell by about ${round(Math.abs(change), 1)} points across ${period}.`,
    stable: largeEnough
      ? `Results moved up and down without a consistent direction across ${period}.`
      : `Results changed by less than ${config.changeThreshold} points across ${period}.`,
  };

  return {
    direction,
    strength,
    changeInPoints: round(change, 1),
    consistency: round(tau, 2),
    assessmentCount: points.length,
    spanDays,
    explanation:
      explanations[direction] +
      (strength === 'tentative' ? ' This is tentative because there are few results.' : ''),
  };
}
