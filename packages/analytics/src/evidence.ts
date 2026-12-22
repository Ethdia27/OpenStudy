import type { Assessment, Evidence, TopicResult } from '@openstudy/schemas';
import { compareStrings, daysBetween, nameKey, toCalendarDay } from '@openstudy/schemas';
import type { AnalyticsConfig } from './config.js';
import { calculatePercentage, clamp, recencyWeight } from './math.js';

/** Evidence before output rounding, plus the values that depend on the whole set. */
export type RawEvidence = Omit<Evidence, 'influence'>;

export interface CollectedEvidence {
  /** Oldest first. */
  evidence: RawEvidence[];
  missingResultCount: number;
}

/** Oldest first. Ties are broken by time of day and then ID, so order is reproducible. */
export function sortChronologically(assessments: readonly Assessment[]): Assessment[] {
  return [...assessments].sort(
    (a, b) =>
      compareStrings(toCalendarDay(a.assessedAt), toCalendarDay(b.assessedAt)) ||
      Date.parse(a.assessedAt) - Date.parse(b.assessedAt) ||
      compareStrings(a.id, b.id),
  );
}

/** Assessments on or before a day. Anything later is ignored, not guessed at. */
export function assessmentsAsOf(assessments: readonly Assessment[], asOf: string): Assessment[] {
  const day = toCalendarDay(asOf);
  return assessments.filter((assessment) => toCalendarDay(assessment.assessedAt) <= day);
}

/** Overall results for one subject. Each assessment counts exactly once. */
export function collectSubjectEvidence(
  assessments: readonly Assessment[],
  subject: string,
  asOf: string,
  config: AnalyticsConfig,
): CollectedEvidence {
  return collect(assessments, subject, asOf, config, (assessment) =>
    assessment.score === null
      ? 'missing'
      : {
          score: assessment.score,
          maximumScore: assessment.maximumScore,
          difficulty: assessment.difficulty,
          source: 'direct',
          share: 1,
        },
  );
}

/** Results for one topic, taken from topic marks where they exist. */
export function collectTopicEvidence(
  assessments: readonly Assessment[],
  subject: string,
  topic: string,
  asOf: string,
  config: AnalyticsConfig,
): CollectedEvidence {
  const key = nameKey(topic);
  return collect(assessments, subject, asOf, config, (assessment) => {
    const result = assessment.topics.find((item) => nameKey(item.topic) === key);
    return result ? readTopicResult(assessment, result) : 'not_covered';
  });
}

interface Marks {
  score: number;
  maximumScore: number;
  difficulty: number | null;
  source: Evidence['source'];
  share: number;
}

function readTopicResult(assessment: Assessment, result: TopicResult): Marks | 'missing' {
  const difficulty = result.difficulty ?? assessment.difficulty;
  if (result.maximumScore !== null) {
    if (result.score === null) return 'missing';
    const { score, maximumScore } = result;
    return { score, maximumScore, difficulty, source: 'direct', share: 1 };
  }
  if (assessment.score === null) return 'missing';

  // The topic has no marks of its own. Marks already claimed by other topics say
  // nothing about this one, so only the remainder is used, split between every
  // topic in the same position.
  let score = assessment.score;
  let maximumScore = assessment.maximumScore;
  let unmarkedTopics = 0;
  for (const other of assessment.topics) {
    if (other.maximumScore === null) unmarkedTopics += 1;
    else {
      // If a marked topic has no result, the overall score cannot be divided up.
      if (other.score === null) return 'missing';
      score -= other.score;
      maximumScore -= other.maximumScore;
    }
  }
  if (maximumScore <= 1e-6) return 'missing';
  score = clamp(score, 0, maximumScore);
  return { score, maximumScore, difficulty, source: 'inferred', share: 1 / unmarkedTopics };
}

function collect(
  assessments: readonly Assessment[],
  subject: string,
  asOf: string,
  config: AnalyticsConfig,
  read: (assessment: Assessment) => Marks | 'missing' | 'not_covered',
): CollectedEvidence {
  const subjectKey = nameKey(subject);
  const evidence: RawEvidence[] = [];
  let missingResultCount = 0;

  const relevant = assessmentsAsOf(assessments, asOf).filter(
    (assessment) => nameKey(assessment.subject) === subjectKey,
  );
  for (const assessment of sortChronologically(relevant)) {
    const marks = read(assessment);
    if (marks === 'not_covered') continue;
    if (marks === 'missing') {
      missingResultCount += 1;
      continue;
    }
    const ageDays = daysBetween(assessment.assessedAt, asOf);
    const weights = {
      recency: recencyWeight(ageDays, config.recencyHalfLifeDays),
      assessmentType: config.assessmentTypeWeights[assessment.assessmentType] ?? 1,
      assessment: assessment.weight,
      share: marks.share,
    };
    evidence.push({
      assessmentId: assessment.id,
      title: assessment.title,
      assessedAt: assessment.assessedAt,
      assessmentType: assessment.assessmentType,
      percentage: clamp(calculatePercentage(marks.score, marks.maximumScore), 0, 100),
      score: marks.score,
      maximumScore: marks.maximumScore,
      difficulty: marks.difficulty,
      source: marks.source,
      ageDays,
      weights,
      weight: weights.recency * weights.assessmentType * weights.assessment * weights.share,
    });
  }
  return { evidence, missingResultCount };
}

/** Everything in an evidence weight except recency. */
export function baseWeight(evidence: RawEvidence): number {
  const { assessmentType, assessment, share } = evidence.weights;
  return assessmentType * assessment * share;
}

/**
 * Evidence weights measured from the latest result instead of from `asOf`.
 *
 * Moving the reference day multiplies every weight by the same constant, which
 * cancels out in a weighted mean. Using the latest result keeps the numbers away
 * from zero, so very old data or a very short half-life cannot underflow.
 */
export function relativeWeights(evidence: readonly RawEvidence[], halfLifeDays: number): number[] {
  const latestAge = evidence.at(-1)?.ageDays ?? 0;
  return evidence.map(
    (item) => baseWeight(item) * recencyWeight(item.ageDays - latestAge, halfLifeDays),
  );
}
