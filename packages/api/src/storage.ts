import type { NewAssessment, StorageAdapter } from '@openstudy/core';
import {
  DuplicateAssessmentError,
  NotFoundError,
  allocateMinutes,
  fingerprintAssessment,
} from '@openstudy/core';
import type {
  Assessment,
  DeclaredTopic,
  RevisionPlan,
  TopicRef,
  UpcomingAssessment,
} from '@openstudy/schemas';
import { createId, nameKey, toCalendarDay } from '@openstudy/schemas';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import type { Database } from './db/client.js';
import {
  assessmentResults,
  assessments,
  qualifications,
  revisionPlans,
  revisionTasks,
  students,
  subjects,
  topics,
  upcomingAssessmentTopics,
  upcomingAssessments,
} from './db/schema.js';

/** PostgreSQL allows 65,535 parameters per statement. */
const ROWS_PER_INSERT = 2000;

/**
 * Stores one PostgreSQL row per record, for use with `OpenStudy` from
 * `@openstudy/core`. Student and record IDs must be UUIDs, and the student must
 * already exist in the `students` table.
 */
export class PostgresStorage implements StorageAdapter {
  constructor(private readonly db: Database) {}

  async listAssessments(studentId: string): Promise<Assessment[]> {
    const [rows, results] = await Promise.all([
      this.db
        .select({
          assessment: assessments,
          subject: subjects.name,
          qualification: qualifications.name,
        })
        .from(assessments)
        .innerJoin(subjects, eq(subjects.id, assessments.subjectId))
        .leftJoin(qualifications, eq(qualifications.id, assessments.qualificationId))
        .where(eq(assessments.studentId, studentId)),
      this.db
        .select({ result: assessmentResults, topic: topics.name })
        .from(assessmentResults)
        .innerJoin(assessments, eq(assessments.id, assessmentResults.assessmentId))
        .innerJoin(topics, eq(topics.id, assessmentResults.topicId))
        .where(eq(assessments.studentId, studentId))
        .orderBy(asc(assessmentResults.position)),
    ]);
    const byAssessment = Map.groupBy(results, (row) => row.result.assessmentId);
    return rows.map(({ assessment, subject, qualification }) => ({
      id: assessment.id,
      studentId,
      subject,
      title: assessment.title,
      score: assessment.score,
      maximumScore: assessment.maximumScore,
      topics: (byAssessment.get(assessment.id) ?? []).map(({ result, topic }) => ({
        topic,
        score: result.score,
        maximumScore: result.maximumScore,
        difficulty: result.difficulty,
      })),
      assessedAt: assessment.assessedAt,
      assessmentType: assessment.assessmentType,
      examBoard: assessment.examBoard,
      qualification,
      difficulty: assessment.difficulty,
      weight: assessment.weight,
      metadata: assessment.metadata,
    }));
  }

  async insertAssessments(studentId: string, entries: readonly NewAssessment[]): Promise<void> {
    if (entries.length === 0) return;
    await this.db.transaction(async (tx) => {
      const { userId } = await lockStudent(tx, studentId);

      const existing = await tx
        .select({ id: assessments.id, fingerprint: assessments.fingerprint })
        .from(assessments)
        .where(eq(assessments.studentId, studentId));
      const ids = new Set(existing.map((row) => row.id));
      const fingerprints = new Set(existing.map((row) => row.fingerprint));
      const hashes = entries.map(({ assessment, fingerprint }) => {
        const hash = hashFingerprint(fingerprintAssessment(assessment));
        if (ids.has(assessment.id)) {
          throw new DuplicateAssessmentError(
            `An assessment with ID "${assessment.id}" already exists.`,
          );
        }
        if (fingerprint !== null && fingerprints.has(hash)) throw new DuplicateAssessmentError();
        ids.add(assessment.id);
        fingerprints.add(hash);
        return hash;
      });

      const list = entries.map((entry) => entry.assessment);
      const topicIds = await ensureTopics(
        tx,
        studentId,
        list.flatMap(({ subject, topics: results }) =>
          results.map((result) => ({ subject, topic: result.topic })),
        ),
        list.map((assessment) => assessment.subject),
      );
      const qualificationIds = await ensureQualifications(
        tx,
        userId,
        list.flatMap((assessment) => assessment.qualification ?? []),
      );

      const rows = list.map((assessment, index) => ({
        id: assessment.id,
        studentId,
        subjectId: topicIds.subject(assessment.subject),
        qualificationId:
          assessment.qualification === null
            ? null
            : qualificationIds.get(assessment.qualification)!,
        title: assessment.title,
        score: assessment.score,
        maximumScore: assessment.maximumScore,
        assessedOn: toCalendarDay(assessment.assessedAt),
        assessedAt: assessment.assessedAt,
        assessmentType: assessment.assessmentType,
        examBoard: assessment.examBoard,
        difficulty: assessment.difficulty,
        weight: assessment.weight,
        metadata: assessment.metadata,
        fingerprint: hashes[index]!,
      }));
      for (const chunk of chunks(rows)) await tx.insert(assessments).values(chunk);

      const results = list.flatMap((assessment) =>
        assessment.topics.map((result, position) => ({
          assessmentId: assessment.id,
          topicId: topicIds.topic({ subject: assessment.subject, topic: result.topic }),
          position,
          score: result.score,
          maximumScore: result.maximumScore,
          difficulty: result.difficulty,
        })),
      );
      for (const chunk of chunks(results)) await tx.insert(assessmentResults).values(chunk);
    });
  }

  async deleteAssessment(studentId: string, assessmentId: string): Promise<boolean> {
    return this.#deleteOne(studentId, async (tx) =>
      tx
        .delete(assessments)
        .where(and(eq(assessments.id, assessmentId), eq(assessments.studentId, studentId)))
        .returning({ id: assessments.id }),
    );
  }

  async listTopics(studentId: string): Promise<DeclaredTopic[]> {
    return this.db
      .select({ subject: subjects.name, topic: topics.name, priority: topics.priority })
      .from(topics)
      .innerJoin(subjects, eq(subjects.id, topics.subjectId))
      .where(and(eq(subjects.studentId, studentId), eq(topics.declared, true)))
      .orderBy(asc(subjects.key), asc(topics.key));
  }

  async saveTopic(studentId: string, topic: DeclaredTopic): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockStudent(tx, studentId);
      const ids = await ensureTopics(tx, studentId, [topic]);
      await tx
        .update(topics)
        .set({ declared: true, priority: topic.priority })
        .where(eq(topics.id, ids.topic(topic)));
    });
  }

  async listUpcomingAssessments(studentId: string): Promise<UpcomingAssessment[]> {
    const [rows, covered] = await Promise.all([
      this.db
        .select({ upcoming: upcomingAssessments, subject: subjects.name })
        .from(upcomingAssessments)
        .innerJoin(subjects, eq(subjects.id, upcomingAssessments.subjectId))
        .where(eq(upcomingAssessments.studentId, studentId))
        .orderBy(asc(upcomingAssessments.date), asc(upcomingAssessments.id)),
      this.db
        .select({ upcomingId: upcomingAssessmentTopics.upcomingAssessmentId, topic: topics.name })
        .from(upcomingAssessmentTopics)
        .innerJoin(
          upcomingAssessments,
          eq(upcomingAssessments.id, upcomingAssessmentTopics.upcomingAssessmentId),
        )
        .innerJoin(topics, eq(topics.id, upcomingAssessmentTopics.topicId))
        .where(eq(upcomingAssessments.studentId, studentId))
        .orderBy(asc(upcomingAssessmentTopics.position)),
    ]);
    return rows.map(({ upcoming, subject }) => ({
      id: upcoming.id,
      subject,
      title: upcoming.title,
      date: upcoming.date,
      topics: covered.filter((row) => row.upcomingId === upcoming.id).map((row) => row.topic),
    }));
  }

  async insertUpcomingAssessment(studentId: string, upcoming: UpcomingAssessment): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockStudent(tx, studentId);
      const { subject } = upcoming;
      const names = new Map(upcoming.topics.map((topic) => [nameKey(topic), topic]));
      const refs = [...names.values()].map((topic) => ({ subject, topic }));
      const ids = await ensureTopics(tx, studentId, refs, [subject]);
      await tx.insert(upcomingAssessments).values({
        id: upcoming.id,
        studentId,
        subjectId: ids.subject(subject),
        title: upcoming.title,
        date: upcoming.date,
      });
      if (refs.length > 0) {
        await tx.insert(upcomingAssessmentTopics).values(
          refs.map((ref, position) => ({
            upcomingAssessmentId: upcoming.id,
            topicId: ids.topic(ref),
            position,
          })),
        );
      }
    });
  }

  async deleteUpcomingAssessment(studentId: string, id: string): Promise<boolean> {
    return this.#deleteOne(studentId, async (tx) =>
      tx
        .delete(upcomingAssessments)
        .where(and(eq(upcomingAssessments.id, id), eq(upcomingAssessments.studentId, studentId)))
        .returning({ id: upcomingAssessments.id }),
    );
  }

  async listRevisionPlans(studentId: string): Promise<RevisionPlan[]> {
    const rows = await this.db
      .select()
      .from(revisionPlans)
      .where(eq(revisionPlans.studentId, studentId))
      .orderBy(desc(revisionPlans.createdAt), desc(revisionPlans.id));
    return this.#withTasks(rows);
  }

  async getRevisionPlan(studentId: string, planId: string): Promise<RevisionPlan | null> {
    const rows = await this.db
      .select()
      .from(revisionPlans)
      .where(and(eq(revisionPlans.id, planId), eq(revisionPlans.studentId, studentId)));
    return (await this.#withTasks(rows))[0] ?? null;
  }

  async saveRevisionPlan(studentId: string, plan: RevisionPlan): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockStudent(tx, studentId);
      const values = {
        startDate: plan.startDate,
        endDate: plan.endDate,
        availability: plan.availability,
        unusedMinutes: plan.unusedMinutes,
      };
      const saved = await tx
        .insert(revisionPlans)
        .values({ id: plan.id, studentId, ...values })
        .onConflictDoUpdate({
          target: revisionPlans.id,
          set: values,
          setWhere: eq(revisionPlans.studentId, studentId),
        })
        .returning({ id: revisionPlans.id });
      if (saved.length === 0) throw new NotFoundError('There is no such revision plan.');

      const ids = await ensureTopics(tx, studentId, plan.tasks);
      await tx.delete(revisionTasks).where(eq(revisionTasks.planId, plan.id));
      const rows = plan.tasks.map((task, position) => ({
        id: task.id,
        planId: plan.id,
        topicId: ids.topic(task),
        position,
        date: task.date,
        minutes: task.minutes,
        activity: task.activity,
        status: task.status,
        priorityScore: task.priorityScore,
        reason: task.reason,
        originalDate: task.originalDate,
        completedOn: task.completedOn,
        actualMinutes: task.actualMinutes,
      }));
      for (const chunk of chunks(rows)) await tx.insert(revisionTasks).values(chunk);
    });
  }

  async deleteRevisionPlan(studentId: string, planId: string): Promise<boolean> {
    return this.#deleteOne(studentId, async (tx) =>
      tx
        .delete(revisionPlans)
        .where(and(eq(revisionPlans.id, planId), eq(revisionPlans.studentId, studentId)))
        .returning({ id: revisionPlans.id }),
    );
  }

  /** Deletes the student row too; every other record cascades from it. */
  async deleteStudentData(studentId: string): Promise<void> {
    await this.db.delete(students).where(eq(students.id, studentId));
  }

  async #deleteOne(
    studentId: string,
    remove: (tx: Database) => Promise<{ id: string }[]>,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const deleted = await remove(tx);
      if (deleted.length > 0) await removeUnusedNames(tx, studentId);
      return deleted.length > 0;
    });
  }

  async #withTasks(plans: (typeof revisionPlans.$inferSelect)[]): Promise<RevisionPlan[]> {
    if (plans.length === 0) return [];
    const rows = await this.db
      .select({ task: revisionTasks, topic: topics.name, subject: subjects.name })
      .from(revisionTasks)
      .innerJoin(topics, eq(topics.id, revisionTasks.topicId))
      .innerJoin(subjects, eq(subjects.id, topics.subjectId))
      .where(
        inArray(
          revisionTasks.planId,
          plans.map((plan) => plan.id),
        ),
      )
      .orderBy(asc(revisionTasks.position));
    const byPlan = Map.groupBy(rows, (row) => row.task.planId);
    return plans.map((plan) => {
      const tasks = (byPlan.get(plan.id) ?? []).map(({ task, topic, subject }) => ({
        id: task.id,
        subject,
        topic,
        date: task.date,
        minutes: task.minutes,
        activity: task.activity,
        status: task.status,
        priorityScore: task.priorityScore,
        reason: task.reason,
        originalDate: task.originalDate,
        completedOn: task.completedOn,
        actualMinutes: task.actualMinutes,
      }));
      return {
        id: plan.id,
        studentId: plan.studentId,
        startDate: plan.startDate,
        endDate: plan.endDate,
        availability: plan.availability,
        tasks,
        allocation: allocateMinutes(tasks),
        unusedMinutes: plan.unusedMinutes,
      };
    });
  }
}

/** Makes writes for one student take turns, so duplicate checks cannot race. */
async function lockStudent(tx: Database, studentId: string): Promise<{ userId: string }> {
  const [student] = await tx
    .select({ userId: students.userId })
    .from(students)
    .where(eq(students.id, studentId))
    .for('update');
  if (!student) throw new NotFoundError('There is no such student.');
  return student;
}

/** Finds or creates subjects and topics, and returns lookups by name. */
async function ensureTopics(
  tx: Database,
  studentId: string,
  refs: readonly TopicRef[],
  extraSubjects: readonly string[] = [],
) {
  const subjectNames = new Map<string, string>();
  for (const name of [...extraSubjects, ...refs.map((ref) => ref.subject)]) {
    if (!subjectNames.has(nameKey(name))) subjectNames.set(nameKey(name), name);
  }
  const subjectRows = [...subjectNames].map(([key, name]) => ({
    id: createId(),
    studentId,
    key,
    name,
  }));
  for (const chunk of chunks(subjectRows)) {
    await tx.insert(subjects).values(chunk).onConflictDoNothing();
  }
  const subjectIds = new Map(
    (
      await tx
        .select({ id: subjects.id, key: subjects.key })
        .from(subjects)
        .where(eq(subjects.studentId, studentId))
    ).map((row) => [row.key, row.id]),
  );

  const topicRows = new Map<string, typeof topics.$inferInsert>();
  const lookupKey = (subjectId: string, topicKey: string) => `${subjectId}:${topicKey}`;
  for (const ref of refs) {
    const subjectId = subjectIds.get(nameKey(ref.subject))!;
    const key = nameKey(ref.topic);
    if (!topicRows.has(lookupKey(subjectId, key))) {
      topicRows.set(lookupKey(subjectId, key), {
        id: createId(),
        subjectId,
        key,
        name: ref.topic,
      });
    }
  }
  for (const chunk of chunks([...topicRows.values()])) {
    await tx.insert(topics).values(chunk).onConflictDoNothing();
  }
  const topicIds = new Map(
    (
      await tx
        .select({ id: topics.id, key: topics.key, subjectId: topics.subjectId })
        .from(topics)
        .innerJoin(subjects, eq(subjects.id, topics.subjectId))
        .where(eq(subjects.studentId, studentId))
    ).map((row) => [lookupKey(row.subjectId, row.key), row.id]),
  );

  return {
    subject: (name: string) => subjectIds.get(nameKey(name))!,
    topic: (ref: TopicRef) =>
      topicIds.get(lookupKey(subjectIds.get(nameKey(ref.subject))!, nameKey(ref.topic)))!,
  };
}

async function ensureQualifications(
  tx: Database,
  userId: string,
  names: readonly string[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(names)];
  const ids = new Map<string, string>();
  if (wanted.length === 0) return ids;
  const visible = () =>
    tx
      .select({ id: qualifications.id, name: qualifications.name })
      .from(qualifications)
      .where(
        and(
          inArray(qualifications.name, wanted),
          or(isNull(qualifications.userId), eq(qualifications.userId, userId)),
        ),
      );
  for (const row of await visible()) ids.set(row.name, row.id);
  const missing = wanted.filter((name) => !ids.has(name));
  if (missing.length > 0) {
    // Another of the user's students may be adding the same name right now.
    await tx
      .insert(qualifications)
      .values(missing.map((name) => ({ id: createId(), userId, name })))
      .onConflictDoNothing();
    for (const row of await visible()) ids.set(row.name, row.id);
  }
  return ids;
}

/** Erases subject and topic names that nothing refers to any more. */
async function removeUnusedNames(tx: Database, studentId: string): Promise<void> {
  await tx.execute(sql`
    delete from ${topics} using ${subjects}
    where ${topics.subjectId} = ${subjects.id}
      and ${subjects.studentId} = ${studentId}
      and not ${topics.declared}
      and not exists (select 1 from ${assessmentResults} where ${assessmentResults.topicId} = ${topics.id})
      and not exists (select 1 from ${upcomingAssessmentTopics} where ${upcomingAssessmentTopics.topicId} = ${topics.id})
      and not exists (select 1 from ${revisionTasks} where ${revisionTasks.topicId} = ${topics.id})`);
  await tx.execute(sql`
    delete from ${subjects}
    where ${subjects.studentId} = ${studentId}
      and not exists (select 1 from ${topics} where ${topics.subjectId} = ${subjects.id})
      and not exists (select 1 from ${assessments} where ${assessments.subjectId} = ${subjects.id})
      and not exists (select 1 from ${upcomingAssessments} where ${upcomingAssessments.subjectId} = ${subjects.id})`);
}

function hashFingerprint(fingerprint: string): string {
  return createHash('sha256').update(fingerprint).digest('hex');
}

function* chunks<T>(rows: readonly T[]): Generator<T[]> {
  for (let start = 0; start < rows.length; start += ROWS_PER_INSERT) {
    yield rows.slice(start, start + ROWS_PER_INSERT);
  }
}
