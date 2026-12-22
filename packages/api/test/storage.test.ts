import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DuplicateAssessmentError,
  MemoryStorage,
  NotFoundError,
  OpenStudy,
  type StorageAdapter,
} from '@openstudy/core';
import { createSampleData, loadSampleData } from '@openstudy/core/sample-data';
import { createId } from '@openstudy/schemas';
import { PostgresStorage, createUser, seedDatabase, type Database } from '@openstudy/api';
import { students } from '../src/db/schema.js';
import { RESULT, TODAY, createTestDatabase } from './helpers.js';

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
});
afterAll(() => close());

async function newStudent(): Promise<string> {
  const { userId } = await createUser(db, null);
  const id = createId();
  await db.insert(students).values({ id, userId });
  return id;
}

const ADAPTERS: [string, () => StorageAdapter][] = [
  ['memory', () => new MemoryStorage()],
  ['PostgreSQL', () => new PostgresStorage(db)],
];

// Any storage adapter has to behave the same way.
describe.each(ADAPTERS)('%s storage', (_, create) => {
  const open = async () =>
    new OpenStudy({ studentId: await newStudent(), storage: create(), today: () => TODAY });

  it('stores all assessments or none', async () => {
    const study = await open();
    await study.addAssessment(RESULT);
    await expect(study.addAssessments([{ ...RESULT, score: 1 }, RESULT])).rejects.toThrow(
      DuplicateAssessmentError,
    );
    expect(await study.listAssessments()).toHaveLength(1);
  });

  it('still detects duplicates of a result that was itself allowed as a duplicate', async () => {
    const study = await open();
    const first = await study.addAssessment(RESULT);
    await study.addAssessment(RESULT, { onDuplicate: 'allow' });
    await study.deleteAssessment(first.id);
    await expect(study.addAssessment(RESULT)).rejects.toThrow(DuplicateAssessmentError);
  });

  it('keeps every field exactly', async () => {
    const study = await open();
    const added = await study.addAssessment({
      subject: 'Física',
      title: 'Paper 1 🙂',
      score: 0.1 + 0.2,
      maximumScore: 33.3,
      assessedAt: '2026-06-22T23:30:00-05:00',
      assessmentType: 'mock',
      examBoard: 'Own board',
      qualification: 'A-level',
      difficulty: 3.5,
      weight: 1.25,
      metadata: { calculator: true, room: null, attempt: 2, note: 'résumé' },
      topics: [
        { topic: 'Waves', score: 0.1, maximumScore: 10, difficulty: 5 },
        { topic: 'Fields', score: null, maximumScore: 10 },
        { topic: 'Unmarked' },
      ],
    });
    expect(await study.getAssessment(added.id)).toEqual(added);
  });

  it('updates a topic instead of adding it twice', async () => {
    const study = await open();
    await study.setTopic({ subject: 'Maths', topic: 'Algebra' });
    await study.setTopic({ subject: 'maths', topic: 'ALGEBRA', priority: 'high' });
    expect((await study.exportData()).topics).toEqual([
      { subject: 'Maths', topic: 'Algebra', priority: 'high' },
    ]);
  });

  it('answers missing records with false or null', async () => {
    const storage = create();
    const studentId = await newStudent();
    expect(await storage.deleteAssessment(studentId, createId())).toBe(false);
    expect(await storage.deleteUpcomingAssessment(studentId, createId())).toBe(false);
    expect(await storage.deleteRevisionPlan(studentId, createId())).toBe(false);
    expect(await storage.getRevisionPlan(studentId, createId())).toBeNull();
  });
});

describe('PostgreSQL storage', () => {
  it('gives exactly the same results as the local engine', async () => {
    const studentId = await newStudent();
    const options = { studentId, today: () => TODAY };
    const local = new OpenStudy(options);
    const hosted = new OpenStudy({ ...options, storage: new PostgresStorage(db) });
    // Fixed IDs, so that the two copies are comparable.
    const assessments = createSampleData(TODAY).assessments.map((item) => ({
      ...item,
      id: createId(),
    }));
    for (const study of [local, hosted]) {
      await study.addAssessments(assessments);
      await study.addUpcomingAssessment({ subject: 'Physics', date: '2026-07-20' });
    }
    expect(await hosted.listAssessments()).toEqual(await local.listAssessments());
    expect(await hosted.generateReport()).toEqual(await local.generateReport());
    expect(await hosted.generateReport({ asOf: '2026-02-01' })).toEqual(
      await local.generateReport({ asOf: '2026-02-01' }),
    );
  });

  it('refuses to write for a student that does not exist', async () => {
    const study = new OpenStudy({ studentId: createId(), storage: new PostgresStorage(db) });
    await expect(study.addAssessment(RESULT)).rejects.toThrow(NotFoundError);
  });

  it("refuses to overwrite another student's plan", async () => {
    const storage = new PostgresStorage(db);
    const owner = new OpenStudy({ studentId: await newStudent(), storage, today: () => TODAY });
    await loadSampleData(owner, TODAY);
    const plan = await owner.createRevisionPlan({ availability: { weekly: { friday: 90 } } });
    await expect(
      storage.saveRevisionPlan(await newStudent(), { ...plan, tasks: [] }),
    ).rejects.toThrow(NotFoundError);
    expect(await owner.getRevisionPlan(plan.id)).toEqual(plan);
  });

  it('seeds a working synthetic account', async () => {
    const { studentId } = await seedDatabase(db, TODAY);
    const study = new OpenStudy({ studentId, storage: new PostgresStorage(db) });
    expect((await study.listAssessments()).length).toBe(createSampleData(TODAY).assessments.length);
    expect(await study.listRevisionPlans()).toHaveLength(1);
  });
});
