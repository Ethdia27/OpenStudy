import { describe, expect, it } from 'vitest';
import {
  calculateStudentProgress,
  calculateTopicProgress,
  compareAssessments,
  findWeakTopics,
  rankTopicsByAttention,
  resolveAnalyticsConfig,
} from '@openstudy/analytics';
import type { AnalyticsSettings, Assessment } from '@openstudy/schemas';
import { assessment, series } from './helpers.js';

const ENERGETICS = { subject: 'Chemistry', topic: 'Energetics' };

function topic(data: Assessment[], asOf = '2026-06-30', settings: AnalyticsSettings = {}) {
  return calculateTopicProgress(data, ENERGETICS, {
    asOf,
    config: resolveAnalyticsConfig(settings),
  });
}

describe('trend', () => {
  it('recognises improvement and decline', () => {
    const rising = topic(series(['2026-01-01', 50], ['2026-02-01', 60], ['2026-03-01', 70])).trend;
    expect(rising).toMatchObject({ direction: 'improving', strength: 'tentative', consistency: 1 });
    expect(rising.changeInPoints).toBeCloseTo(20, 0);

    const falling = topic(series(['2026-01-01', 70], ['2026-02-01', 60], ['2026-03-01', 50])).trend;
    expect(falling).toMatchObject({ direction: 'declining', consistency: -1 });
  });

  it('is stable when the change is small', () => {
    const { trend } = topic(series(['2026-01-01', 70], ['2026-02-01', 71], ['2026-03-01', 72]));
    expect(trend.direction).toBe('stable');
    expect(trend.explanation).toContain('less than 5 points');
  });

  it('does not call noisy results a trend', () => {
    const { trend } = topic(series(['2026-01-01', 55], ['2026-02-01', 85], ['2026-03-01', 65]));
    expect(trend.direction).toBe('stable');
    expect(trend.explanation).toContain('without a consistent direction');
  });

  it('is unmoved by one bad result among steady ones', () => {
    const { trend } = topic(
      series(
        ['2026-01-01', 75],
        ['2026-02-01', 74],
        ['2026-03-01', 76],
        ['2026-04-01', 75],
        ['2026-05-01', 30],
      ),
    );
    expect(trend.direction).toBe('stable');
  });

  it.each([
    ['one result', series(['2026-01-01', 50])],
    ['two results', series(['2026-01-01', 30], ['2026-05-01', 90])],
    [
      'three results on two days',
      series(['2026-01-01', 30], ['2026-05-01', 80], ['2026-05-01', 90]),
    ],
    ['three results in a week', series(['2026-05-01', 30], ['2026-05-03', 60], ['2026-05-07', 90])],
  ])('makes no claim from %s', (_, data) => {
    expect(topic(data).trend).toMatchObject({
      direction: 'insufficient_data',
      strength: null,
      changeInPoints: null,
    });
  });

  it('counts days in words that fit the number', () => {
    const explain = (...days: string[]) =>
      topic(series(...days.map((day): [string, number] => [day, 50]))).trend.explanation;
    expect(explain()).toContain('there are none.');
    expect(explain('2026-05-01')).toContain('there is 1.');
    expect(explain('2026-05-01', '2026-06-01')).toContain('there are 2.');
  });

  it('describes the recent window, not distant history', () => {
    const data = series(
      ['2020-01-01', 10],
      ['2020-06-01', 20],
      ['2026-01-01', 80],
      ['2026-03-01', 80],
      ['2026-05-01', 80],
    );
    expect(topic(data).trend).toMatchObject({ direction: 'stable', assessmentCount: 3 });
  });

  it('becomes established with more results', () => {
    const data = series(
      ['2026-01-01', 50],
      ['2026-02-01', 55],
      ['2026-03-01', 60],
      ['2026-04-01', 65],
      ['2026-05-01', 70],
      ['2026-06-01', 75],
    );
    expect(topic(data).trend.strength).toBe('established');
  });
});

describe('confidence', () => {
  const steady = series(
    ['2026-02-01', 70],
    ['2026-03-01', 72],
    ['2026-04-01', 71],
    ['2026-05-01', 73],
    ['2026-06-01', 72],
  );

  it('is high for enough recent, consistent results', () => {
    expect(topic(steady).confidence.level).toBe('high');
  });

  it('is always low below the minimum number of results', () => {
    expect(topic(steady.slice(-1)).confidence.level).toBe('low');
    expect(topic(steady.slice(-2)).confidence.level).toBe('low');
  });

  it('is never high below the target number of results', () => {
    expect(topic(steady.slice(-4)).confidence.level).toBe('medium');
  });

  it('falls with age and with inconsistency', () => {
    expect(topic(steady, '2028-06-01').confidence.score).toBeLessThan(
      topic(steady).confidence.score,
    );
    const erratic = series(
      ['2026-02-01', 20],
      ['2026-03-01', 95],
      ['2026-04-01', 30],
      ['2026-05-01', 90],
      ['2026-06-01', 25],
    );
    expect(topic(erratic).confidence.factors.consistency).toBe(0);
  });

  it('rises when context is recorded', () => {
    const described = assessment({ difficulty: 3, assessmentType: 'test' });
    expect(topic([described]).confidence.factors.completeness).toBe(1);
    expect(topic([assessment()]).confidence.factors.completeness).toBe(0.33);
  });

  it('works out the documented formula', () => {
    // One result, one half-life old: 0.4 * 0.2 + 0.3 * 0.5 + 0.2 * 0 + 0.1 * 1/3
    expect(topic(series(['2026-01-01', 70]), '2026-06-30').confidence).toMatchObject({
      score: 0.26,
      factors: { quantity: 0.2, recency: 0.5, consistency: 0, completeness: 0.33 },
    });
  });
});

describe('mastery', () => {
  it('works out the documented formula', () => {
    // Recent: (80 + 0.5 * 50) / 1.5 = 70. Historical: 65. Blended: 68.75.
    // Evidence 1.5: (1.5 * 68.75 + 0.5 * 50) / 2 = 64.0625.
    // Variation sqrt(900 / 2) = 21.21, penalty 3.18, giving 60.88.
    const { mastery } = topic(series(['2025-12-27', 50], ['2026-06-25', 80]), '2026-06-25');
    expect(mastery.steps.map((step) => step.value)).toEqual([70, 65, 68.8, 64.1, -3.2]);
    expect(mastery).toMatchObject({ estimate: 61, level: 'secure' });
  });

  it('is cautious about a single result, good or bad', () => {
    expect(topic(series(['2026-06-30', 100])).mastery.estimate).toBe(83);
    expect(topic(series(['2026-06-30', 0])).mastery.estimate).toBe(17);
  });

  it('approaches the raw performance as evidence builds up', () => {
    const data = Array.from({ length: 20 }, () => assessment({ score: 90 }));
    expect(topic(data, '2026-06-01').mastery.estimate).toBe(89);
  });

  it('credits difficult assessments and stays separate from raw performance', () => {
    const plain = topic([assessment({ score: 60 })]);
    const hard = topic([assessment({ score: 60, difficulty: 5 })]);
    expect(hard.mastery.estimate).toBeGreaterThan(plain.mastery.estimate!);
    expect(hard.weightedPerformance).toBe(plain.weightedPerformance);
  });

  it('prefers a topic difficulty to the overall difficulty', () => {
    const data = [
      assessment({
        difficulty: 1,
        topics: [{ topic: 'Energetics', score: 60, maximumScore: 100, difficulty: 5 }],
      }),
    ];
    expect(topic(data).explanation.evidence[0]!.difficulty).toBe(5);
  });

  it('penalises inconsistency', () => {
    const steady = topic(series(['2026-05-01', 70], ['2026-05-02', 70], ['2026-05-03', 70]));
    const erratic = topic(series(['2026-05-01', 90], ['2026-05-02', 40], ['2026-05-03', 80]));
    expect(erratic.weightedPerformance).toBeCloseTo(steady.weightedPerformance!, 0);
    expect(erratic.mastery.estimate).toBeLessThan(steady.mastery.estimate!);
  });
});

describe('weak topics', () => {
  const config = resolveAnalyticsConfig();
  const student = (data: Assessment[]) =>
    calculateStudentProgress('s', data, { asOf: '2026-06-30', config });

  it('does not call a topic weak after one poor result', () => {
    const [found] = findWeakTopics(student(series(['2026-06-01', 20])), config.attention);
    expect(found!.status).toBe('watch');
    expect(found!.reasons[0]).toContain('only 1 result is low');
  });

  it('does not call a topic weak when one poor result follows good ones', () => {
    const data = series(['2025-10-01', 85], ['2026-06-01', 10]);
    expect(findWeakTopics(student(data), config.attention)[0]!.status).toBe('watch');
  });

  it('flags repeated poor results', () => {
    const [found] = findWeakTopics(
      student(series(['2026-05-01', 40], ['2026-06-01', 45])),
      config.attention,
    );
    expect(found!.status).toBe('needs_attention');
  });

  it('watches topics that decline or lag behind their subject', () => {
    const at = (topicName: string, dates: [string, number][]) =>
      dates.map(([assessedAt, score]) => assessment({ topic: topicName, assessedAt, score }));
    const data = [
      ...at('Falling', [
        ['2026-02-01', 95],
        ['2026-04-01', 85],
        ['2026-06-01', 75],
      ]),
      ...at('Lagging', [
        ['2026-05-01', 62],
        ['2026-06-01', 62],
      ]),
      ...at('Strong', [
        ['2026-05-01', 95],
        ['2026-05-20', 95],
        ['2026-06-01', 95],
      ]),
      ...at('New', [['2026-06-01', 90]]),
    ];
    const statuses = rankTopicsByAttention(student(data), config.attention).map((item) => [
      item.topic,
      item.status,
    ]);
    expect(statuses).toEqual([
      ['Lagging', 'watch'],
      ['Falling', 'watch'],
      ['New', 'not_enough_evidence'],
      ['Strong', 'on_track'],
    ]);
  });
});

describe('compareAssessments', () => {
  const before = assessment({
    id: 'before',
    assessedAt: '2026-01-01',
    score: 50,
    difficulty: 3,
    topics: [
      { topic: 'Energetics', score: 10, maximumScore: 40 },
      { topic: 'Bonding', score: 40, maximumScore: 60 },
    ],
  });
  const after = assessment({
    id: 'after',
    assessedAt: '2026-01-31',
    score: 36,
    maximumScore: 60,
    difficulty: 4,
    topics: [{ topic: 'energetics', score: 15, maximumScore: 30 }, { topic: 'Kinetics' }],
  });

  it('reports the change in either argument order', () => {
    const comparison = compareAssessments(after, before);
    expect(comparison).toEqual(compareAssessments(before, after));
    expect(comparison).toMatchObject({
      earlier: { assessmentId: 'before', percentage: 50 },
      later: { assessmentId: 'after', percentage: 60 },
      daysApart: 30,
      change: 10,
      topics: [{ topic: 'Energetics', earlierPercentage: 25, laterPercentage: 50, change: 25 }],
      caveats: ['The assessments differ in difficulty.', 'The assessments cover different topics.'],
    });
  });

  it('refuses comparisons that would mean nothing', () => {
    expect(() => compareAssessments(before, assessment({ subject: 'Maths' }))).toThrow(
      'same subject',
    );
    expect(() => compareAssessments(before, assessment({ score: null }))).toThrow('need a result');
  });
});
