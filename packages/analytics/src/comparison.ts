import type { Assessment, AssessmentComparison, TopicResult } from '@openstudy/schemas';
import { daysBetween, nameKey } from '@openstudy/schemas';
import { sortChronologically } from './evidence.js';
import { calculatePercentage, round } from './math.js';

/** Thrown when two assessments cannot be compared meaningfully. */
export class ComparisonError extends Error {
  override readonly name = 'ComparisonError';
}

/** Compares two results in the same subject. The order of the arguments is irrelevant. */
export function compareAssessments(a: Assessment, b: Assessment): AssessmentComparison {
  if (nameKey(a.subject) !== nameKey(b.subject)) {
    throw new ComparisonError('Only assessments in the same subject can be compared.');
  }
  const [earlier, later] = sortChronologically([a, b]) as [Assessment, Assessment];
  if (earlier.score === null || later.score === null) {
    throw new ComparisonError('Both assessments need a result before they can be compared.');
  }
  const earlierPercentage = calculatePercentage(earlier.score, earlier.maximumScore);
  const laterPercentage = calculatePercentage(later.score, later.maximumScore);

  const caveats: string[] = [];
  if (earlier.assessmentType !== later.assessmentType) {
    caveats.push('The assessments are of different types.');
  }
  if (earlier.difficulty === null || later.difficulty === null) {
    caveats.push('Difficulty is not recorded for both assessments.');
  } else if (earlier.difficulty !== later.difficulty) {
    caveats.push('The assessments differ in difficulty.');
  }
  const topicSet = (assessment: Assessment) =>
    assessment.topics
      .map((result) => nameKey(result.topic))
      .sort()
      .join('\u0000');
  if (topicSet(earlier) !== topicSet(later)) {
    caveats.push('The assessments cover different topics.');
  }

  return {
    earlier: {
      assessmentId: earlier.id,
      assessedAt: earlier.assessedAt,
      percentage: round(earlierPercentage, 1),
    },
    later: {
      assessmentId: later.id,
      assessedAt: later.assessedAt,
      percentage: round(laterPercentage, 1),
    },
    daysApart: daysBetween(earlier.assessedAt, later.assessedAt),
    change: round(laterPercentage - earlierPercentage, 1),
    topics: earlier.topics.flatMap((before) => {
      const after = later.topics.find((item) => nameKey(item.topic) === nameKey(before.topic));
      const from = topicPercentage(before);
      const to = after ? topicPercentage(after) : null;
      if (from === null || to === null) return [];
      return [
        {
          topic: before.topic,
          earlierPercentage: round(from, 1),
          laterPercentage: round(to, 1),
          change: round(to - from, 1),
        },
      ];
    }),
    caveats,
  };
}

function topicPercentage(result: TopicResult): number | null {
  return result.score === null || result.maximumScore === null
    ? null
    : calculatePercentage(result.score, result.maximumScore);
}
