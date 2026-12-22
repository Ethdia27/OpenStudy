import type { AnalyticsConfig } from '@openstudy/analytics';
import {
  assessmentsAsOf,
  calculatePercentage,
  findWeakTopics,
  round,
  sortChronologically,
  topicKey,
} from '@openstudy/analytics';
import type {
  Assessment,
  PerformanceReport,
  RevisionPriority,
  StudentProgress,
  SubjectProgress,
  TopicProgress,
} from '@openstudy/schemas';
import { nameKey, toCalendarDay } from '@openstudy/schemas';

const NOTES = [
  'Weighted performance gives recent assessments more influence than older ones.',
  'Mastery estimates summarise recorded marks. They are not definitive measures of knowledge.',
  'Confidence describes how much data supports a figure, not how able the student is.',
  'Assessments without a result are listed but never counted as zero.',
];

/** Assembles a JSON report from results that have already been calculated. */
export function buildReport(
  progress: StudentProgress,
  assessments: readonly Assessment[],
  revisionPriorities: RevisionPriority[],
  config: AnalyticsConfig,
): PerformanceReport {
  const topics = progress.subjects.flatMap((subject) => subject.topics);
  // The history must use the same spelling as the figures. Otherwise a result recorded
  // under "history" counts towards "History" but is missing when listing its results.
  const subjectNames = new Map(
    progress.subjects.map(({ subject }) => [nameKey(subject), subject] as const),
  );
  const topicNames = new Map(topics.map((item) => [topicKey(item), item.topic] as const));
  return {
    schemaVersion: 1,
    studentId: progress.studentId,
    asOf: progress.asOf,
    overall: {
      performance: progress.overallPerformance,
      subjectCount: progress.subjects.length,
      topicCount: topics.length,
      assessmentCount: progress.assessmentCount,
    },
    subjects: progress.subjects.map((subject) => ({
      subject: subject.subject,
      ...summarise(subject),
      topics: subject.topics.map((topic) => ({
        topic: topic.topic,
        ...summarise(topic),
        mastery: {
          estimate: topic.mastery.estimate,
          level: topic.mastery.level,
          explanation: topic.mastery.explanation,
        },
      })),
    })),
    areasRequiringAttention: findWeakTopics(progress, config.attention),
    improvements: topics
      .flatMap((topic) =>
        topic.improvement && topic.improvement.change > 0
          ? [{ subject: topic.subject, topic: topic.topic, ...topic.improvement }]
          : [],
      )
      .sort((a, b) => b.change - a.change),
    revisionPriorities,
    assessmentHistory: sortChronologically(assessmentsAsOf(assessments, progress.asOf))
      .reverse()
      .map((assessment) => ({
        assessmentId: assessment.id,
        subject: subjectNames.get(nameKey(assessment.subject)) ?? assessment.subject,
        title: assessment.title,
        topics: assessment.topics.map(
          ({ topic }) => topicNames.get(topicKey({ subject: assessment.subject, topic })) ?? topic,
        ),
        assessedAt: assessment.assessedAt,
        assessmentType: assessment.assessmentType,
        score: assessment.score,
        maximumScore: assessment.maximumScore,
        percentage:
          assessment.score === null
            ? null
            : round(calculatePercentage(assessment.score, assessment.maximumScore), 1),
      })),
    charts: {
      subjectPerformance: progress.subjects.map((subject) => ({
        name: subject.subject,
        points: subject.history.map((point) => ({
          date: toCalendarDay(point.assessedAt),
          percentage: point.percentage,
          weightedPerformance: point.weightedPerformance,
        })),
      })),
    },
    methodology: { recencyHalfLifeDays: config.recencyHalfLifeDays, notes: NOTES },
  };
}

function summarise(progress: SubjectProgress | TopicProgress) {
  return {
    weightedPerformance: progress.weightedPerformance,
    meanPerformance: progress.meanPerformance,
    assessmentCount: progress.assessmentCount,
    missingResultCount: progress.missingResultCount,
    trend: progress.trend,
    confidence: progress.confidence,
    improvement: progress.improvement,
  };
}
