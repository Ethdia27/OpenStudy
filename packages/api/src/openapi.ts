import * as schemas from '@openstudy/schemas';
import { z } from 'zod';
import { errorResponseSchema } from './errors.js';

// Named schemas appear once in the OpenAPI document, under components, instead of
// being repeated in every operation that uses them.
const NAMED = {
  Assessment: schemas.assessmentSchema,
  AnalyticsSettings: schemas.analyticsSettingsSchema,
  Availability: schemas.availabilitySchema,
  Confidence: schemas.confidenceSchema,
  Error: errorResponseSchema,
  Evidence: schemas.evidenceSchema,
  HistoryPoint: schemas.historyPointSchema,
  Improvement: schemas.improvementSchema,
  Mastery: schemas.masterySchema,
  PerformanceReport: schemas.performanceReportSchema,
  PriorityFactor: schemas.priorityFactorSchema,
  RevisionPlan: schemas.revisionPlanSchema,
  RevisionPriority: schemas.revisionPrioritySchema,
  RevisionSettings: schemas.revisionSettingsSchema,
  RevisionTask: schemas.revisionTaskSchema,
  Student: schemas.studentSchema,
  StudentExport: schemas.studentExportSchema,
  StudentProgress: schemas.studentProgressSchema,
  Subject: schemas.subjectSchema,
  SubjectProgress: schemas.subjectProgressSchema,
  TopicAttention: schemas.topicAttentionSchema,
  TopicProgress: schemas.topicProgressSchema,
  Trend: schemas.trendSchema,
  UpcomingAssessment: schemas.upcomingAssessmentSchema,
};

for (const [id, schema] of Object.entries(NAMED)) z.globalRegistry.add(schema, { id });

/**
 * Removes components nothing refers to. The generator emits both a request and a
 * response version of every named schema, and most are only used as one of them.
 */
export function removeUnusedComponents<T extends object>(document: T): T {
  const result = structuredClone(document) as T & {
    components?: { schemas?: Record<string, unknown> };
  };
  const schemas = result.components?.schemas ?? {};
  let removed: boolean;
  do {
    removed = false;
    for (const name of Object.keys(schemas)) {
      const { [name]: own, ...others } = schemas;
      const rest = JSON.stringify({ ...result, components: { schemas: others } });
      if (own !== undefined && !rest.includes(`"#/components/schemas/${name}"`)) {
        delete schemas[name];
        removed = true;
      }
    }
  } while (removed);
  return result;
}
