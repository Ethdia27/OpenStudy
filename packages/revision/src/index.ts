export {
  DEFAULT_REVISION_CONFIG,
  resolveRevisionConfig,
  type RevisionConfig,
} from './config.js';
export { prioritiseRevision, type PriorityOptions } from './priority.js';
export {
  RevisionPlanError,
  allocateMinutes,
  availableMinutes,
  createRevisionPlan,
  reschedulePlan,
  summarisePlan,
  updateTask,
  type CreatePlanOptions,
  type PlanProgress,
  type ReschedulePlanOptions,
  type SchedulingContext,
  type SchedulingRule,
} from './schedule.js';
