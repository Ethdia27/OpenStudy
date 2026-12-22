import { OpenStudy } from '@openstudy/core';
import type { AnalyticsSettings, RevisionSettings } from '@openstudy/schemas';
import { and, eq } from 'drizzle-orm';
import type { Database } from './db/client.js';
import {
  assessments,
  revisionPlans,
  students,
  subjects,
  topics,
  upcomingAssessments,
  userSettings,
} from './db/schema.js';
import { notFound } from './errors.js';
import { PostgresStorage } from './storage.js';

/**
 * Opens a student's records on behalf of a user. Every route that touches student
 * data goes through this class, which is where ownership is enforced.
 *
 * Someone else's record gives the same "not found" as one that does not exist, so
 * responses never reveal which IDs are real.
 */
export class StudentAccess {
  readonly #storage: PostgresStorage;

  constructor(
    private readonly db: Database,
    private readonly today: (() => string) | undefined,
  ) {
    this.#storage = new PostgresStorage(db);
  }

  async byStudent(userId: string, studentId: string): Promise<OpenStudy> {
    const [student] = await this.db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.userId, userId)));
    if (!student) throw notFound('student');
    return this.#open(userId, studentId);
  }

  async byAssessment(userId: string, assessmentId: string): Promise<OpenStudy> {
    const [row] = await this.db
      .select({ studentId: students.id })
      .from(assessments)
      .innerJoin(students, eq(students.id, assessments.studentId))
      .where(and(eq(assessments.id, assessmentId), eq(students.userId, userId)));
    if (!row) throw notFound('assessment');
    return this.#open(userId, row.studentId);
  }

  async byPlan(userId: string, planId: string): Promise<OpenStudy> {
    const [row] = await this.db
      .select({ studentId: students.id })
      .from(revisionPlans)
      .innerJoin(students, eq(students.id, revisionPlans.studentId))
      .where(and(eq(revisionPlans.id, planId), eq(students.userId, userId)));
    if (!row) throw notFound('revision plan');
    return this.#open(userId, row.studentId);
  }

  async byUpcomingAssessment(userId: string, id: string): Promise<OpenStudy> {
    const [row] = await this.db
      .select({ studentId: students.id })
      .from(upcomingAssessments)
      .innerJoin(students, eq(students.id, upcomingAssessments.studentId))
      .where(and(eq(upcomingAssessments.id, id), eq(students.userId, userId)));
    if (!row) throw notFound('upcoming assessment');
    return this.#open(userId, row.studentId);
  }

  async byTopic(userId: string, topicId: string) {
    const [row] = await this.db
      .select({ studentId: students.id, subject: subjects.name, topic: topics.name })
      .from(topics)
      .innerJoin(subjects, eq(subjects.id, topics.subjectId))
      .innerJoin(students, eq(students.id, subjects.studentId))
      .where(and(eq(topics.id, topicId), eq(students.userId, userId)));
    if (!row) throw notFound('topic');
    return { study: await this.#open(userId, row.studentId), ...row };
  }

  async #open(userId: string, studentId: string): Promise<OpenStudy> {
    const settings = await readSettings(this.db, userId);
    return new OpenStudy({ studentId, storage: this.#storage, today: this.today, ...settings });
  }
}

export async function readSettings(
  db: Database,
  userId: string,
): Promise<{ analytics: AnalyticsSettings; revision: RevisionSettings }> {
  const [row] = await db
    .select({ analytics: userSettings.analytics, revision: userSettings.revision })
    .from(userSettings)
    .where(eq(userSettings.userId, userId));
  return row ?? { analytics: {}, revision: {} };
}
