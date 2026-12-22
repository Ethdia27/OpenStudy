import { mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DuplicateAssessmentError,
  MemoryStorage,
  NotFoundError,
  OpenStudy,
  OpenStudyError,
  SnapshotStorage,
  ValidationError,
  WebStorage,
  performanceReportSchema,
  studentExportSchema,
  type AssessmentInput,
} from '@openstudy/core';
import { JsonFileStorage } from '@openstudy/core/node';

const TODAY = '2026-06-30';
const create = (options = {}) => new OpenStudy({ today: () => TODAY, ...options });

const RESULT: AssessmentInput = {
  subject: 'Chemistry',
  topic: 'Energetics',
  score: 87,
  maximumScore: 100,
  assessedAt: '2026-06-22',
};

describe('the quick start', () => {
  it('works as documented', async () => {
    const study = create({ recencyHalfLifeDays: 180 });
    await study.addAssessment(RESULT);
    const progress = await study.getTopicProgress({ subject: 'Chemistry', topic: 'Energetics' });
    expect(progress).toMatchObject({
      weightedPerformance: 87,
      assessmentCount: 1,
      latestAssessment: { ageDays: 8, percentage: 87 },
      trend: { direction: 'insufficient_data' },
      confidence: { level: 'low' },
    });
  });

  it('uses the real local date by default', async () => {
    const study = new OpenStudy();
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    expect((await study.getProgress()).asOf).toBe(today);
  });
});

describe('errors', () => {
  it('names every invalid field', async () => {
    const error = await create()
      .addAssessment({ ...RESULT, score: 120, assessedAt: '22/06/2026' })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).code).toBe('validation_failed');
    expect((error as ValidationError).issues.map((issue) => issue.path)).toContain('assessedAt');
    expect((error as Error).message).toContain('ISO 8601');
  });

  it('rejects invalid settings when created', () => {
    expect(() => create({ recencyHalfLifeDays: -1 })).toThrow(ValidationError);
    expect(() => create({ analytics: { halfLife: 3 } })).toThrow('halfLife');
    expect(() => create({ studentId: '' })).toThrow(ValidationError);
  });

  it('suggests known names for a misspelt topic or subject', async () => {
    const study = create();
    await study.addAssessment(RESULT);
    await expect(
      study.getTopicProgress({ subject: 'chemistry', topic: 'Energetic' }),
    ).rejects.toThrow('There is no topic "Energetic" in Chemistry. Known: Energetics.');
    await expect(study.getSubjectProgress({ subject: 'Physics' })).rejects.toThrow(NotFoundError);
  });
});

describe('managing assessments', () => {
  it('lists chronologically, filters, fetches and deletes', async () => {
    const study = create();
    const [late, early] = await study.addAssessments([
      RESULT,
      { ...RESULT, topic: 'Bonding', assessedAt: '2026-01-01' },
    ]);
    expect((await study.listAssessments()).map((item) => item.id)).toEqual([early!.id, late!.id]);
    expect(await study.listAssessments({ topic: 'BONDING' })).toEqual([early]);
    expect(await study.listAssessments({ subject: 'Maths' })).toEqual([]);
    expect(await study.getAssessment(late!.id)).toEqual(late);
    await study.deleteAssessment(late!.id);
    await expect(study.getAssessment(late!.id)).rejects.toThrow(NotFoundError);
    await expect(study.deleteAssessment(late!.id)).rejects.toThrow(NotFoundError);
  });

  it('stores nothing when one of several assessments is invalid', async () => {
    const study = create();
    await expect(study.addAssessments([RESULT, { ...RESULT, score: -1 }])).rejects.toThrow(
      'assessment at index 1',
    );
    expect(await study.listAssessments()).toEqual([]);
  });

  it('detects duplicates, whatever the case or time of day', async () => {
    const study = create();
    await study.addAssessment(RESULT);
    const again = { ...RESULT, topic: 'energetics', assessedAt: '2026-06-22T09:00:00Z' };
    await expect(study.addAssessment(again)).rejects.toThrow(DuplicateAssessmentError);
    expect(await study.addAssessments([again, again], { onDuplicate: 'skip' })).toEqual([]);
    await study.addAssessment(again, { onDuplicate: 'allow' });
    expect(await study.listAssessments()).toHaveLength(2);
  });

  it('does not confuse different results with duplicates', async () => {
    const study = create();
    await study.addAssessments([
      RESULT,
      { ...RESULT, title: 'Paper 2' },
      { ...RESULT, score: 88 },
      { ...RESULT, assessedAt: '2026-06-23' },
      { ...RESULT, assessmentType: 'mock' },
    ]);
    expect(await study.listAssessments()).toHaveLength(5);
  });

  it('never reuses an ID, even when duplicates are allowed', async () => {
    const study = create();
    await study.addAssessment({ ...RESULT, id: 'x' });
    await expect(
      study.addAssessment({ ...RESULT, id: 'x', score: 1 }, { onDuplicate: 'allow' }),
    ).rejects.toThrow('ID "x" already exists');
  });

  it('compares two results', async () => {
    const study = create();
    const [a, b, maths] = await study.addAssessments([
      { ...RESULT, score: 60, assessedAt: '2026-05-01' },
      RESULT,
      { ...RESULT, subject: 'Maths' },
    ]);
    expect((await study.compareAssessments(b!.id, a!.id)).change).toBe(27);
    await expect(study.compareAssessments(a!.id, maths!.id)).rejects.toThrow(ValidationError);
  });
});

describe('separate students', () => {
  it('never share records', async () => {
    const alice = create({ studentId: 'student-a', storage: new MemoryStorage() });
    const bob = alice.forStudent('student-b');
    const mine = await alice.addAssessment(RESULT);
    await alice.setTopic({ subject: 'Chemistry', topic: 'Kinetics' });
    expect(await bob.listAssessments()).toEqual([]);
    expect(await bob.listTopics()).toEqual([]);
    await expect(bob.getAssessment(mine.id)).rejects.toThrow(NotFoundError);
    await expect(bob.deleteAssessment(mine.id)).rejects.toThrow(NotFoundError);
    await expect(bob.addAssessment({ ...RESULT, studentId: 'student-a' })).rejects.toThrow(
      'belongs to another student',
    );
    await bob.addAssessment(RESULT);
    await alice.deleteAllData();
    expect(await alice.listTopics()).toEqual([]);
    expect(await bob.listAssessments()).toHaveLength(1);
  });
});

describe('subjects and topics', () => {
  it('counts recorded and declared topics', async () => {
    const study = create();
    await study.addAssessment(RESULT);
    await study.setTopic({ subject: 'chemistry', topic: 'Kinetics', priority: 'high' });
    await study.setTopic({ subject: 'Chemistry', topic: 'KINETICS', priority: 'low' });
    expect(await study.listSubjects()).toEqual([
      { name: 'chemistry', topicCount: 2, assessmentCount: 1 },
    ]);
    expect(await study.listTopics({ subject: 'Chemistry' })).toEqual([
      { subject: 'chemistry', name: 'Energetics', assessmentCount: 1 },
      { subject: 'chemistry', name: 'Kinetics', assessmentCount: 0 },
    ]);
  });
});

describe('reports and revision', () => {
  async function populated() {
    const study = create();
    const results: [string, string, number][] = [
      ['Energetics', '2026-01-10', 45],
      ['Energetics', '2026-03-10', 50],
      ['Energetics', '2026-06-10', 48],
      ['Bonding', '2026-01-12', 55],
      ['Bonding', '2026-03-12', 70],
      ['Bonding', '2026-06-12', 85],
    ];
    await study.addAssessments(
      results.map(([topic, assessedAt, score]) => ({ ...RESULT, topic, assessedAt, score })),
    );
    return study;
  }

  it('produces a report that matches its schema and survives JSON', async () => {
    const report = await (await populated()).generateReport();
    expect(performanceReportSchema.parse(JSON.parse(JSON.stringify(report)))).toEqual(report);
    expect(report.areasRequiringAttention.map((item) => item.topic)).toEqual(['Energetics']);
    expect(report.improvements.map((item) => item.topic)[0]).toBe('Bonding');
    expect(report.assessmentHistory[0]!.assessedAt).toBe('2026-06-12');
    expect(report.charts.subjectPerformance[0]!.points).toHaveLength(6);
  });

  it('lists every result under the name its figures are given', async () => {
    const study = create();
    await study.addAssessments([
      { ...RESULT, subject: 'English Literature', topic: 'Macbeth', assessedAt: '2026-06-01' },
      { ...RESULT, subject: 'english  literature', topic: 'MACBETH', assessedAt: '2026-06-08' },
    ]);
    const report = await study.generateReport();
    expect(report.subjects).toMatchObject([{ subject: 'English Literature', assessmentCount: 2 }]);
    expect(report.assessmentHistory.map(({ subject, topics }) => [subject, topics])).toEqual([
      ['English Literature', ['Macbeth']],
      ['English Literature', ['Macbeth']],
    ]);
    // The records themselves stay as they were entered.
    expect((await study.listAssessments()).map((item) => item.subject)).toContain(
      'english  literature',
    );
  });

  it('reproduces any past day exactly', async () => {
    const study = await populated();
    const before = await study.generateReport({ asOf: '2026-04-01' });
    await study.addAssessment({ ...RESULT, score: 5, assessedAt: '2026-06-29' });
    expect(await study.generateReport({ asOf: '2026-04-01' })).toEqual(before);
    expect(before.overall.assessmentCount).toBe(4);
  });

  it('plans, completes and reschedules revision', async () => {
    const study = await populated();
    const exam = await study.addUpcomingAssessment({ subject: 'Chemistry', date: '2026-07-20' });
    expect(await study.listUpcomingAssessments()).toEqual([exam]);
    const priorities = await study.getRevisionPriorities();
    expect(priorities[0]).toMatchObject({ topic: 'Energetics', nextAssessmentDate: '2026-07-20' });

    const plan = await study.createRevisionPlan({
      availability: { weekly: { tuesday: 45, thursday: 45, saturday: 90 } },
    });
    expect(plan).toMatchObject({ startDate: TODAY, endDate: '2026-07-13' });
    const done = await study.updateRevisionTask(plan.id, plan.tasks[0]!.id, {
      status: 'completed',
    });
    expect(done.tasks[0]).toMatchObject({ status: 'completed', completedOn: TODAY });

    const moved = await study.rescheduleRevisionPlan(plan.id, { asOf: '2026-07-04' });
    expect(await study.getRevisionPlan(plan.id)).toEqual(moved);
    expect(moved.tasks.some((task) => task.status === 'pending' && task.date < '2026-07-04')).toBe(
      false,
    );
    expect((await study.listRevisionPlans()).map((item) => item.id)).toEqual([plan.id]);

    await expect(study.updateRevisionTask(plan.id, 'nope', { status: 'skipped' })).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      study.createRevisionPlan({ availability: { weekly: {} }, endDate: '2020-01-01' }),
    ).rejects.toThrow(ValidationError);
    await study.deleteRevisionPlan(plan.id);
    await expect(study.getRevisionPlan(plan.id)).rejects.toThrow(NotFoundError);
    await study.deleteUpcomingAssessment(exam.id);
    await expect(study.deleteUpcomingAssessment(exam.id)).rejects.toThrow(NotFoundError);
  });
});

describe('storage', () => {
  it('returns copies, so callers cannot change stored records', async () => {
    const study = create();
    const added = await study.addAssessment(RESULT);
    added.score = 0;
    const [listed] = await study.listAssessments();
    expect(listed!.score).toBe(87);
    listed!.topics.length = 0;
    expect((await study.listAssessments())[0]!.topics).toHaveLength(1);
  });

  it('persists to a private file and exports everything', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'openstudy-'));
    const path = join(directory, 'nested', 'data.json');
    const first = create({ storage: new JsonFileStorage(path) });
    await Promise.all(
      Array.from({ length: 20 }, (_, score) => first.addAssessment({ ...RESULT, score })),
    );
    await first.createRevisionPlan({ availability: { weekly: { monday: 60 } } });

    const second = create({ storage: new JsonFileStorage(path) });
    expect(await second.listAssessments()).toHaveLength(20);
    const exported = await second.exportData();
    expect(exported).toEqual(await first.exportData());
    expect(studentExportSchema.parse(JSON.parse(JSON.stringify(exported)))).toEqual(exported);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readdir(join(directory, 'nested'))).toEqual(['data.json']);

    await second.deleteAllData();
    expect(await readFile(path, 'utf8')).not.toContain('Chemistry');
  });

  it('refuses damaged data without repeating it in the message', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'openstudy-'));
    const path = join(directory, 'data.json');
    await writeFile(path, '{"version":1,"students":{"secret-name":{"assessments":5}}}');
    const error = await create({ storage: new JsonFileStorage(path) })
      .listAssessments()
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OpenStudyError);
    expect((error as OpenStudyError).code).toBe('storage_failed');
    expect((error as Error).message).not.toContain('secret-name');
  });

  it('keeps the previous state when saving fails', async () => {
    let full = false;
    const storage = new SnapshotStorage({
      read: () => null,
      write: () => {
        if (full) throw new Error('disk full');
      },
    });
    const study = create({ storage });
    await study.addAssessment(RESULT);
    full = true;
    await expect(study.addAssessment({ ...RESULT, score: 1 })).rejects.toThrow('disk full');
    full = false;
    await study.addAssessment({ ...RESULT, score: 2 });
    expect((await study.listAssessments()).map((item) => item.score).sort()).toEqual([2, 87]);
  });

  it('works with localStorage-like objects', async () => {
    const items = new Map<string, string>();
    const local = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    };
    await create({ storage: new WebStorage(local) }).addAssessment(RESULT);
    expect(await create({ storage: new WebStorage(local) }).listAssessments()).toHaveLength(1);
  });
});
