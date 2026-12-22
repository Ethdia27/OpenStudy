import {
  assessmentInputShape,
  assessmentSchema,
  checkAssessmentRules,
  nameSchema,
} from '@openstudy/schemas';
import { z } from 'zod';
import {
  type App,
  type RouteContext,
  envelope,
  errors,
  idParams,
  noContent,
  pageQuery,
  paginated,
} from '../http.js';
import { deriveId } from '../ids.js';

const { id: _id, ...inputShape } = assessmentInputShape;
const newAssessmentSchema = z
  .strictObject({
    ...inputShape,
    studentId: z.uuid(),
    allowDuplicate: z
      .boolean()
      .default(false)
      .describe('Record the assessment even if an identical one exists'),
  })
  .superRefine((value, context) => {
    checkAssessmentRules(value, (path, message) =>
      context.addIssue({ code: 'custom', path, message }),
    );
  });

const importErrorSchema = z.object({
  row: z.int(),
  field: z.string().nullable(),
  message: z.string(),
});

const importResultSchema = z.object({
  dryRun: z.boolean(),
  /** Assessments imported or, in a dry run, that would be. */
  assessments: z.array(assessmentSchema),
  skippedDuplicates: z.int(),
  errors: z.array(importErrorSchema),
  ignoredColumns: z.array(z.string()),
});

const MAXIMUM_IMPORT_BYTES = 10 * 1024 * 1024;

export function assessmentRoutes(app: App, { access }: RouteContext): void {
  const tags = ['Assessments'];

  app.post(
    '/assessments',
    {
      schema: {
        tags,
        summary: 'Record an assessment',
        description:
          'Use `topic` when the assessment covers one topic, or `topics` for a breakdown. Send `score: null` if there is no result.',
        body: newAssessmentSchema,
        response: { 201: envelope(assessmentSchema), ...errors(400, 401, 403, 404, 409) },
      },
    },
    async (request, reply) => {
      const { allowDuplicate, ...input } = request.body;
      const study = await access.byStudent(request.identity.userId, input.studentId);
      const assessment = await study.addAssessment(input, {
        onDuplicate: allowDuplicate ? 'allow' : 'error',
      });
      return reply.code(201).send({ data: assessment });
    },
  );

  app.get(
    '/students/:id/assessments',
    {
      schema: {
        tags,
        summary: "List a student's assessments, newest first",
        params: idParams,
        querystring: pageQuery.extend({
          subject: nameSchema.optional(),
          topic: nameSchema.optional(),
        }),
        response: { 200: paginated(assessmentSchema), ...errors(400, 401, 404) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      const { limit, offset, ...filter } = request.query;
      const all = (await study.listAssessments(filter)).reverse();
      return {
        data: all.slice(offset, offset + limit),
        meta: { total: all.length, limit, offset },
      };
    },
  );

  app.get(
    '/assessments/:id',
    {
      schema: {
        tags,
        summary: 'Get an assessment',
        params: idParams,
        response: { 200: envelope(assessmentSchema), ...errors(401, 404) },
      },
    },
    async (request) => {
      const { id } = request.params;
      const study = await access.byAssessment(request.identity.userId, id);
      return { data: await study.getAssessment(id) };
    },
  );

  app.delete(
    '/assessments/:id',
    {
      schema: {
        tags,
        summary: 'Delete an assessment',
        params: idParams,
        response: { 204: noContent, ...errors(401, 403, 404) },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const study = await access.byAssessment(request.identity.userId, id);
      await study.deleteAssessment(id);
      return reply.code(204).send(null);
    },
  );

  app.post(
    '/students/:id/imports',
    {
      bodyLimit: MAXIMUM_IMPORT_BYTES,
      // Parsing large files is the most expensive request the API accepts.
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'Import a CSV or JSON file',
        description:
          'Set `dryRun` to check a file first. Nothing is imported if any row is invalid, unless `skipInvalid` is set. Duplicates are always left out.',
        params: idParams,
        body: z.strictObject({
          content: z.string().describe('The text of the file'),
          format: z.enum(['csv', 'json']).optional().describe('Detected if omitted'),
          dateFormat: z.enum(['iso', 'dmy', 'mdy']).default('iso'),
          dryRun: z.boolean().default(false),
          skipInvalid: z.boolean().default(false),
        }),
        response: { 200: envelope(importResultSchema), ...errors(400, 401, 403, 404, 413, 422) },
      },
    },
    async (request) => {
      const study = await access.byStudent(request.identity.userId, request.params.id);
      const { content, dryRun, skipInvalid, format, dateFormat } = request.body;
      const options = {
        format,
        dateFormat,
        mapId: (id: string) => deriveId(study.studentId, id),
      };
      const preview = await study.previewImport(content, options);
      const { ignoredColumns, errors: problems } = preview;
      if (dryRun) {
        return {
          data: {
            dryRun,
            assessments: preview.entries.flatMap((entry) =>
              entry.status === 'new' ? [entry.assessment] : [],
            ),
            skippedDuplicates: preview.summary.duplicates,
            errors: problems,
            ignoredColumns,
          },
        };
      }
      const result = await study.importAssessments(content, { ...options, skipInvalid });
      return {
        data: {
          dryRun,
          assessments: result.imported,
          skippedDuplicates: result.skippedDuplicates,
          errors: result.errors,
          ignoredColumns,
        },
      };
    },
  );
}
