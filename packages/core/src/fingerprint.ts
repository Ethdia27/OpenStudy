import type { Assessment } from '@openstudy/schemas';
import { compareStrings, nameKey, toCalendarDay } from '@openstudy/schemas';

/**
 * Identifies assessments that record the same event: same subject, day, type, title,
 * marks and topic marks. IDs and descriptive fields are ignored.
 */
export function fingerprintAssessment(assessment: Assessment): string {
  return JSON.stringify([
    nameKey(assessment.subject),
    assessment.title === null ? null : nameKey(assessment.title),
    toCalendarDay(assessment.assessedAt),
    assessment.assessmentType,
    assessment.score,
    assessment.maximumScore,
    assessment.topics
      .map((result) => [nameKey(result.topic), result.score, result.maximumScore] as const)
      .sort(([a], [b]) => compareStrings(a, b)),
  ]);
}
