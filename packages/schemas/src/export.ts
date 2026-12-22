import { z } from 'zod';
import { assessmentSchema, upcomingAssessmentSchema } from './assessment.js';
import { topicRefSchema } from './education.js';
import { revisionPlanSchema, userPrioritySchema } from './revision.js';

/** A topic registered explicitly, whether or not it has been assessed. */
export const declaredTopicSchema = z.strictObject({
  ...topicRefSchema.shape,
  priority: userPrioritySchema,
});
export type DeclaredTopic = z.infer<typeof declaredTopicSchema>;

/** Everything held about one student, in a form that can be imported elsewhere. */
export const studentDataSchema = z.strictObject({
  assessments: z.array(assessmentSchema),
  topics: z.array(declaredTopicSchema),
  upcomingAssessments: z.array(upcomingAssessmentSchema),
  revisionPlans: z.array(revisionPlanSchema),
});
export type StudentData = z.infer<typeof studentDataSchema>;

export const studentExportSchema = z.strictObject({
  format: z.literal('openstudy-export'),
  version: z.literal(1),
  studentId: z.string(),
  ...studentDataSchema.shape,
});
export type StudentExport = z.infer<typeof studentExportSchema>;
