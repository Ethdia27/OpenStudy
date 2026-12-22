import { describe, expect, it } from 'vitest';
import {
  adjustForDifficulty,
  calculatePercentage,
  mean,
  pairwiseTrend,
  recencyWeight,
  round,
  typicalVariation,
  weightedMean,
} from '@openstudy/analytics';

describe('calculatePercentage', () => {
  it.each([
    [87, 100, 87],
    [18, 24, 75],
    [0, 40, 0],
    [40, 40, 100],
    [7.5, 10, 75],
  ])('%d out of %d is %d%%', (score, maximum, expected) => {
    expect(calculatePercentage(score, maximum)).toBeCloseTo(expected, 10);
  });

  it.each([
    [5, 0],
    [5, -10],
    [Number.NaN, 10],
    [5, Number.POSITIVE_INFINITY],
  ])('refuses %d out of %d', (score, maximum) => {
    expect(() => calculatePercentage(score, maximum)).toThrow(RangeError);
  });
});

describe('recencyWeight', () => {
  it('follows w = 2^(-t/h)', () => {
    expect(recencyWeight(0, 180)).toBe(1);
    expect(recencyWeight(180, 180)).toBe(0.5);
    expect(recencyWeight(360, 180)).toBe(0.25);
    expect(recencyWeight(90, 180)).toBeCloseTo(Math.SQRT1_2, 12);
    expect(recencyWeight(30, 30)).toBe(0.5);
  });

  it('never weights a future result above a current one', () => {
    expect(recencyWeight(-10, 180)).toBe(1);
  });

  it('refuses a half-life that is not positive', () => {
    expect(() => recencyWeight(1, 0)).toThrow(RangeError);
    expect(() => recencyWeight(1, Number.NaN)).toThrow(RangeError);
  });
});

describe('means', () => {
  it('weights values', () => {
    expect(
      weightedMean([
        { value: 80, weight: 1 },
        { value: 50, weight: 0.5 },
      ]),
    ).toBeCloseTo(70, 12);
  });

  it('is null rather than zero without data', () => {
    expect(weightedMean([])).toBeNull();
    expect(mean([])).toBeNull();
  });
});

describe('typicalVariation', () => {
  it('needs two values', () => expect(typicalVariation([50])).toBeNull());
  it('is zero for constant results', () => expect(typicalVariation([70, 70, 70])).toBe(0));
  it('barely reacts to steady improvement', () => {
    // Differences are all 5: sqrt(25 / 2) = 3.54, while the standard deviation is 7.9.
    expect(typicalVariation([50, 55, 60, 65, 70])).toBeCloseTo(Math.sqrt(12.5), 12);
  });
  it('is large for erratic results', () => {
    expect(typicalVariation([30, 90, 30, 90])).toBeCloseTo(Math.sqrt(1800), 12);
  });
});

describe('pairwiseTrend', () => {
  it('finds the slope of a straight line', () => {
    const points = [0, 10, 20].map((day) => ({ day, value: 50 + day }));
    expect(pairwiseTrend(points)).toEqual({ slopePerDay: 1, tau: 1 });
  });

  it('is not swung by one unusual result', () => {
    const values = [60, 60, 60, 60, 5, 60, 60];
    const trend = pairwiseTrend(values.map((value, index) => ({ day: index * 10, value })));
    expect(trend!.slopePerDay).toBe(0);
  });

  it('ignores pairs on the same day', () => {
    expect(
      pairwiseTrend([
        { day: 1, value: 10 },
        { day: 1, value: 90 },
      ]),
    ).toBeNull();
  });
});

describe('adjustForDifficulty', () => {
  it('raises results on hard assessments and lowers them on easy ones', () => {
    expect(adjustForDifficulty(50, 5, 5)).toBe(60);
    expect(adjustForDifficulty(50, 1, 5)).toBe(40);
    expect(adjustForDifficulty(50, 3, 5)).toBe(50);
    expect(adjustForDifficulty(50, null, 5)).toBe(50);
  });

  it('stays within 0 to 100 and preserves order at the largest allowed setting', () => {
    for (const difficulty of [1, 2, 3, 4, 5]) {
      let previous = -1;
      for (let percentage = 0; percentage <= 100; percentage++) {
        const adjusted = adjustForDifficulty(percentage, difficulty, 10);
        expect(adjusted).toBeGreaterThan(previous);
        expect(adjusted).toBeLessThanOrEqual(100);
        previous = adjusted;
      }
    }
  });
});

describe('round', () => {
  it('rounds to the requested places without producing negative zero', () => {
    expect(round(72.449, 1)).toBe(72.4);
    expect(round(1.005, 2)).toBe(1.01);
    expect(Object.is(round(-0.01, 1), 0)).toBe(true);
  });
});
