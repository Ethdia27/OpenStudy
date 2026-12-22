import type { TopicRef, UpcomingAssessment } from '@openstudy/schemas';
import { daysBetween, nameKey } from '@openstudy/schemas';

/** Dates, in order, of the upcoming assessments that cover a topic. */
export function assessmentDatesFor(
  ref: TopicRef,
  upcoming: readonly UpcomingAssessment[],
): string[] {
  const subject = nameKey(ref.subject);
  const topic = nameKey(ref.topic);
  return upcoming
    .filter(
      (assessment) =>
        nameKey(assessment.subject) === subject &&
        (assessment.topics.length === 0 ||
          assessment.topics.some((name) => nameKey(name) === topic)),
    )
    .map((assessment) => assessment.date)
    .sort();
}

/** 1 on the day of an assessment, falling in a straight line to 0 at the horizon. */
export function proximity(day: string, assessmentDate: string | undefined, horizonDays: number) {
  if (assessmentDate === undefined) return 0;
  const remaining = daysBetween(day, assessmentDate);
  return remaining < 0 ? 0 : Math.max(0, 1 - remaining / horizonDays);
}
