import { normaliseAssessment, type Assessment, type AssessmentInput } from '@openstudy/schemas';

let nextId = 0;

export function assessment(input: Partial<AssessmentInput> = {}): Assessment {
  nextId += 1;
  return normaliseAssessment(
    {
      subject: 'Chemistry',
      topic: input.topics ? undefined : 'Energetics',
      score: 70,
      maximumScore: 100,
      assessedAt: '2026-06-01',
      ...input,
    },
    { id: input.id ?? `a${String(nextId).padStart(4, '0')}`, studentId: 'student' },
  );
}

/** One assessment out of 100 per [date, score] pair. */
export function series(...results: [date: string, score: number | null][]): Assessment[] {
  return results.map(([assessedAt, score]) => assessment({ assessedAt, score }));
}
