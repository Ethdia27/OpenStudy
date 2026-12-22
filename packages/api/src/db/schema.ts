import type {
  AnalyticsSettings,
  Assessment,
  Availability,
  RevisionSettings,
} from '@openstudy/schemas';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

// Deleting a user or student cascades to everything below it, so erasure is one
// statement and cannot leave records behind.

const id = () => uuid('id').primaryKey();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const assessmentTypeEnum = pgEnum('assessment_type', [
  'exam',
  'mock',
  'past_paper',
  'test',
  'quiz',
  'homework',
  'essay',
  'coursework',
  'practical',
  'other',
]);
export const userPriorityEnum = pgEnum('user_priority', ['low', 'normal', 'high']);
export const revisionActivityEnum = pgEnum('revision_activity', [
  'diagnose',
  'relearn',
  'practise',
  'maintain',
]);
export const taskStatusEnum = pgEnum('task_status', ['pending', 'completed', 'skipped', 'missed']);
export const keyScopeEnum = pgEnum('key_scope', ['read', 'write']);

/** An API account: an application, a school or a teacher. Not a student. */
export const users = pgTable('users', {
  id: id(),
  label: text('label'),
  createdAt: createdAt(),
});

export const apiKeys = pgTable(
  'api_keys',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label'),
    /** SHA-256 of the key. The key itself is never stored. */
    hash: text('hash').notNull().unique(),
    /** First characters of the key, so people can tell their keys apart. */
    hint: text('hint').notNull(),
    scope: keyScopeEnum('scope').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [index('api_keys_user_id').on(table.userId)],
);

export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  analytics: jsonb('analytics').$type<AnalyticsSettings>().notNull(),
  revision: jsonb('revision').$type<RevisionSettings>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const students = pgTable(
  'students',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label'),
    createdAt: createdAt(),
  },
  (table) => [index('students_user_id').on(table.userId, table.createdAt)],
);

/** Rows without a user are built in; the rest belong to the user who introduced them. */
export const qualifications = pgTable(
  'qualifications',
  {
    id: id(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    code: text('code'),
    name: text('name').notNull(),
    system: text('system'),
  },
  (table) => [
    unique('qualifications_user_id_name').on(table.userId, table.name).nullsNotDistinct(),
  ],
);

export const subjects = pgTable(
  'subjects',
  {
    id: id(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** `nameKey(name)`, which makes names unique whatever their case and spacing. */
    key: text('key').notNull(),
  },
  (table) => [unique('subjects_student_id_key').on(table.studentId, table.key)],
);

export const topics = pgTable(
  'topics',
  {
    id: id(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    key: text('key').notNull(),
    /** Registered explicitly, so kept even when nothing refers to it. */
    declared: boolean('declared').notNull().default(false),
    priority: userPriorityEnum('priority').notNull().default('normal'),
  },
  (table) => [unique('topics_subject_id_key').on(table.subjectId, table.key)],
);

export const assessments = pgTable(
  'assessments',
  {
    id: id(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    qualificationId: uuid('qualification_id').references(() => qualifications.id, {
      // Erasing an account may remove its qualifications before its assessments.
      onDelete: 'set null',
    }),
    title: text('title'),
    /** Null when there is no result. */
    score: doublePrecision('score'),
    maximumScore: doublePrecision('maximum_score').notNull(),
    /** Calendar day of `assessedAt`, for sorting and filtering. */
    assessedOn: date('assessed_on', { mode: 'string' }).notNull(),
    /** The ISO 8601 value as supplied. A timestamp column would lose its offset. */
    assessedAt: text('assessed_at').notNull(),
    assessmentType: assessmentTypeEnum('assessment_type').notNull(),
    examBoard: text('exam_board'),
    difficulty: doublePrecision('difficulty'),
    weight: doublePrecision('weight').notNull(),
    metadata: jsonb('metadata').$type<Assessment['metadata']>().notNull(),
    /** Hash of the core fingerprint, used to detect duplicates. */
    fingerprint: text('fingerprint').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('assessments_student_id_assessed_on').on(table.studentId, table.assessedOn),
    index('assessments_subject_id').on(table.subjectId),
    index('assessments_student_id_fingerprint').on(table.studentId, table.fingerprint),
    check('assessments_score_range', sql`${table.score} between 0 and ${table.maximumScore}`),
    check('assessments_maximum_score_positive', sql`${table.maximumScore} > 0`),
  ],
);

/** What an assessment says about each topic it covers. */
export const assessmentResults = pgTable(
  'assessment_results',
  {
    assessmentId: uuid('assessment_id')
      .notNull()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    score: doublePrecision('score'),
    /** Null when the topic was covered but not marked separately. */
    maximumScore: doublePrecision('maximum_score'),
    difficulty: doublePrecision('difficulty'),
  },
  (table) => [
    primaryKey({ columns: [table.assessmentId, table.topicId] }),
    index('assessment_results_topic_id').on(table.topicId),
    check(
      'assessment_results_score_range',
      sql`${table.score} between 0 and ${table.maximumScore}`,
    ),
  ],
);

export const upcomingAssessments = pgTable(
  'upcoming_assessments',
  {
    id: id(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    title: text('title'),
    date: date('date', { mode: 'string' }).notNull(),
  },
  (table) => [
    index('upcoming_assessments_student_id_date').on(table.studentId, table.date),
    index('upcoming_assessments_subject_id').on(table.subjectId),
  ],
);

export const upcomingAssessmentTopics = pgTable(
  'upcoming_assessment_topics',
  {
    upcomingAssessmentId: uuid('upcoming_assessment_id')
      .notNull()
      .references(() => upcomingAssessments.id, { onDelete: 'cascade' }),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.upcomingAssessmentId, table.topicId] }),
    index('upcoming_assessment_topics_topic_id').on(table.topicId),
  ],
);

export const revisionPlans = pgTable(
  'revision_plans',
  {
    id: id(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    availability: jsonb('availability').$type<Availability>().notNull(),
    unusedMinutes: integer('unused_minutes').notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('revision_plans_student_id').on(table.studentId, table.createdAt)],
);

export const revisionTasks = pgTable(
  'revision_tasks',
  {
    id: id(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => revisionPlans.id, { onDelete: 'cascade' }),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    minutes: integer('minutes').notNull(),
    activity: revisionActivityEnum('activity').notNull(),
    status: taskStatusEnum('status').notNull(),
    priorityScore: doublePrecision('priority_score').notNull(),
    reason: text('reason').notNull(),
    originalDate: date('original_date', { mode: 'string' }),
    completedOn: date('completed_on', { mode: 'string' }),
    actualMinutes: integer('actual_minutes'),
  },
  (table) => [
    index('revision_tasks_plan_id').on(table.planId, table.position),
    index('revision_tasks_topic_id').on(table.topicId),
  ],
);
