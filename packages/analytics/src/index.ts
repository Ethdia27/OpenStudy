export {
  DEFAULT_ANALYTICS_CONFIG,
  resolveAnalyticsConfig,
  type AnalyticsConfig,
} from './config.js';
export {
  calculatePercentage,
  clamp,
  countDays,
  mean,
  pairwiseTrend,
  recencyWeight,
  round,
  typicalVariation,
  weightedMean,
  type TimedValue,
} from './math.js';
export {
  assessmentsAsOf,
  collectSubjectEvidence,
  collectTopicEvidence,
  sortChronologically,
  type CollectedEvidence,
  type RawEvidence,
} from './evidence.js';
export { classifyTrend } from './trend.js';
export { assessConfidence } from './confidence.js';
export { adjustForDifficulty, estimateMastery } from './mastery.js';
export {
  calculateStudentProgress,
  calculateSubjectProgress,
  calculateTopicProgress,
  listSubjectNames,
  listTopicRefs,
  topicKey,
  type ProgressOptions,
} from './progress.js';
export { assessTopicAttention, findWeakTopics, rankTopicsByAttention } from './attention.js';
export { ComparisonError, compareAssessments } from './comparison.js';
