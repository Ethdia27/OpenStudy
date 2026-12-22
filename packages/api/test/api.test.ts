import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RESULT, createTestApi } from './helpers.js';

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.close());

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('students', () => {
  it('creates, lists, fetches and erases', async () => {
    const { send } = await api.signUp();
    const created = await send('POST', '/v1/students', { label: 'Pseudonym 1' });
    expect(created.status).toBe(201);
    const { id } = created.body.data;
    await send('POST', '/v1/students', {});
    expect((await send('GET', `/v1/students/${id}`)).body.data).toEqual(created.body.data);
    const page = await send('GET', '/v1/students?limit=1&offset=1');
    expect(page.body.data).toHaveLength(1);
    expect(page.body.meta).toEqual({ total: 2, limit: 1, offset: 1 });
    expect((await send('DELETE', `/v1/students/${id}`)).status).toBe(204);
    expect((await send('GET', `/v1/students/${id}`)).status).toBe(404);
  });

  it('does not accept personal details it has no use for', async () => {
    const { send } = await api.signUp();
    const response = await send('POST', '/v1/students', { dateOfBirth: '2010-01-01' });
    expect(response.status).toBe(400);
    expect(response.body.error.details[0].message).toContain('dateOfBirth');
  });
});

describe('assessments', () => {
  it('records, lists, fetches and deletes', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const created = await send('POST', '/v1/assessments', { ...RESULT, studentId });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ studentId, score: 87, title: null });
    const { id } = created.body.data;
    await send('POST', '/v1/assessments', { ...RESULT, studentId, assessedAt: '2026-01-01' });

    const list = await send('GET', `/v1/students/${studentId}/assessments`);
    expect(list.body.meta.total).toBe(2);
    expect(list.body.data[0]).toEqual(created.body.data);
    const none = await send('GET', `/v1/students/${studentId}/assessments?topic=Bonding`);
    expect(none.body.data).toEqual([]);

    expect((await send('GET', `/v1/assessments/${id}`)).body.data).toEqual(created.body.data);
    expect((await send('DELETE', `/v1/assessments/${id}`)).status).toBe(204);
    expect((await send('GET', `/v1/assessments/${id}`)).status).toBe(404);
  });

  it('rejects duplicates unless they are allowed', async () => {
    const { send, createStudent } = await api.signUp();
    const body = { ...RESULT, studentId: await createStudent() };
    await send('POST', '/v1/assessments', body);
    const again = await send('POST', '/v1/assessments', body);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('duplicate_assessment');
    expect(
      (await send('POST', '/v1/assessments', { ...body, allowDuplicate: true })).status,
    ).toBe(201);
  });

  it('accepts only one of many simultaneous duplicates', async () => {
    const { send, createStudent } = await api.signUp();
    const body = { ...RESULT, studentId: await createStudent() };
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => send('POST', '/v1/assessments', body)),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409, 409, 409, 409, 409, 409, 409,
    ]);
  });

  it('explains every validation problem', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const response = await send('POST', '/v1/assessments', {
      ...RESULT,
      studentId,
      maximumScore: -1,
      assessedAt: 'yesterday',
      maxScore: 3,
    });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({ code: 'validation_failed' });
    expect(response.body.error.requestId).toBeTruthy();
    const paths = response.body.error.details.map((issue: { path: string }) => issue.path);
    expect(paths).toEqual(expect.arrayContaining(['maximumScore', 'assessedAt', '']));

    const rule = await send('POST', '/v1/assessments', { ...RESULT, studentId, score: 101 });
    expect(rule.body.error.details).toEqual([
      { path: 'score', message: 'must not exceed maximumScore (100)' },
    ]);
  });

  it('erases names that nothing uses any more', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const { body } = await send('POST', '/v1/assessments', { ...RESULT, studentId });
    await send('PUT', `/v1/students/${studentId}/topics`, { subject: 'Physics', topic: 'Waves' });
    await send('DELETE', `/v1/assessments/${body.data.id}`);
    const subjects = await send('GET', `/v1/students/${studentId}/subjects`);
    expect(subjects.body.data.map((subject: { name: string }) => subject.name)).toEqual([
      'Physics',
    ]);
  });
});

describe('analytics', () => {
  it('returns progress, mastery, weak topics and reports', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    for (const [assessedAt, score] of [
      ['2026-02-01', 40],
      ['2026-04-01', 45],
      ['2026-06-01', 42],
    ]) {
      await send('POST', '/v1/assessments', { ...RESULT, studentId, assessedAt, score });
    }

    const progress = await send('GET', `/v1/students/${studentId}/progress`);
    expect(progress.body.data).toMatchObject({ asOf: '2026-06-30', assessmentCount: 3 });
    const past = await send('GET', `/v1/students/${studentId}/progress?asOf=2026-03-01`);
    expect(past.body.data.overallPerformance).toBe(40);

    const topics = await send('GET', `/v1/students/${studentId}/topics`);
    const mastery = await send('GET', `/v1/topics/${topics.body.data[0].id}/mastery`);
    expect(mastery.body.data).toEqual(progress.body.data.subjects[0].topics[0]);

    const weak = await send('GET', `/v1/students/${studentId}/weak-topics`);
    expect(weak.body.data).toMatchObject([{ topic: 'Energetics', status: 'needs_attention' }]);
    const fine = await send('GET', `/v1/students/${studentId}/weak-topics?status=on_track`);
    expect(fine.body.data).toEqual([]);

    const report = await send('GET', `/v1/reports/${studentId}`);
    expect(report.body.data.areasRequiringAttention).toEqual(weak.body.data);
    const priorities = await send('GET', `/v1/students/${studentId}/revision-priorities`);
    expect(priorities.body.data).toEqual(report.body.data.revisionPriorities);
  });

  it('applies saved settings to every calculation', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    for (const [assessedAt, score] of [
      ['2026-05-31', 40],
      ['2026-06-30', 100],
    ]) {
      await send('POST', '/v1/assessments', { ...RESULT, studentId, assessedAt, score });
    }
    const settings = { analytics: { recencyHalfLifeDays: 30 }, revision: {} };
    expect((await send('PUT', '/v1/settings', settings)).body.data).toEqual(settings);
    expect((await send('GET', '/v1/settings')).body.data).toEqual(settings);
    const progress = await send('GET', `/v1/students/${studentId}/progress`);
    // (100 + 0.5 * 40) / 1.5
    expect(progress.body.data.overallPerformance).toBe(80);

    const invalid = await send('PUT', '/v1/settings', { analytics: { recencyHalfLifeDays: 0 } });
    expect(invalid.status).toBe(400);
  });
});

describe('revision', () => {
  it('plans, completes, reschedules and deletes', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    await send('POST', '/v1/assessments', { ...RESULT, studentId });
    const topic = { subject: 'Chemistry', topic: 'Kinetics', priority: 'high' };
    expect((await send('PUT', `/v1/students/${studentId}/topics`, topic)).body.data).toMatchObject({
      name: 'Kinetics',
      priority: 'high',
      assessmentCount: 0,
    });
    const upcoming = await send('POST', `/v1/students/${studentId}/upcoming-assessments`, {
      subject: 'Chemistry',
      date: '2026-07-20',
      topics: ['Kinetics'],
    });
    expect(upcoming.status).toBe(201);

    const created = await send('POST', '/v1/revision-plans', {
      studentId,
      availability: { weekly: { wednesday: 60, friday: 60 }, overrides: { '2026-07-05': 45 } },
    });
    expect(created.status).toBe(201);
    const plan = created.body.data;
    expect(plan.tasks.length).toBeGreaterThan(2);
    expect((await send('GET', `/v1/revision-plans/${plan.id}`)).body.data).toEqual(plan);

    const done = await send('PATCH', `/v1/revision-plans/${plan.id}/tasks/${plan.tasks[0].id}`, {
      status: 'completed',
      actualMinutes: 30,
    });
    expect(done.body.data.tasks[0]).toMatchObject({ status: 'completed', actualMinutes: 30 });
    const missing = await send('PATCH', `/v1/revision-plans/${plan.id}/tasks/${UNKNOWN_ID}`, {
      status: 'completed',
    });
    expect(missing.status).toBe(404);

    const moved = await send('POST', `/v1/revision-plans/${plan.id}/reschedule`, {
      asOf: '2026-07-04',
    });
    expect(moved.status).toBe(200);
    const listed = await send('GET', `/v1/students/${studentId}/revision-plans`);
    expect(listed.body.data).toEqual([moved.body.data]);

    expect((await send('DELETE', `/v1/revision-plans/${plan.id}`)).status).toBe(204);
    const { id } = upcoming.body.data;
    expect((await send('DELETE', `/v1/upcoming-assessments/${id}`)).status).toBe(204);
    const left = await send('GET', `/v1/students/${studentId}/upcoming-assessments`);
    expect(left.body.data).toEqual([]);
  });
});

describe('imports and exports', () => {
  const content = [
    'id,subject,topic,score,max,date',
    'mock-1,Maths,Algebra,30,40,2026-05-01',
    'mock-1,Maths,Geometry,20,60,2026-05-01',
    'quiz-1,Maths,Algebra,9,10,2026-05-09',
  ].join('\n');

  it('checks first, then imports once however often it is sent', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const url = `/v1/students/${studentId}/imports`;

    const dryRun = await send('POST', url, { content, dryRun: true });
    expect(dryRun.body.data.assessments).toHaveLength(2);
    expect((await send('GET', `/v1/students/${studentId}/assessments`)).body.meta.total).toBe(0);

    const first = await send('POST', url, { content });
    expect(first.body.data.assessments).toHaveLength(2);
    const second = await send('POST', url, { content });
    expect(second.body.data).toMatchObject({ assessments: [], skippedDuplicates: 2 });

    const exported = (await send('GET', `/v1/students/${studentId}/export`)).body.data;
    expect(exported.assessments).toHaveLength(2);
    const json = await send('POST', `/v1/students/${await createStudent()}/imports`, {
      content: JSON.stringify(exported),
    });
    expect(json.body.data.assessments).toHaveLength(2);
  });

  it('reports invalid rows and imports nothing', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const url = `/v1/students/${studentId}/imports`;
    const bad = `${content}\nquiz-2,Maths,Algebra,99,10,2026-05-10`;
    const response = await send('POST', url, { content: bad });
    expect(response.status).toBe(422);
    expect(response.body.error).toMatchObject({
      code: 'import_failed',
      details: [{ row: 5, path: 'score' }],
    });
    const skipped = await send('POST', url, { content: bad, skipInvalid: true });
    expect(skipped.body.data.assessments).toHaveLength(2);
    expect(skipped.body.data.errors).toHaveLength(1);
  });

  it('stores thousands of rows in one import', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const rows = Array.from({ length: 5000 }, (_, index) => {
      const day = new Date(Date.UTC(2010, 0, 1) + index * 86_400_000).toISOString().slice(0, 10);
      return `Maths,Topic ${index % 50},${index % 100},100,${day}`;
    });
    const response = await send('POST', `/v1/students/${studentId}/imports`, {
      content: ['subject,topic,score,max,date', ...rows].join('\n'),
    });
    expect(response.status).toBe(200);
    expect(response.body.data.assessments).toHaveLength(5000);
    const report = await send('GET', `/v1/reports/${studentId}`);
    expect(report.body.data.overall).toMatchObject({ topicCount: 50, assessmentCount: 5000 });
  });
});

describe('service', () => {
  it('reports health and documents itself without authentication', async () => {
    expect((await api.app.inject('/health')).json()).toEqual({ status: 'ok' });
    expect((await api.app.inject('/ready')).json()).toEqual({ status: 'ok' });
    const document = (await api.app.inject('/openapi.json')).json();
    expect(document.openapi).toBe('3.1.0');
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/v1/assessments',
        '/v1/students/{id}/progress',
        '/v1/topics/{id}/mastery',
        '/v1/students/{id}/weak-topics',
        '/v1/revision-plans',
        '/v1/reports/{id}',
      ]),
    );
    expect((await api.app.inject('/docs/')).statusCode).toBe(200);
  });

  it('uses the same error shape for unknown routes and malformed bodies', async () => {
    const missing = await api.app.inject('/nope');
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('not_found');
    const { key } = await api.signUp();
    const malformed = await api.app.inject({
      method: 'POST',
      url: '/v1/students',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      payload: '{"label":',
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json().error.code).toBe('bad_request');
  });
});
