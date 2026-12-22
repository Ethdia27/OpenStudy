import { OpenStudy } from '@openstudy/core';
import { loadSampleData } from '@openstudy/core/sample-data';
import { createId } from '@openstudy/schemas';
import { createUser } from './auth.js';
import type { Database } from './db/client.js';
import { students } from './db/schema.js';
import { PostgresStorage } from './storage.js';

/** Creates an account with one student whose records are entirely synthetic. */
export async function seedDatabase(db: Database, today: string) {
  const { userId, key } = await createUser(db, 'Sample account');
  const studentId = createId();
  await db.insert(students).values({ id: studentId, userId, label: 'Sample student (synthetic)' });
  const study = new OpenStudy({ studentId, storage: new PostgresStorage(db), today: () => today });
  const { availability } = await loadSampleData(study, today);
  const plan = await study.createRevisionPlan({ availability });
  return { userId, key, studentId, planId: plan.id };
}
