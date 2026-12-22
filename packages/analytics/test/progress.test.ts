import { describe, expect, it } from 'vitest';
import {
  calculateStudentProgress,
  calculateSubjectProgress,
  calculateTopicProgress,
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

describe('weighted performance', () => {
  it('halves the influence of a result one half-life older', () => {
    // 2025-12-27 is exactly 180 days before 2026-06-25.
    const progress = topic(series(['2025-12-27', 50], ['2026-06-25', 80]), '2026-06-25');
    // (80 * 1 + 50 * 0.5) / 1.5 = 70
    expect(progress.weightedPerformance).toBe(70);
    expect(progress.meanPerformance).toBe(65);
    expect(progress.explanation.evidence.map((item) => item.weight)).toEqual([0.5, 1]);
    expect(progress.explanation.evidence.map((item) => item.influence)).toEqual([0.3333, 0.6667]);
    expect(progress.explanation.totalWeight).toBe(1.5);
  });

  it('uses a configurable half-life', () => {
    const data = series(['2025-12-27', 50], ['2026-06-25', 80]);
    // h = 90, so the old result weighs 0.25: (80 + 12.5) / 1.25 = 74
    const progress = topic(data, '2026-06-25', { recencyHalfLifeDays: 90 });
    expect(progress.weightedPerformance).toBe(74);
  });

  it('compares results with different maximum scores by percentage', () => {
    const progress = topic([
      assessment({ score: 9, maximumScore: 10 }),
      assessment({ score: 140, maximumScore: 200 }),
    ]);
    expect(progress.weightedPerformance).toBe(80);
  });

  it('applies assessment and assessment-type weights', () => {
    const data = [
      assessment({ score: 40, assessmentType: 'quiz' }),
      assessment({ score: 80, assessmentType: 'mock', weight: 2 }),
    ];
    // Weights 1 and 2 * 1.5 = 3: (40 + 240) / 4 = 70
    const progress = topic(data, '2026-06-01', { assessmentTypeWeights: { mock: 1.5 } });
    expect(progress.weightedPerformance).toBe(70);
  });

  it('does not change as time passes without new results, but confidence does', () => {
    const data = series(['2026-01-01', 50], ['2026-03-01', 60], ['2026-05-01', 70]);
    const soon = topic(data, '2026-05-02');
    const later = topic(data, '2028-05-02');
    expect(later.weightedPerformance).toBe(soon.weightedPerformance);
    expect(later.confidence.score).toBeLessThan(soon.confidence.score);
  });

  it('survives ages large enough to underflow every weight', () => {
    const data = series(['1990-01-01', 40], ['1990-01-02', 80]);
    const progress = topic(data, '2026-06-30', { recencyHalfLifeDays: 1 });
    // Relative weights 0.5 and 1: (20 + 80) / 1.5
    expect(progress.weightedPerformance).toBe(66.7);
    expect(progress.mastery.estimate).toBe(46); // almost entirely the prior, less the penalty
  });

  it('ignores the order assessments are supplied in', () => {
    const data = series(['2026-01-01', 50], ['2026-03-01', 65], ['2026-03-01', 90]);
    expect(topic([...data].reverse())).toEqual(topic(data));
  });
});

describe('missing results and empty topics', () => {
  it('never counts a missing result as zero', () => {
    const progress = topic(series(['2026-05-01', 80], ['2026-06-01', null]));
    expect(progress.weightedPerformance).toBe(80);
    expect(progress.assessmentCount).toBe(1);
    expect(progress.missingResultCount).toBe(1);
    expect(progress.explanation.summary).toContain('1 without a result was left out');
  });

  it('counts a genuine zero', () => {
    expect(topic(series(['2026-05-01', 0])).weightedPerformance).toBe(0);
  });

  it('reports an empty topic as unknown', () => {
    const progress = topic([]);
    expect(progress.weightedPerformance).toBeNull();
    expect(progress.latestAssessment).toBeNull();
    expect(progress.mastery).toMatchObject({ estimate: null, level: 'not_assessed' });
    expect(progress.confidence.level).toBe('none');
    expect(progress.trend.direction).toBe('insufficient_data');
  });

  it('ignores assessments after the as-of day', () => {
    const data = series(['2026-05-01', 40], ['2026-07-01', 90]);
    expect(topic(data, '2026-06-30').weightedPerformance).toBe(40);
    expect(topic(data, '2026-07-01').assessmentCount).toBe(2);
  });
});

describe('assessments covering several topics', () => {
  const paper = assessment({
    score: 60,
    maximumScore: 100,
    topics: [
      { topic: 'Energetics', score: 18, maximumScore: 20 },
      { topic: 'Bonding', score: 12, maximumScore: 40 },
      { topic: 'Kinetics' },
      { topic: 'Equilibria' },
    ],
  });
  const options = { asOf: '2026-06-01', config: resolveAnalyticsConfig() };

  it('counts the overall result once for the subject', () => {
    const subject = calculateSubjectProgress([paper], 'Chemistry', options);
    expect(subject.assessmentCount).toBe(1);
    expect(subject.weightedPerformance).toBe(60);
    expect(subject.topics.map((item) => [item.topic, item.weightedPerformance])).toEqual([
      ['Bonding', 30],
      ['Energetics', 90],
      // 60 - 18 - 12 = 30 marks out of the remaining 40
      ['Equilibria', 75],
      ['Kinetics', 75],
    ]);
  });

  it('gives inferred topics a share of the evidence and says so', () => {
    const { topics } = calculateSubjectProgress([paper], 'Chemistry', options);
    const kinetics = topics.find((item) => item.topic === 'Kinetics')!;
    expect(kinetics.explanation.evidence[0]).toMatchObject({
      source: 'inferred',
      score: 30,
      maximumScore: 40,
      weight: 0.5,
    });
    expect(kinetics.confidence.explanation).toContain('inferred');
  });

  it('leaves out a topic whose marks are missing or cannot be worked out', () => {
    const partial = assessment({
      score: 50,
      maximumScore: 100,
      topics: [{ topic: 'Energetics', maximumScore: 20 }, { topic: 'Kinetics' }],
    });
    const { topics } = calculateSubjectProgress([partial], 'Chemistry', options);
    expect(topics.map((item) => [item.assessmentCount, item.missingResultCount])).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });
});

describe('student progress', () => {
  const options = { asOf: '2026-06-30', config: resolveAnalyticsConfig() };

  it('counts each subject equally in the overall figure', () => {
    const data = [
      assessment({ subject: 'Maths', topic: 'Algebra', score: 90 }),
      assessment({ subject: 'Maths', topic: 'Algebra', score: 90, title: 'b' }),
      assessment({ subject: 'Physics', topic: 'Waves', score: 50 }),
    ];
    expect(calculateStudentProgress('s', data, options).overallPerformance).toBe(70);
  });

  it('merges names that differ only in case or spacing', () => {
    const data = [
      assessment({ subject: 'Maths', topic: 'Algebra', assessedAt: '2026-01-01' }),
      assessment({ subject: 'maths ', topic: 'ALGEBRA', assessedAt: '2026-02-01' }),
    ];
    const { subjects } = calculateStudentProgress('s', data, options);
    expect(subjects).toHaveLength(1);
    expect(subjects[0]!.subject).toBe('Maths');
    expect(subjects[0]!.topics).toHaveLength(1);
    expect(subjects[0]!.topics[0]!.assessmentCount).toBe(2);
  });

  it('includes declared topics that have never been assessed', () => {
    const progress = calculateStudentProgress('s', [], {
      ...options,
      declaredTopics: [{ subject: 'Biology', topic: 'Cells' }],
    });
    expect(progress.subjects[0]!.topics[0]!.topic).toBe('Cells');
    expect(progress.overallPerformance).toBeNull();
  });
});

describe('history and improvement', () => {
  const data = series(['2025-12-01', 40], ['2026-01-01', 50], ['2026-06-01', 80]);

  it('matches a recalculation on each day', () => {
    for (const point of topic(data).history) {
      expect(point.weightedPerformance).toBe(topic(data, point.assessedAt).weightedPerformance);
    }
  });

  it('compares now with one period ago', () => {
    const before = topic(data, '2026-04-01').weightedPerformance!;
    const now = topic(data, '2026-06-30');
    expect(now.improvement).toEqual({
      periodDays: 90,
      previousPerformance: before,
      currentPerformance: now.weightedPerformance,
      change: Number((now.weightedPerformance! - before).toFixed(1)),
    });
  });

  it('is null when all results fall on one side of the period', () => {
    expect(topic(series(['2026-06-01', 80])).improvement).toBeNull();
    expect(topic(series(['2025-01-01', 80])).improvement).toBeNull();
  });
});

describe('settings', () => {
  it('rejects unknown or impossible settings', () => {
    expect(() => resolveAnalyticsConfig({ recencyHalfLifeDays: 0 })).toThrow();
    expect(() => resolveAnalyticsConfig({ halfLife: 10 } as AnalyticsSettings)).toThrow();
  });

  it('merges partial groups with defaults', () => {
    const config = resolveAnalyticsConfig({
      trend: { changeThreshold: 10, windowDays: undefined },
    });
    expect(config.trend).toMatchObject({ changeThreshold: 10, windowDays: 365 });
  });
});
