/** Score as a percentage of the maximum. */
export function calculatePercentage(score: number, maximumScore: number): number {
  if (!Number.isFinite(score) || !Number.isFinite(maximumScore) || maximumScore <= 0) {
    throw new RangeError('calculatePercentage needs a finite score and a positive maximumScore');
  }
  return (score / maximumScore) * 100;
}

/**
 * Exponential decay weight: w = 2^(-t/h).
 *
 * @param ageDays t, the age of the assessment in days. Negative ages count as 0.
 * @param halfLifeDays h, the age at which a result counts half as much as a new one.
 */
export function recencyWeight(ageDays: number, halfLifeDays: number): number {
  if (!(halfLifeDays > 0)) throw new RangeError('halfLifeDays must be greater than zero');
  return 2 ** (-Math.max(0, ageDays) / halfLifeDays);
}

/** Σ(w·x) / Σw, or null when there is no weight to divide by. */
export function weightedMean(items: readonly { value: number; weight: number }[]): number | null {
  let total = 0;
  let totalWeight = 0;
  for (const { value, weight } of items) {
    total += value * weight;
    totalWeight += weight;
  }
  return totalWeight > 0 ? total / totalWeight : null;
}

export function mean(values: readonly number[]): number | null {
  return weightedMean(values.map((value) => ({ value, weight: 1 })));
}

/**
 * Typical variation between consecutive results, in points: the von Neumann
 * estimator √(Σ(xᵢ₊₁ − xᵢ)² / 2(n − 1)).
 *
 * On steady data this matches the standard deviation, but unlike the standard
 * deviation it barely reacts to a gradual rise or fall. A student improving
 * smoothly is therefore not reported as inconsistent.
 */
export function typicalVariation(chronologicalValues: readonly number[]): number | null {
  if (chronologicalValues.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < chronologicalValues.length; i++) {
    sum += (chronologicalValues[i]! - chronologicalValues[i - 1]!) ** 2;
  }
  return Math.sqrt(sum / (2 * (chronologicalValues.length - 1)));
}

export interface TimedValue {
  day: number;
  value: number;
}

/**
 * Theil–Sen slope (median of all pairwise slopes, in points per day) and
 * Kendall's tau (how consistently later values are higher). Pairs on the same day
 * carry no information about change over time and are ignored.
 *
 * Both are used instead of least squares because a single unusual result cannot
 * swing them.
 */
export function pairwiseTrend(
  points: readonly TimedValue[],
): { slopePerDay: number; tau: number } | null {
  const slopes: number[] = [];
  let agreement = 0;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const elapsed = points[j]!.day - points[i]!.day;
      if (elapsed === 0) continue;
      const slope = (points[j]!.value - points[i]!.value) / elapsed;
      slopes.push(slope);
      agreement += Math.sign(slope);
    }
  }
  if (slopes.length === 0) return null;
  slopes.sort((a, b) => a - b);
  const middle = slopes.length >> 1;
  const slopePerDay =
    slopes.length % 2 === 1 ? slopes[middle]! : (slopes[middle - 1]! + slopes[middle]!) / 2;
  return { slopePerDay, tau: agreement / slopes.length };
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

/** Rounds for output. Calculations always use unrounded values. */
export function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
  return rounded === 0 ? 0 : rounded; // avoid -0
}

/** A number of days in words, such as "1 day" or "12 days". */
export function countDays(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}
