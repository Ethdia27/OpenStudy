import {
  availabilitySchema,
  calendarDaySchema,
  revisionPlanSchema,
  taskUpdateSchema,
} from '@openstudy/schemas';
import { z } from 'zod';
import {
  type App,
  type RouteContext,
  asOfQuery,
  envelope,
  errors,
  idParams,
  noContent,
} from '../http.js';

export function revisionRoutes(app: App, { access }: RouteContext): void {
  const tags = ['Revision'];

  app.post(
    '/revision-plans',
    {
      schema: {
        tags,
        summary: 'Create a revision plan',
        description:
          'Shares the available time between topics in proportion to their revision priority. The default period is two weeks.',
        body: z.strictObject({
          studentId: z.uuid(),
          availability: availabilitySchema,
          startDate: calendarDaySchema.optional(),
          endDate: calendarDaySchema.optional(),
          asOf: calendarDaySchema.optional(),
        }),
        response: { 201: envelope(revisionPlanSchema), ...errors(400, 401, 403, 404) },
      },
    },
    async (request, reply) => {
      const { studentId, ...options } = request.body;
      const study = await access.byStudent(request.identity.userId, studentId);
      return reply.code(201).send({ data: await study.createRevisionPlan(options) });
    },
  );

  app.get(
    '/students/:id/revision-plans',
    {
      schema: {
        tags,
        summary: "List a student's revision plans, newest first",
        params: idParams,
        response: { 200: envelope(z.array(revisionPlanSchema)), ...errors(401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      return { data: await study.listRevisionPlans() };
    },
  );

  app.get(
    '/revision-plans/:id',
    {
      schema: {
        tags,
        summary: 'Get a revision plan',
        params: idParams,
        response: { 200: envelope(revisionPlanSchema), ...errors(401, 404) },
      },
    },
    async (request) => {
      const { id } = request.params;
      const study = await access.byPlan(request.identity.userId, id);
      return { data: await study.getRevisionPlan(id) };
    },
  );

  app.delete(
    '/revision-plans/:id',
    {
      schema: {
        tags,
        summary: 'Delete a revision plan',
        params: idParams,
        response: { 204: noContent, ...errors(401, 403, 404) },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const study = await access.byPlan(request.identity.userId, id);
      await study.deleteRevisionPlan(id);
      return reply.code(204).send(null);
    },
  );

  app.patch(
    '/revision-plans/:id/tasks/:taskId',
    {
      schema: {
        tags,
        summary: 'Complete, skip or reopen a revision task',
        params: idParams.extend({ taskId: z.uuid() }),
        querystring: asOfQuery,
        body: taskUpdateSchema,
        response: { 200: envelope(revisionPlanSchema), ...errors(400, 401, 403, 404) },
      },
    },
    async (request) => {
      const { id, taskId } = request.params;
      const study = await access.byPlan(request.identity.userId, id);
      return {
        data: await study.updateRevisionTask(id, taskId, { ...request.body, ...request.query }),
      };
    },
  );

  app.post(
    '/revision-plans/:id/reschedule',
    {
      schema: {
        tags,
        summary: 'Move overdue tasks into free time',
        description:
          'Completed and future tasks stay where they are. Tasks that no longer fit are marked `missed`.',
        params: idParams,
        body: z.strictObject({
          asOf: calendarDaySchema.optional(),
          availability: availabilitySchema.optional(),
        }),
        response: { 200: envelope(revisionPlanSchema), ...errors(400, 401, 403, 404) },
      },
    },
    async (request) => {
      const { id } = request.params;
      const study = await access.byPlan(request.identity.userId, id);
      return { data: await study.rescheduleRevisionPlan(id, request.body) };
    },
  );
}
