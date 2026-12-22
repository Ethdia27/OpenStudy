export {
  OpenStudy,
  type AsOfOptions,
  type AssessmentFilter,
  type DuplicatePolicy,
  type ImportResult,
  type NewRevisionPlan,
  type OpenStudyOptions,
} from './openstudy.js';
export {
  DuplicateAssessmentError,
  ImportError,
  NotFoundError,
  OpenStudyError,
  ValidationError,
  type ImportRowError,
  type OpenStudyErrorCode,
  type ValidationIssue,
} from './errors.js';
export type { ImportEntry, ImportFormat, ImportOptions, ImportPreview } from './importing.js';
export {
  MemoryStorage,
  SnapshotStorage,
  WebStorage,
  type NewAssessment,
  type StorageAdapter,
  type TextStore,
} from './storage.js';
export { fingerprintAssessment } from './fingerprint.js';
export { buildReport } from './report.js';

// The most useful parts of the lower-level packages, so that most applications
// only need @openstudy/core.
export {
  DEFAULT_ANALYTICS_CONFIG,
  calculatePercentage,
  recencyWeight,
  type AnalyticsConfig,
} from '@openstudy/analytics';
export {
  DEFAULT_REVISION_CONFIG,
  allocateMinutes,
  availableMinutes,
  summarisePlan,
  type PlanProgress,
  type RevisionConfig,
  type SchedulingContext,
  type SchedulingRule,
} from '@openstudy/revision';
export * from '@openstudy/schemas';
