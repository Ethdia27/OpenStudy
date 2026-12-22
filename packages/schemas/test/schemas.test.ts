import { describe, expect, it } from 'vitest';
import {
  EXAM_BOARDS,
  QUALIFICATIONS,
  addDays,
  assessmentInputSchema,
  assessmentSchema,
  createId,
  daysBetween,
  findQualification,
  isoDateSchema,
  nameKey,
  normaliseAssessment,
  qualificationSchema,
  toCalendarDay,
  type AssessmentInput,
} from '@openstudy/schemas';

const valid: AssessmentInput = {
  subject: 'Chemistry',
  topic: 'Energetics',
  score: 87,
  maximumScore: 100,
  assessedAt: '2026-06-22',
};

function messages(input: unknown): string[] {
  const result = assessmentInputSchema.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
}

describe('dates', () => {
  it.each(['2026-06-22', '2024-02-29', '2026-06-22T09:30:00Z', '2026-06-22T09:30:00+01:00'])(
    'accepts %s',
    (value) => expect(isoDateSchema.parse(value)).toBe(value),
  );

  it.each(['22/06/2026', '2026-02-30', '2025-02-29', '2026-6-2', '2026-06-22T09:30:00', '', 5])(
    'rejects %s',
    (value) => expect(isoDateSchema.safeParse(value).success).toBe(false),
  );

  it('keeps the day as written instead of converting to UTC', () => {
    expect(toCalendarDay('2026-06-22T23:30:00-05:00')).toBe('2026-06-22');
  });

  it('counts whole days across leap days and clock changes', () => {
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-06-22', '2026-06-20')).toBe(-2);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('names and IDs', () => {
  it('ignores case and spacing when comparing names', () => {
    expect(nameKey('  Organic   Chemistry ')).toBe(nameKey('organic chemistry'));
  });

  it('creates version 4 UUIDs, even without crypto.randomUUID', () => {
    const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(createId()).toMatch(pattern);
    const original = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: { getRandomValues: original.getRandomValues.bind(original) },
    });
    try {
      expect(createId()).toMatch(pattern);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { configurable: true, value: original });
    }
  });
});

describe('assessment input', () => {
  it('fills defaults and expands the single-topic shorthand', () => {
    const assessment = normaliseAssessment(assessmentInputSchema.parse(valid), {
      id: 'a1',
      studentId: 's1',
    });
    expect(assessment).toEqual({
      id: 'a1',
      studentId: 's1',
      subject: 'Chemistry',
      title: null,
      score: 87,
      maximumScore: 100,
      topics: [{ topic: 'Energetics', score: 87, maximumScore: 100, difficulty: null }],
      assessedAt: '2026-06-22',
      assessmentType: 'other',
      examBoard: null,
      qualification: null,
      difficulty: null,
      weight: 1,
      metadata: {},
    });
    expect(assessmentSchema.parse(assessment)).toEqual(assessment);
  });

  it('treats one unmarked entry in topics like the shorthand', () => {
    const { topic, ...rest } = valid;
    const input = assessmentInputSchema.parse({ ...rest, topics: [{ topic }] });
    expect(normaliseAssessment(input, { id: 'a', studentId: 's' }).topics[0]).toMatchObject({
      score: 87,
      maximumScore: 100,
    });
  });

  it('accepts a missing result, and output from an earlier normalisation', () => {
    expect(messages({ ...valid, score: null })).toEqual([]);
    const { studentId: _, ...stored } = normaliseAssessment(valid, { id: 'a', studentId: 's' });
    expect(messages(stored)).toEqual([]);
  });

  it.each([
    [{ score: 101 }, 'score: must not exceed maximumScore (100)'],
    [{ score: -1 }, 'score: must not be negative'],
    [{ maximumScore: 0 }, 'maximumScore: must be greater than zero'],
    [{ subject: '   ' }, 'subject: must not be empty'],
    [{ maxScore: 100 }, ': Unrecognized key: "maxScore"'],
    [{ topics: [{ topic: 'Bonding' }] }, 'topic: use either topic or topics, not both'],
  ])('rejects %j with a helpful message', (change, expected) => {
    expect(messages({ ...valid, ...change })).toContain(expected);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, '87', undefined])('rejects %s as a score', (s) =>
    expect(messages({ ...valid, score: s })).toHaveLength(1),
  );

  describe('topic breakdown', () => {
    const paper = { subject: 'Maths', score: 60, maximumScore: 100, assessedAt: '2026-01-10' };

    it('accepts parts that add up to at most the whole, allowing for float error', () => {
      const topics = [
        { topic: 'A', score: 0.1, maximumScore: 0.1 },
        { topic: 'B', score: 0.2, maximumScore: 0.2 },
      ];
      expect(messages({ ...paper, score: 0.3, maximumScore: 0.3, topics })).toEqual([]);
    });

    it('rejects parts that exceed the whole, which would double-count marks', () => {
      const topics = [
        { topic: 'Algebra', score: 40, maximumScore: 60 },
        { topic: 'Geometry', score: 30, maximumScore: 60 },
      ];
      expect(messages({ ...paper, topics })).toEqual([
        'topics: topic maximum scores add up to 120, more than the overall maximum of 100',
        'topics: topic scores add up to 70, more than the overall score of 60',
      ]);
    });

    it('rejects repeated topics and scores without a maximum', () => {
      const topics = [{ topic: 'Algebra', score: 5 }, { topic: ' algebra' }];
      expect(messages({ ...paper, topics })).toEqual([
        'topics.0.maximumScore: is required when score is given',
        'topics.1.topic: is listed more than once',
      ]);
    });
  });
});

describe('reference data', () => {
  it('is internally consistent', () => {
    const codes = QUALIFICATIONS.map((item) => qualificationSchema.parse(item).code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const board of EXAM_BOARDS) {
      expect(codes).toEqual(expect.arrayContaining(board.qualifications));
    }
  });

  it('finds qualifications by code or name', () => {
    expect(findQualification('A Level')?.code).toBe('a-level');
    expect(findQualification('International GCSE')?.code).toBe('igcse');
    expect(findQualification('Basket weaving')).toBeUndefined();
  });
});
