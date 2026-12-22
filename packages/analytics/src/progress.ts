import type {
  Assessment,
  HistoryPoint,
  Improvement,
  StudentProgress,
  SubjectProgress,
  TopicProgress,
  TopicRef,
} from '@openstudy/schemas';
import { compareStrings, nameKey, toCalendarDay } from '@openstudy/schemas';
import type { AnalyticsConfig } from './config.js';
import { assessConfidence } from './confidence.js';
import type { CollectedEvidence, RawEvidence } from './evidence.js';
import {
  assessmentsAsOf,
  baseWeight,
  collectSubjectEvidence,
  collectTopicEvidence,
  relativeWeights,
  sortChronologically,
} from './evidence.js';
import { estimateMastery } from './mastery.js';
import { clamp, mean, recencyWeight, round, weightedMean } from './math.js';
import { classifyTrend } from './trend.js';

export interface ProgressOptions {
  /** Day the analysis describes. Later assessments are ignored. */
  asOf: string;
  config: AnalyticsConfig;
  /** Topics to include even if they have never been assessed. */
  declaredTopics?: readonly TopicRef[];
}

const FORMULA =
  'sum(percentage * weight) / sum(weight), where weight = 2^(-ageDays / recencyHalfLifeDays) * assessmentTypeWeight * assessmentWeight * share';

type Performance = Omit<TopicProgress, 'subject' | 'topic' | 'mastery'>;

function describePerformance(
  { evidence, missingResultCount }: CollectedEvidence,
  asOf: string,
  config: AnalyticsConfig,
): Performance {
  const halfLife = config.recencyHalfLifeDays;
  const weights = relativeWeights(evidence, halfLife);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const performance = weightedMean(
    evidence.map((item, index) => ({ value: item.percentage, weight: weights[index]! })),
  );
  const average = mean(evidence.map((item) => item.percentage));
  const timeline = performanceTimeline(evidence, halfLife);
  const latest = evidence.at(-1);

  return {
    asOf: toCalendarDay(asOf),
    weightedPerformance: performance === null ? null : percentageOutput(performance),
    meanPerformance: average === null ? null : percentageOutput(average),
    assessmentCount: evidence.length,
    missingResultCount,
    latestAssessment: latest
      ? {
          assessmentId: latest.assessmentId,
          title: latest.title,
          assessedAt: latest.assessedAt,
          percentage: percentageOutput(latest.percentage),
          ageDays: latest.ageDays,
        }
      : null,
    trend: classifyTrend(evidence, config.trend),
    confidence: assessConfidence(evidence, config),
    improvement: measureImprovement(evidence, timeline, config.improvementPeriodDays),
    history: evidence.map((item, index): HistoryPoint => ({
      assessmentId: item.assessmentId,
      assessedAt: item.assessedAt,
      percentage: percentageOutput(item.percentage),
      weightedPerformance: percentageOutput(timeline[index]!),
    })),
    explanation: {
      summary: summarise(evidence, performance, weights, totalWeight, missingResultCount),
      formula: FORMULA,
      totalWeight: round(
        evidence.reduce((sum, item) => sum + item.weight, 0),
        6,
      ),
      evidence: evidence.map((item, index) => ({
        ...item,
        percentage: percentageOutput(item.percentage),
        score: round(item.score, 6),
        maximumScore: round(item.maximumScore, 6),
        weights: {
          recency: round(item.weights.recency, 6),
          assessmentType: item.weights.assessmentType,
          assessment: item.weights.assessment,
          share: round(item.weights.share, 6),
        },
        weight: round(item.weight, 6),
        influence: round(weights[index]! / totalWeight, 4),
      })),
    },
  };
}

function percentageOutput(value: number): number {
  return round(clamp(value, 0, 100), 1);
}

/**
 * Weighted performance immediately after each result. Because decay is
 * exponential, each step only needs the previous totals, faded by the time elapsed.
 */
function performanceTimeline(evidence: readonly RawEvidence[], halfLifeDays: number): number[] {
  let total = 0;
  let totalWeight = 0;
  let previousAge: number | null = null;
  return evidence.map((item) => {
    const fade = previousAge === null ? 1 : recencyWeight(previousAge - item.ageDays, halfLifeDays);
    const weight = baseWeight(item);
    total = total * fade + weight * item.percentage;
    totalWeight = totalWeight * fade + weight;
    previousAge = item.ageDays;
    return total / totalWeight;
  });
}

function measureImprovement(
  evidence: readonly RawEvidence[],
  timeline: readonly number[],
  periodDays: number,
): Improvement | null {
  const previousIndex = evidence.findLastIndex((item) => item.ageDays >= periodDays);
  // Without results both before and during the period there is no change to report.
  if (previousIndex === -1 || previousIndex === evidence.length - 1) return null;
  const previousPerformance = percentageOutput(timeline[previousIndex]!);
  const currentPerformance = percentageOutput(timeline.at(-1)!);
  return {
    periodDays,
    previousPerformance,
    currentPerformance,
    change: round(currentPerformance - previousPerformance, 1),
  };
}

function summarise(
  evidence: readonly RawEvidence[],
  performance: number | null,
  weights: readonly number[],
  totalWeight: number,
  missingResultCount: number,
): string {
  const missing =
    missingResultCount > 0
      ? ` ${missingResultCount} without a result ${missingResultCount === 1 ? 'was' : 'were'} left out.`
      : '';
  const latest = evidence.at(-1);
  if (performance === null || !latest) return `There are no results yet.${missing}`;
  if (evidence.length === 1) {
    return `${percentageOutput(performance)}%, from a single result on ${toCalendarDay(latest.assessedAt)}.${missing}`;
  }
  const influence = Math.round((weights.at(-1)! / totalWeight) * 100);
  return (
    `${percentageOutput(performance)}%, a weighted mean of ${evidence.length} results. ` +
    `The latest, ${percentageOutput(latest.percentage)}% on ${toCalendarDay(latest.assessedAt)}, carries ${influence}% of the weight.${missing}`
  );
}

/** Analyses one topic. Unknown topics give an empty result rather than an error. */
export function calculateTopicProgress(
  assessments: readonly Assessment[],
  ref: TopicRef,
  { asOf, config }: ProgressOptions,
): TopicProgress {
  const collected = collectTopicEvidence(assessments, ref.subject, ref.topic, asOf, config);
  return {
    subject: ref.subject,
    topic: ref.topic,
    ...describePerformance(collected, asOf, config),
    mastery: estimateMastery(collected.evidence, config),
  };
}

/** Analyses one subject from overall results, and each of its topics separately. */
export function calculateSubjectProgress(
  assessments: readonly Assessment[],
  subject: string,
  options: ProgressOptions,
): SubjectProgress {
  const { asOf, config, declaredTopics = [] } = options;
  const key = nameKey(subject);
  const inSubject = assessments.filter((assessment) => nameKey(assessment.subject) === key);
  const topics = listTopicRefs(assessmentsAsOf(inSubject, asOf), declaredTopics).filter(
    (ref) => nameKey(ref.subject) === key,
  );
  return {
    subject,
    ...describePerformance(
      collectSubjectEvidence(inSubject, subject, asOf, config),
      asOf,
      config,
    ),
    topics: topics.map((ref) =>
      calculateTopicProgress(inSubject, { subject, topic: ref.topic }, options),
    ),
  };
}

/** Analyses every subject a student has assessments or declared topics in. */
export function calculateStudentProgress(
  studentId: string,
  assessments: readonly Assessment[],
  options: ProgressOptions,
): StudentProgress {
  const current = assessmentsAsOf(assessments, options.asOf);
  const subjects = listSubjectNames(current, options.declaredTopics).map((subject) =>
    calculateSubjectProgress(current, subject, options),
  );
  const overall = mean(
    subjects.flatMap((subject) =>
      subject.weightedPerformance === null ? [] : [subject.weightedPerformance],
    ),
  );
  return {
    studentId,
    asOf: toCalendarDay(options.asOf),
    overallPerformance: overall === null ? null : percentageOutput(overall),
    assessmentCount: current.length,
    subjects,
  };
}

/**
 * Distinct subject names in alphabetical order. Names differing only in case or
 * spacing are merged, keeping the spelling that was recorded first.
 */
export function listSubjectNames(
  assessments: readonly Assessment[],
  declaredTopics: readonly TopicRef[] = [],
): string[] {
  const names = new Map<string, string>();
  for (const { subject } of [...declaredTopics, ...sortChronologically(assessments)]) {
    const key = nameKey(subject);
    if (!names.has(key)) names.set(key, subject);
  }
  return [...names.entries()].sort(([a], [b]) => compareStrings(a, b)).map(([, name]) => name);
}

/** Distinct topics, ordered by subject and then topic, merged like subject names. */
export function listTopicRefs(
  assessments: readonly Assessment[],
  declaredTopics: readonly TopicRef[] = [],
): TopicRef[] {
  const subjectNames = new Map(
    listSubjectNames(assessments, declaredTopics).map((name) => [nameKey(name), name]),
  );
  const topics = new Map<string, TopicRef>();
  const add = (subject: string, topic: string) => {
    const key = topicKey({ subject, topic });
    if (!topics.has(key)) topics.set(key, { subject: subjectNames.get(nameKey(subject))!, topic });
  };
  for (const ref of declaredTopics) add(ref.subject, ref.topic);
  for (const assessment of sortChronologically(assessments)) {
    for (const result of assessment.topics) add(assessment.subject, result.topic);
  }
  return [...topics.entries()].sort(([a], [b]) => compareStrings(a, b)).map(([, ref]) => ref);
}

/** Comparison key for a topic within a subject. */
export function topicKey(ref: TopicRef): string {
  return `${nameKey(ref.subject)}\u0000${nameKey(ref.topic)}`;
}
