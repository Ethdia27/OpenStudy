import type { StudentProgress, TopicAttention, TopicProgress } from '@openstudy/schemas';
import { compareStrings, nameKey } from '@openstudy/schemas';
import type { AnalyticsConfig } from './config.js';
import { round } from './math.js';

/**
 * Decides whether a topic deserves attention.
 *
 * A topic is only said to need attention when several results are low. A single
 * poor result puts it on watch and says why.
 */
export function assessTopicAttention(
  topic: TopicProgress,
  subjectPerformance: number | null,
  config: AnalyticsConfig['attention'],
): TopicAttention {
  const { performanceThreshold, minimumAssessments, relativeGap } = config;
  const performance = topic.weightedPerformance;
  const reasons: string[] = [];
  let status: TopicAttention['status'] = 'on_track';

  if (performance === null) {
    status = 'not_enough_evidence';
    reasons.push('This topic has no results yet.');
  } else {
    const lowResults = topic.history.filter(
      (point) => point.percentage < performanceThreshold,
    ).length;

    if (performance < performanceThreshold) {
      if (lowResults >= minimumAssessments) {
        status = 'needs_attention';
        reasons.push(
          `Weighted performance is ${performance}%, below ${performanceThreshold}%, with ${lowResults} low results.`,
        );
      } else {
        status = 'watch';
        reasons.push(
          `Weighted performance is ${performance}%, but only ${lowResults} ${lowResults === 1 ? 'result is' : 'results are'} low. Another assessment would help.`,
        );
      }
    } else if (topic.assessmentCount < minimumAssessments) {
      status = 'not_enough_evidence';
      reasons.push(`Only ${topic.assessmentCount} result so far.`);
    } else if (
      subjectPerformance !== null &&
      subjectPerformance - performance >= relativeGap
    ) {
      status = 'watch';
      reasons.push(
        `${round(subjectPerformance - performance, 1)} points below the subject as a whole.`,
      );
    }

    if (topic.trend.direction === 'declining') {
      if (status === 'on_track') status = 'watch';
      reasons.push(topic.trend.explanation);
    }
    if (status === 'on_track') reasons.push(`Weighted performance is ${performance}%.`);
  }

  return {
    subject: topic.subject,
    topic: topic.topic,
    status,
    weightedPerformance: performance,
    masteryEstimate: topic.mastery.estimate,
    assessmentCount: topic.assessmentCount,
    trend: topic.trend.direction,
    confidence: topic.confidence.level,
    reasons,
  };
}

const STATUS_ORDER: Record<TopicAttention['status'], number> = {
  needs_attention: 0,
  watch: 1,
  not_enough_evidence: 2,
  on_track: 3,
};

/** Every topic's attention status, most urgent first. */
export function rankTopicsByAttention(
  progress: StudentProgress,
  config: AnalyticsConfig['attention'],
): TopicAttention[] {
  return progress.subjects
    .flatMap((subject) =>
      subject.topics.map((topic) =>
        assessTopicAttention(topic, subject.weightedPerformance, config),
      ),
    )
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        (a.weightedPerformance ?? 101) - (b.weightedPerformance ?? 101) ||
        compareStrings(nameKey(a.subject), nameKey(b.subject)) ||
        compareStrings(nameKey(a.topic), nameKey(b.topic)),
    );
}

/** Topics that need attention or are worth watching, most urgent first. */
export function findWeakTopics(
  progress: StudentProgress,
  config: AnalyticsConfig['attention'],
): TopicAttention[] {
  return rankTopicsByAttention(progress, config).filter(
    (topic) => topic.status === 'needs_attention' || topic.status === 'watch',
  );
}
