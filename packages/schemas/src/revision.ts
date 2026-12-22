import { z } from 'zod';
import { attentionStatusSchema } from './progress.js';
import { calendarDaySchema, idSchema, nameSchema } from './primitives.js';

export const userPrioritySchema = z.enum(['low', 'normal', 'high']);
export type UserPriority = z.infer<typeof userPrioritySchema>;

export const revisionActivitySchema = z.enum(['diagnose', 'relearn', 'practise', 'maintain']);
/**
 * - `diagnose`: too little evidence; check what the student knows first.
 * - `relearn`: revisit the material.
 * - `practise`: apply it with questions.
 * - `maintain`: light review to keep it fresh.
 */
export type RevisionActivity = z.infer<typeof revisionActivitySchema>;

export const priorityFactorSchema = z.object({
  /** 0 (no pressure to revise) to 1 (maximum pressure). */
  value: z.number().min(0).max(1),
  /** Share of the total score this factor controls. */
  weight: z.number().min(0).max(1),
  /** Points added to the score: value × weight × 100. */
  points: z.number(),
  explanation: z.string(),
});
export type PriorityFactor = z.infer<typeof priorityFactorSchema>;

export const revisionPrioritySchema = z.object({
  rank: z.int().positive(),
  subject: z.string(),
  topic: z.string(),
  /** 0 to 100; higher means revise sooner. Only meaningful relative to other topics. */
  score: z.number().min(0).max(100),
  level: z.enum(['high', 'medium', 'low']),
  activity: revisionActivitySchema,
  status: attentionStatusSchema,
  nextAssessmentDate: calendarDaySchema.nullable(),
  factors: z.object({
    performance: priorityFactorSchema,
    trend: priorityFactorSchema,
    staleness: priorityFactorSchema,
    upcomingAssessment: priorityFactorSchema,
    userPriority: priorityFactorSchema,
  }),
  explanation: z.string(),
});
export type RevisionPriority = z.infer<typeof revisionPrioritySchema>;

const DAYS_OF_WEEK = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
export const dayOfWeekSchema = z.enum(DAYS_OF_WEEK);
export type DayOfWeek = z.infer<typeof dayOfWeekSchema>;

const minutesPerDay = z.int().min(0).max(1440);

export const availabilitySchema = z.strictObject({
  /** Minutes available on each day of the week. Missing days mean no study. */
  weekly: z.partialRecord(dayOfWeekSchema, minutesPerDay),
  /** Exceptions for specific dates, e.g. `{ "2026-05-04": 0 }` for a day off. */
  overrides: z.record(calendarDaySchema, minutesPerDay).optional(),
});
export type Availability = z.infer<typeof availabilitySchema>;

export const taskStatusSchema = z.enum(['pending', 'completed', 'skipped', 'missed']);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const revisionTaskSchema = z.strictObject({
  id: idSchema,
  subject: nameSchema,
  topic: nameSchema,
  date: calendarDaySchema,
  minutes: z.int().positive(),
  activity: revisionActivitySchema,
  status: taskStatusSchema,
  priorityScore: z.number(),
  reason: z.string(),
  /** The day the task was first planned for, if it has been moved. */
  originalDate: calendarDaySchema.nullable(),
  completedOn: calendarDaySchema.nullable(),
  /** Time actually spent, if the student reported it. */
  actualMinutes: z.int().nonnegative().nullable(),
});
export type RevisionTask = z.infer<typeof revisionTaskSchema>;

export const revisionPlanSchema = z.strictObject({
  id: idSchema,
  studentId: idSchema,
  startDate: calendarDaySchema,
  endDate: calendarDaySchema,
  availability: availabilitySchema,
  tasks: z.array(revisionTaskSchema),
  allocation: z.array(
    z.strictObject({ subject: z.string(), topic: z.string(), minutes: z.int().nonnegative() }),
  ),
  /** Available time that could not be filled without breaking a scheduling rule. */
  unusedMinutes: z.int().nonnegative(),
});
export type RevisionPlan = z.infer<typeof revisionPlanSchema>;

export const taskUpdateSchema = z.strictObject({
  status: z.enum(['pending', 'completed', 'skipped']),
  actualMinutes: z.int().nonnegative().max(1440).nullish(),
});
export type TaskUpdate = z.infer<typeof taskUpdateSchema>;
