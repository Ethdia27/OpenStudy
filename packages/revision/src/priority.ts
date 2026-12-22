import type { AnalyticsConfig } from '@openstudy/analytics';
import { assessTopicAttention, clamp, countDays, round, topicKey } from '@openstudy/analytics';
import type {
  PriorityFactor,
  RevisionActivity,
  RevisionPriority,
  StudentProgress,
  TopicProgress,
  TopicRef,
  UpcomingAssessment,
  UserPriority,
} from '@openstudy/schemas';
import { compareStrings, daysBetween } from '@openstudy/schemas';
import type { RevisionConfig } from './config.js';
import { assessmentDatesFor, proximity } from './upcoming.js';

export interface PriorityOptions {
  config: RevisionConfig;
  analyticsConfig: AnalyticsConfig;
  upcomingAssessments?: readonly UpcomingAssessment[];
  /** Topics the student or teacher has marked as more or less important. */
  userPriorities?: readonly (TopicRef & { priority: UserPriority })[];
}

/** Performance pressure assumed for a topic nothing is known about. */
const UNKNOWN_PERFORMANCE_PRESSURE = 0.25;
/** Scores at which a level begins, chosen for the default factor weights. */
const HIGH_FROM = 40;
const MEDIUM_FROM = 25;

const TREND_PRESSURE = { declining: 1, stable: 0.5, insufficient_data: 0.5, improving: 0 };
const USER_PRESSURE: Record<UserPriority, number> = { low: 0, normal: 0.5, high: 1 };

/** Ranks every topic by how much it would benefit from revision now. */
export function prioritiseRevision(
  progress: StudentProgress,
  options: PriorityOptions,
): RevisionPriority[] {
  const { config, analyticsConfig, upcomingAssessments = [], userPriorities = [] } = options;
  const chosen = new Map(userPriorities.map((item) => [topicKey(item), item.priority]));

  return progress.subjects
    .flatMap((subject) =>
      subject.topics.map((topic) => {
        const nextAssessmentDate =
          assessmentDatesFor(topic, upcomingAssessments).find((date) => date >= progress.asOf) ??
          null;
        const factors = {
          performance: performanceFactor(topic, config),
          trend: factor(
            TREND_PRESSURE[topic.trend.direction],
            config.factorWeights.trend,
            topic.trend.explanation,
          ),
          staleness: stalenessFactor(topic, config),
          upcomingAssessment: upcomingFactor(progress.asOf, nextAssessmentDate, config),
          userPriority: userFactor(chosen.get(topicKey(topic)) ?? 'normal', config),
        };
        const score = round(
          Object.values(factors).reduce((sum, item) => sum + item.value * item.weight * 100, 0),
          1,
        );
        const activity = chooseActivity(topic, config);
        return {
          subject: topic.subject,
          topic: topic.topic,
          score,
          level: score >= HIGH_FROM ? 'high' : score >= MEDIUM_FROM ? 'medium' : 'low',
          activity,
          status: assessTopicAttention(
            topic,
            subject.weightedPerformance,
            analyticsConfig.attention,
          ).status,
          nextAssessmentDate,
          factors,
          explanation: explain(factors),
        } satisfies Omit<RevisionPriority, 'rank'>;
      }),
    )
    .sort((a, b) => b.score - a.score || compareStrings(topicKey(a), topicKey(b)))
    .map((priority, index) => ({ rank: index + 1, ...priority }));
}

function factor(value: number, weight: number, explanation: string): PriorityFactor {
  return {
    value: round(clamp(value, 0, 1), 3),
    weight: round(weight, 4),
    points: round(clamp(value, 0, 1) * weight * 100, 1),
    explanation,
  };
}

/**
 * Pressure from the gap to the target mastery. With little evidence this is mixed
 * with a neutral value, so one poor result cannot make a topic look weak and one
 * good result cannot make it look finished.
 */
function performanceFactor(topic: TopicProgress, config: RevisionConfig): PriorityFactor {
  const weight = config.factorWeights.performance;
  const estimate = topic.mastery.estimate;
  if (estimate === null) {
    return factor(UNKNOWN_PERFORMANCE_PRESSURE, weight, 'There are no results for this topic yet.');
  }
  const gap = clamp((config.targetMastery - estimate) / config.targetMastery, 0, 1);
  const evidence = Math.min(1, topic.assessmentCount / config.fullEvidenceAssessments);
  const value = evidence * gap + (1 - evidence) * UNKNOWN_PERFORMANCE_PRESSURE;
  const target = `Estimated mastery is ${estimate}, against a target of ${config.targetMastery}.`;
  return factor(
    value,
    weight,
    evidence < 1 ? `${target} Counted in part because there are few results.` : target,
  );
}

function stalenessFactor(topic: TopicProgress, config: RevisionConfig): PriorityFactor {
  const weight = config.factorWeights.staleness;
  const latest = topic.latestAssessment;
  if (!latest) return factor(1, weight, 'This topic has never been assessed.');
  return factor(
    latest.ageDays / config.staleAfterDays,
    weight,
    `Last assessed ${countDays(latest.ageDays)} ago.`,
  );
}

function upcomingFactor(asOf: string, date: string | null, config: RevisionConfig): PriorityFactor {
  const weight = config.factorWeights.upcomingAssessment;
  if (date === null) return factor(0, weight, 'No upcoming assessment covers this topic.');
  return factor(
    proximity(asOf, date, config.assessmentHorizonDays),
    weight,
    `Next assessed in ${countDays(daysBetween(asOf, date))}, on ${date}.`,
  );
}

function userFactor(priority: UserPriority, config: RevisionConfig): PriorityFactor {
  return factor(
    USER_PRESSURE[priority],
    config.factorWeights.userPriority,
    `Set to ${priority} priority.`,
  );
}

function chooseActivity(topic: TopicProgress, config: RevisionConfig): RevisionActivity {
  if (topic.assessmentCount < config.fullEvidenceAssessments) return 'diagnose';
  switch (topic.mastery.level) {
    case 'emerging':
      return 'relearn';
    case 'strong':
      return 'maintain';
    default:
      return 'practise';
  }
}

/** The two factors that add most, in words. */
function explain(factors: RevisionPriority['factors']): string {
  return Object.values(factors)
    .filter((item) => item.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, 2)
    .map((item) => item.explanation)
    .join(' ');
}
