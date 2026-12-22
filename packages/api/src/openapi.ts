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
