import {
  attentionStatusSchema,
  createId,
  nameKey,
  nameSchema,
  performanceReportSchema,
  revisionPrioritySchema,
  studentExportSchema,
  studentProgressSchema,
  studentSchema,
  subjectSchema,
  topicAttentionSchema,
  topicProgressSchema,
  topicRefSchema,
  topicSchema,
  upcomingAssessmentInputSchema,
  upcomingAssessmentSchema,
  userPrioritySchema,
} from '@openstudy/schemas';
import { and, asc, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../db/client.js';
import { students, subjects, topics } from '../db/schema.js';
import { notFound } from '../errors.js';
import {
  type App,
  type RouteContext,
  asOfQuery,
  envelope,
  errors,
  idParams,
  noContent,
  pageQuery,
  paginated,
} from '../http.js';

const topicWithIdSchema = topicSchema.extend({
  id: z.uuid(),
  priority: userPrioritySchema,
});

function presentStudent(row: typeof students.$inferSelect) {
  return { id: row.id, label: row.label, createdAt: row.createdAt.toISOString() };
}

/** Database details of a student's topics, keyed by subject and topic name. */
async function topicDetails(db: Database, studentId: string) {
  const rows = await db
    .select({
      id: topics.id,
      topicKey: topics.key,
      subjectKey: subjects.key,
      priority: topics.priority,
    })
    .from(topics)
    .innerJoin(subjects, eq(subjects.id, topics.subjectId))
    .where(eq(subjects.studentId, studentId));
  const byName = new Map(rows.map((row) => [`${row.subjectKey}\u0000${row.topicKey}`, row]));
  return (subject: string, topic: string) =>
    byName.get(`${nameKey(subject)}\u0000${nameKey(topic)}`);
}

export function studentRoutes(app: App, { db, access }: RouteContext): void {
  app.post(
    '/students',
    {
      schema: {
        tags: ['Students'],
        summary: 'Create a student',
        description:
          'Only an optional label is stored. Prefer a pseudonym or your own opaque reference to a real name.',
        body: z.strictObject({ label: nameSchema.nullish() }),
        response: { 201: envelope(studentSchema), ...errors(400, 401, 403) },
      },
    },
    async (request, reply) => {
      const [row] = await db
        .insert(students)
        .values({
          id: createId(),
          userId: request.identity.userId,
          label: request.body.label ?? null,
        })
        .returning();
      return reply.code(201).send({ data: presentStudent(row!) });
    },
  );

  app.get(
    '/students',
    {
      schema: {
        tags: ['Students'],
        summary: 'List your students',
        querystring: pageQuery,
        response: { 200: paginated(studentSchema), ...errors(400, 401) },
      },
    },
    async (request) => {
      const { limit, offset } = request.query;
      const mine = eq(students.userId, request.identity.userId);
      const [rows, [total]] = await Promise.all([
        db
          .select()
          .from(students)
          .where(mine)
          .orderBy(asc(students.createdAt), asc(students.id))
          .limit(limit)
          .offset(offset),
        db.select({ value: count() }).from(students).where(mine),
      ]);
      return { data: rows.map(presentStudent), meta: { total: total!.value, limit, offset } };
    },
  );

  app.get(
    '/students/:id',
    {
      schema: {
        tags: ['Students'],
        summary: 'Get a student',
        params: idParams,
        response: { 200: envelope(studentSchema), ...errors(401, 404) },
      },
    },
    async (request) => {
      const [row] = await db
        .select()
        .from(students)
        .where(
          and(eq(students.id, request.params.id), eq(students.userId, request.identity.userId)),
        );
      if (!row) throw notFound('student');
      return { data: presentStudent(row) };
    },
  );

  app.delete(
    '/students/:id',
    {
      schema: {
        tags: ['Students'],
        summary: 'Erase a student and all of their records',
        description: 'Irreversible. Export the data first if it may be needed.',
        params: idParams,
        response: { 204: noContent, ...errors(401, 403, 404) },
      },
    },
    async (request, reply) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      await study.deleteAllData();
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/students/:id/export',
    {
      schema: {
        tags: ['Students'],
        summary: 'Export everything held about a student',
        params: idParams,
        response: { 200: envelope(studentExportSchema), ...errors(401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      return { data: await study.exportData() };
    },
  );

  app.get(
    '/students/:id/subjects',
    {
      schema: {
        tags: ['Subjects and topics'],
        summary: "List a student's subjects",
        params: idParams,
        response: { 200: envelope(z.array(subjectSchema)), ...errors(401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      return { data: await study.listSubjects() };
    },
  );

  app.get(
    '/students/:id/topics',
    {
      schema: {
        tags: ['Subjects and topics'],
        summary: "List a student's topics",
        params: idParams,
        querystring: z.object({ subject: nameSchema.optional() }),
        response: { 200: envelope(z.array(topicWithIdSchema)), ...errors(401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      const [list, details] = await Promise.all([
        study.listTopics(request.query),
        topicDetails(db, study.studentId),
      ]);
      return {
        data: list.flatMap((topic) => {
          const known = details(topic.subject, topic.name);
          return known ? [{ ...topic, id: known.id, priority: known.priority }] : [];
        }),
      };
    },
  );

  app.put(
    '/students/:id/topics',
    {
      schema: {
        tags: ['Subjects and topics'],
        summary: 'Register a topic or change its revision priority',
        description:
          'Registering topics before they are assessed lets revision plans cover a whole syllabus.',
        params: idParams,
        body: topicRefSchema.extend({ priority: userPrioritySchema.default('normal') }),
        response: { 200: envelope(topicWithIdSchema), ...errors(400, 401, 403, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      const { subject, topic, priority } = request.body;
      await study.setTopic({ subject, topic, priority });
      const [list, details] = await Promise.all([
        study.listTopics({ subject }),
        topicDetails(db, study.studentId),
      ]);
      const saved = list.find((item) => nameKey(item.name) === nameKey(topic))!;
      return { data: { ...saved, id: details(subject, topic)!.id, priority } };
    },
  );

  app.get(
    '/topics/:id/mastery',
    {
      schema: {
        tags: ['Analytics'],
        summary: 'Get performance, trend, confidence and estimated mastery for a topic',
        description:
          'Topic IDs belong to one student; find them with `GET /v1/students/{id}/topics`. Mastery is an estimate from recorded marks, not a definitive measure of knowledge.',
        params: idParams,
        querystring: asOfQuery,
        response: { 200: envelope(topicProgressSchema), ...errors(400, 401, 404) },
      },
    },
    async (request) => {
      const found = await access.byTopic(request.identity.userId, request.params.id);
      const { study, subject, topic } = found;
      return { data: await study.getTopicProgress({ subject, topic, ...request.query }) };
    },
  );

  app.get(
    '/students/:id/progress',
    {
      schema: {
        tags: ['Analytics'],
        summary: 'Get progress in every subject and topic, with explanations',
        params: idParams,
        querystring: asOfQuery,
        response: { 200: envelope(studentProgressSchema), ...errors(400, 401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      return { data: await study.getProgress(request.query) };
    },
  );

  app.get(
    '/students/:id/weak-topics',
    {
      schema: {
        tags: ['Analytics'],
        summary: 'List topics that need attention, most urgent first',
        params: idParams,
        querystring: asOfQuery.extend({
          subject: nameSchema.optional(),
          status: attentionStatusSchema.optional().describe('Return only topics with this status'),
        }),
        response: { 200: envelope(z.array(topicAttentionSchema)), ...errors(400, 401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      const { status, ...options } = request.query;
      const list = await study.getWeakTopics({ ...options, includeAll: status !== undefined });
      return { data: status ? list.filter((item) => item.status === status) : list };
    },
  );

  app.get(
    '/students/:id/revision-priorities',
    {
      schema: {
        tags: ['Revision'],
        summary: 'Rank topics by how much they would benefit from revision',
        params: idParams,
        querystring: asOfQuery,
        response: { 200: envelope(z.array(revisionPrioritySchema)), ...errors(400, 401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      return { data: await study.getRevisionPriorities(request.query) };
    },
  );

  app.get(
    '/reports/:id',
    {
      schema: {
        tags: ['Analytics'],
        summary: 'Generate a performance report for a student',
        description:
          'The ID is a student ID. Reports are calculated on request and never stored. Pass `asOf` to reproduce the report for a past day.',
        params: idParams,
        querystring: asOfQuery,
        response: { 200: envelope(performanceReportSchema), ...errors(400, 401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      return { data: await study.generateReport(request.query) };
    },
  );

  app.post(
    '/students/:id/upcoming-assessments',
    {
      schema: {
        tags: ['Revision'],
        summary: 'Record a future assessment',
        params: idParams,
        body: upcomingAssessmentInputSchema.omit({ id: true }),
        response: { 201: envelope(upcomingAssessmentSchema), ...errors(400, 401, 403, 404) },
      },
    },
    async (request, reply) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      return reply.code(201).send({ data: await study.addUpcomingAssessment(request.body) });
    },
  );

  app.get(
    '/students/:id/upcoming-assessments',
    {
      schema: {
        tags: ['Revision'],
        summary: 'List future assessments, soonest first',
        params: idParams,
        querystring: asOfQuery,
        response: { 200: envelope(z.array(upcomingAssessmentSchema)), ...errors(400, 401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      return { data: await study.listUpcomingAssessments(request.query) };
    },
  );

  app.delete(
    '/upcoming-assessments/:id',
    {
      schema: {
        tags: ['Revision'],
        summary: 'Delete a future assessment',
        params: idParams,
        response: { 204: noContent, ...errors(401, 403, 404) },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const study = await access.byUpcomingAssessment(request.identity.userId, id);
      await study.deleteUpcomingAssessment(id);
      return reply.code(204).send(null);
    },
  );
}
