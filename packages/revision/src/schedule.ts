import { topicKey } from '@openstudy/analytics';
import type {
  Availability,
  DayOfWeek,
  RevisionPlan,
  RevisionPriority,
  RevisionTask,
  TaskUpdate,
  UpcomingAssessment,
} from '@openstudy/schemas';
import { addDays, compareStrings, createId, daysBetween, toCalendarDay } from '@openstudy/schemas';
import type { RevisionConfig } from './config.js';
import { assessmentDatesFor, proximity } from './upcoming.js';

/** Thrown when a plan cannot be created or changed as requested. */
export class RevisionPlanError extends Error {
  override readonly name = 'RevisionPlanError';
}

export interface SchedulingContext {
  subject: string;
  topic: string;
  date: string;
  minutes: number;
  /** Tasks already placed in the plan. */
  tasks: readonly RevisionTask[];
}

/** An extra scheduling rule. Return false to keep a topic off a day. */
export type SchedulingRule = (context: SchedulingContext) => boolean;

interface SchedulingOptions {
  config: RevisionConfig;
  upcomingAssessments?: readonly UpcomingAssessment[];
  canSchedule?: SchedulingRule;
}

export interface CreatePlanOptions extends SchedulingOptions {
  studentId: string;
  priorities: readonly RevisionPriority[];
  availability: Availability;
  startDate: string;
  /** Inclusive. */
  endDate: string;
  planId?: string;
  /** Override to make task IDs reproducible. */
  createTaskId?: () => string;
}

const MAXIMUM_PLAN_DAYS = 366;

// Index 0 is Sunday, matching Date.prototype.getUTCDay.
const DAY_NAMES: readonly DayOfWeek[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

/** Study minutes available on a day. Date overrides beat the weekly pattern. */
export function availableMinutes(availability: Availability, date: string): number {
  const weekday = DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
  return availability.overrides?.[date] ?? availability.weekly[weekday] ?? 0;
}

/**
 * Builds a plan day by day.
 *
 * Each session goes to the topic with the highest `score / (sessions so far + 1)`,
 * the highest-averages rule used to share out seats in proportion to votes. Time
 * therefore ends up roughly proportional to priority, and lower priorities still
 * get a turn. Scores are updated as upcoming assessments get closer.
 */
export function createRevisionPlan(options: CreatePlanOptions): RevisionPlan {
  const { config, availability, upcomingAssessments = [], canSchedule } = options;
  const createTaskId = options.createTaskId ?? createId;
  const startDate = toCalendarDay(options.startDate);
  const endDate = toCalendarDay(options.endDate);
  const dayCount = daysBetween(startDate, endDate) + 1;
  if (dayCount < 1) throw new RevisionPlanError('endDate must not be before startDate.');
  if (dayCount > MAXIMUM_PLAN_DAYS) {
    throw new RevisionPlanError(`A plan can cover at most ${MAXIMUM_PLAN_DAYS} days.`);
  }

  const candidates = options.priorities.slice(0, config.maximumTopics).map((priority) => ({
    priority,
    assessmentDates: assessmentDatesFor(priority, upcomingAssessments),
    baseScore:
      priority.score - priority.factors.upcomingAssessment.value * upcomingWeight(config),
    sessions: 0,
    lastDate: null as string | null,
  }));

  const tasks: RevisionTask[] = [];
  let unusedMinutes = 0;

  for (let offset = 0; offset < dayCount; offset++) {
    const date = addDays(startDate, offset);
    let remaining = availableMinutes(availability, date);

    while (remaining >= config.minimumSessionMinutes) {
      const minutes = Math.min(config.sessionMinutes, remaining);
      let best: { candidate: (typeof candidates)[number]; claim: number } | null = null;

      for (const candidate of candidates) {
        const { priority, assessmentDates, lastDate } = candidate;
        if (lastDate !== null && daysBetween(lastDate, date) < config.minimumGapDays) continue;
        if (assessmentsAreOver(assessmentDates, date)) continue;
        const { subject, topic } = priority;
        if (canSchedule && !canSchedule({ subject, topic, date, minutes, tasks })) continue;

        const next = assessmentDates.find((assessmentDate) => assessmentDate > date);
        const score =
          candidate.baseScore +
          proximity(date, next, config.assessmentHorizonDays) * upcomingWeight(config);
        const claim = score / (candidate.sessions + 1);
        // Strictly greater: on a tie the higher-ranked topic, seen first, wins.
        if (claim > 0 && (best === null || claim > best.claim)) best = { candidate, claim };
      }

      if (best === null) break;
      const { priority } = best.candidate;
      tasks.push({
        id: createTaskId(),
        subject: priority.subject,
        topic: priority.topic,
        date,
        minutes,
        activity: priority.activity,
        status: 'pending',
        priorityScore: priority.score,
        reason: priority.explanation,
        originalDate: null,
        completedOn: null,
        actualMinutes: null,
      });
      best.candidate.sessions += 1;
      best.candidate.lastDate = date;
      remaining -= minutes;
    }
    unusedMinutes += remaining;
  }

  return {
    id: options.planId ?? createId(),
    studentId: options.studentId,
    startDate,
    endDate,
    availability,
    tasks,
    allocation: allocateMinutes(tasks),
    unusedMinutes,
  };
}

function upcomingWeight(config: RevisionConfig): number {
  return config.factorWeights.upcomingAssessment * 100;
}

/** True once every assessment covering a topic has taken place. */
function assessmentsAreOver(assessmentDates: readonly string[], date: string): boolean {
  const last = assessmentDates.at(-1);
  return last !== undefined && last <= date;
}

function isActive(task: RevisionTask): boolean {
  return task.status === 'pending' || task.status === 'completed';
}

/** Active minutes per topic, largest first. Skipped and missed tasks do not count. */
export function allocateMinutes(tasks: readonly RevisionTask[]): RevisionPlan['allocation'] {
  const totals = new Map<string, RevisionPlan['allocation'][number]>();
  for (const task of tasks.filter(isActive)) {
    const key = topicKey(task);
    const entry = totals.get(key) ?? { subject: task.subject, topic: task.topic, minutes: 0 };
    entry.minutes += task.minutes;
    totals.set(key, entry);
  }
  return [...totals.entries()]
    .sort(([keyA, a], [keyB, b]) => b.minutes - a.minutes || compareStrings(keyA, keyB))
    .map(([, entry]) => entry);
}

/** Returns a copy of the plan with one task updated. */
export function updateTask(
  plan: RevisionPlan,
  taskId: string,
  update: TaskUpdate & { on: string },
): RevisionPlan {
  if (!plan.tasks.some((task) => task.id === taskId)) {
    throw new RevisionPlanError(`The plan has no task with ID "${taskId}".`);
  }
  const completed = update.status === 'completed';
  const tasks = plan.tasks.map((task) =>
    task.id === taskId
      ? {
          ...task,
          status: update.status,
          completedOn: completed ? toCalendarDay(update.on) : null,
          actualMinutes: completed ? (update.actualMinutes ?? null) : null,
        }
      : task,
  );
  return { ...plan, tasks, allocation: allocateMinutes(tasks) };
}

export interface ReschedulePlanOptions extends SchedulingOptions {
  /** Pending tasks before this day are moved to this day or later. */
  asOf: string;
  /** Replaces the plan's availability from now on. */
  availability?: Availability;
}

/**
 * Moves overdue tasks into free time, most important first. Completed, skipped and
 * future tasks stay where they are, so the student's plan changes as little as
 * possible. Tasks that no longer fit are marked `missed`.
 */
export function reschedulePlan(plan: RevisionPlan, options: ReschedulePlanOptions): RevisionPlan {
  const { config, upcomingAssessments = [], canSchedule } = options;
  const availability = options.availability ?? plan.availability;
  const asOf = toCalendarDay(options.asOf);
  const firstDay = asOf > plan.startDate ? asOf : plan.startDate;

  const overdue = plan.tasks
    .filter((task) => task.status === 'pending' && task.date < asOf)
    .sort(
      (a, b) =>
        b.priorityScore - a.priorityScore ||
        compareStrings(a.date, b.date) ||
        compareStrings(a.id, b.id),
    );
  const tasks = plan.tasks.filter((task) => !overdue.includes(task));

  const freeMinutes = new Map<string, number>();
  for (let date = firstDay; date <= plan.endDate; date = addDays(date, 1)) {
    const used = tasks
      .filter((task) => task.date === date && isActive(task))
      .reduce((sum, task) => sum + task.minutes, 0);
    freeMinutes.set(date, Math.max(0, availableMinutes(availability, date) - used));
  }

  for (const task of overdue) {
    const key = topicKey(task);
    const { subject, topic, minutes } = task;
    const assessmentDates = assessmentDatesFor(task, upcomingAssessments);
    const sameTopic = tasks.filter((other) => isActive(other) && topicKey(other) === key);
    const date = [...freeMinutes.keys()].find(
      (day) =>
        freeMinutes.get(day)! >= minutes &&
        !assessmentsAreOver(assessmentDates, day) &&
        sameTopic.every(
          (other) => Math.abs(daysBetween(other.date, day)) >= config.minimumGapDays,
        ) &&
        (canSchedule?.({ subject, topic, date: day, minutes, tasks }) ?? true),
    );
    if (date === undefined) {
      tasks.push({ ...task, status: 'missed' });
    } else {
      tasks.push({ ...task, date, originalDate: task.originalDate ?? task.date });
      freeMinutes.set(date, freeMinutes.get(date)! - minutes);
    }
  }

  tasks.sort(
    (a, b) =>
      compareStrings(a.date, b.date) ||
      b.priorityScore - a.priorityScore ||
      compareStrings(a.id, b.id),
  );
  return {
    ...plan,
    availability,
    tasks,
    allocation: allocateMinutes(tasks),
    unusedMinutes: [...freeMinutes.values()].reduce((sum, minutes) => sum + minutes, 0),
  };
}

export interface PlanProgress {
  total: number;
  completed: number;
  pending: number;
  skipped: number;
  missed: number;
  /** Pending tasks dated before the given day. */
  overdue: number;
  plannedMinutes: number;
  completedMinutes: number;
  /** Completed tasks as a share of all tasks, 0 to 1. */
  completionRate: number;
}

/** Counts how far through a plan the student is. */
export function summarisePlan(plan: RevisionPlan, asOf: string): PlanProgress {
  const count = (status: RevisionTask['status']) =>
    plan.tasks.filter((task) => task.status === status).length;
  const completed = plan.tasks.filter((task) => task.status === 'completed');
  return {
    total: plan.tasks.length,
    completed: completed.length,
    pending: count('pending'),
    skipped: count('skipped'),
    missed: count('missed'),
    overdue: plan.tasks.filter(
      (task) => task.status === 'pending' && task.date < toCalendarDay(asOf),
    ).length,
    plannedMinutes: plan.tasks.reduce((sum, task) => sum + task.minutes, 0),
    completedMinutes: completed.reduce(
      (sum, task) => sum + (task.actualMinutes ?? task.minutes),
      0,
    ),
    completionRate: plan.tasks.length === 0 ? 0 : completed.length / plan.tasks.length,
  };
}
