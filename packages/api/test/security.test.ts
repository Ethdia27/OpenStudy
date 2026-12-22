import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, createApiKey, loadConfig } from '@openstudy/api';
import { apiKeys, qualifications, students, subjects, topics, users } from '../src/db/schema.js';
import { RESULT, createTestApi } from './helpers.js';

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.close());

/** Every documented operation under /v1, with example IDs filled in. */
async function operations(ids: Record<string, string>) {
  await api.app.ready();
  const { paths } = api.app.swagger() as { paths: Record<string, Record<string, unknown>> };
  return Object.entries(paths)
    .filter(([path]) => path.startsWith('/v1/'))
    .flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => {
        const resource = path.split('/')[2]!;
        const url = path
          .replace('{taskId}', ids.task!)
          .replace('{id}', ids[resource] ?? ids.students!);
        return { method: method.toUpperCase() as 'GET', path, url };
      }),
    );
}

const ids = {
  students: '00000000-0000-4000-8000-000000000001',
  task: '00000000-0000-4000-8000-000000000002',
};

describe('authentication', () => {
  it('is required by every operation that can touch data', async () => {
    const all = await operations(ids);
    expect(all.length).toBeGreaterThan(25);
    for (const { method, url } of all) {
      const response = await api.app.inject({ method, url });
      expect(response.statusCode, `${method} ${url}`).toBe(401);
      expect(response.json().error.code).toBe('unauthenticated');
    }
  });

  it.each(['', 'Bearer', 'Bearer nope', 'Basic dXNlcjpwYXNz', `Bearer ostudy_${'A'.repeat(43)}`])(
    'rejects the header %j',
    async (authorization) => {
      const response = await api.app.inject({ url: '/v1/students', headers: { authorization } });
      expect(response.statusCode).toBe(401);
      expect(response.headers['www-authenticate']).toBe('Bearer');
    },
  );

  it('rejects expired and revoked keys', async () => {
    const { userId, send, as } = await api.signUp();
    const expired = await createApiKey(api.db, {
      userId,
      scope: 'write',
      expiresAt: new Date(Date.now() - 1000),
    });
    expect((await as(expired.key)('GET', '/v1/students')).status).toBe(401);

    const created = await send('POST', '/v1/api-keys', { scope: 'write' });
    const second = as(created.body.data.key);
    expect((await second('GET', '/v1/students')).status).toBe(200);
    expect((await send('DELETE', `/v1/api-keys/${created.body.data.id}`)).status).toBe(204);
    expect((await second('GET', '/v1/students')).status).toBe(401);
  });

  it('stores only a hash and shows a key once', async () => {
    const { key, userId, send } = await api.signUp();
    const [row] = await api.db.select().from(apiKeys).where(eq(apiKeys.userId, userId));
    expect(JSON.stringify(row)).not.toContain(key.slice(12));
    const listed = await send('GET', '/v1/api-keys');
    expect(JSON.stringify(listed.body)).not.toContain(key.slice(12));
    const own = await send('DELETE', `/v1/api-keys/${row!.id}`);
    expect(own.body.error.code).toBe('key_in_use');
  });

  it('keeps read-only keys read-only', async () => {
    const { send, as, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const { body } = await send('POST', '/v1/api-keys', { scope: 'read' });
    const readOnly = as(body.data.key);
    expect((await readOnly('GET', `/v1/students/${studentId}`)).status).toBe(200);
    for (const { method, url } of await operations({ ...ids, students: studentId })) {
      if (method === 'GET') continue;
      expect((await readOnly(method, url, {})).status, `${method} ${url}`).toBe(403);
    }
  });
});

describe('isolation between accounts', () => {
  it("answers exactly as if another account's records did not exist", async () => {
    const owner = await api.signUp();
    const stranger = await api.signUp();
    const studentId = await owner.createStudent();
    const assessment = await owner.send('POST', '/v1/assessments', { ...RESULT, studentId });
    const topicList = await owner.send('GET', `/v1/students/${studentId}/topics`);
    const upcoming = await owner.send('POST', `/v1/students/${studentId}/upcoming-assessments`, {
      subject: 'Chemistry',
      date: '2026-08-01',
    });
    const plan = await owner.send('POST', '/v1/revision-plans', {
      studentId,
      availability: { weekly: { friday: 60 } },
    });
    const keys = await owner.send('GET', '/v1/api-keys');
    const real = {
      students: studentId,
      reports: studentId,
      assessments: assessment.body.data.id,
      topics: topicList.body.data[0].id,
      'upcoming-assessments': upcoming.body.data.id,
      'revision-plans': plan.body.data.id,
      'api-keys': keys.body.data[0].id,
      task: plan.body.data.tasks[0].id,
    };
    const bodies: Record<string, object> = {
      'PUT /v1/students/{id}/topics': { subject: 'Chemistry', topic: 'Injected' },
      'POST /v1/students/{id}/upcoming-assessments': { subject: 'A', date: '2026-08-02' },
      'POST /v1/students/{id}/imports': { content: '[]' },
      'POST /v1/assessments': { ...RESULT, studentId, score: 1 },
      'POST /v1/revision-plans': { studentId, availability: { weekly: {} } },
      'PATCH /v1/revision-plans/{id}/tasks/{taskId}': { status: 'skipped' },
      'POST /v1/revision-plans/{id}/reschedule': {},
    };

    const before = await owner.send('GET', `/v1/students/${studentId}/export`);
    let checked = 0;
    for (const { method, path, url } of await operations(real)) {
      const body = bodies[`${method} ${path}`];
      if (!path.includes('{id}') && !body) continue;
      const response = await stranger.send(method, url, body);
      expect(response.status, `${method} ${path}`).toBe(404);
      const error = JSON.stringify(response.body);
      expect(error).not.toContain('Chemistry');
      expect(error).not.toContain('Energetics');
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
    expect(await owner.send('GET', `/v1/students/${studentId}/export`)).toMatchObject({
      body: before.body,
    });
    expect((await stranger.send('GET', '/v1/students')).body.meta.total).toBe(0);
  });

  it('keeps students of one account apart', async () => {
    const { send, createStudent } = await api.signUp();
    const [first, second] = [await createStudent(), await createStudent()];
    await send('POST', '/v1/assessments', { ...RESULT, studentId: first });
    expect((await send('GET', `/v1/reports/${second}`)).body.data.overall.assessmentCount).toBe(0);
    // The same result for someone else is not a duplicate.
    const same = await send('POST', '/v1/assessments', { ...RESULT, studentId: second });
    expect(same.status).toBe(201);
  });

  it('does not let imported IDs collide across students', async () => {
    const content = 'id,subject,score,max,date\nshared-id,Maths,1,2,2026-01-01';
    const imported: string[] = [];
    for (const account of [await api.signUp(), await api.signUp()]) {
      const url = `/v1/students/${await account.createStudent()}/imports`;
      const response = await account.send('POST', url, { content });
      expect(response.status).toBe(200);
      imported.push(response.body.data.assessments[0].id);
    }
    expect(imported[0]).not.toBe(imported[1]);
  });
});

describe('erasure', () => {
  it('removes every row belonging to an account and nothing else', async () => {
    const leaving = await api.signUp();
    const staying = await api.signUp();
    for (const account of [leaving, staying]) {
      const studentId = await account.createStudent();
      await account.send('POST', '/v1/assessments', {
        ...RESULT,
        studentId,
        qualification: 'School-specific award',
      });
      await account.send('POST', '/v1/revision-plans', {
        studentId,
        availability: { weekly: { friday: 60 } },
      });
      await account.send('PUT', '/v1/settings', {});
    }
    expect((await leaving.send('DELETE', '/v1/account')).status).toBe(400);
    expect((await leaving.send('DELETE', '/v1/account?confirm=erase-everything')).status).toBe(204);
    expect((await leaving.send('GET', '/v1/students')).status).toBe(401);

    const rows = async (userId: string) => [
      (await api.db.select().from(users).where(eq(users.id, userId))).length,
      (await api.db.select().from(qualifications).where(eq(qualifications.userId, userId))).length,
      (await api.db.select().from(students).where(eq(students.userId, userId))).length,
    ];
    expect(await rows(leaving.userId)).toEqual([0, 0, 0]);
    expect(await rows(staying.userId)).toEqual([1, 1, 1]);
    expect((await staying.send('GET', '/v1/students')).body.meta.total).toBe(1);
  });

  it('leaves no subjects or topics behind when a student is erased', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const subject = 'Erasure subject';
    await send('POST', '/v1/assessments', {
      ...RESULT,
      studentId,
      subject,
      topic: 'Erasure topic',
    });
    await send('DELETE', `/v1/students/${studentId}`);
    expect(await api.db.select().from(subjects).where(eq(subjects.name, subject))).toEqual([]);
    expect(await api.db.select().from(topics).where(eq(topics.name, 'Erasure topic'))).toEqual([]);
  });
});

describe('leaks and limits', () => {
  it('logs neither student data nor credentials', async () => {
    const { send, createStudent, key } = await api.signUp();
    const studentId = await createStudent();
    api.logs.length = 0;
    const secret = { ...RESULT, studentId, subject: 'SecretSubject', title: 'SecretTitle' };
    await send('POST', '/v1/assessments', secret);
    await send('POST', '/v1/assessments', { ...secret, score: -5 });
    await send('GET', `/v1/students/${studentId}/assessments?subject=SecretSubject`);
    const output = api.logs.join('');
    expect(output).toContain('/v1/students/:id/assessments');
    expect(output).not.toContain('Secret');
    expect(output).not.toContain(key);
    expect(output).not.toContain(studentId);
  });

  it('hides internal errors from callers and records from logs', async () => {
    const { key } = await api.signUp();
    const logs: string[] = [];
    const broken = new Proxy(api.db, {
      get: (target, property, receiver) =>
        property === 'insert'
          ? () => {
              throw new Error('Failed query: insert … params: SecretLabel');
            }
          : (Reflect.get(target, property, receiver) as unknown),
    });
    const app = await buildApp({
      db: broken,
      config: { logLevel: 'info', rateLimitMax: 100, corsOrigins: [], trustedProxies: 0 },
      logStream: { write: (line) => void logs.push(line) },
    });
    const response = await app.inject({
      method: 'POST',
      url: '/v1/students',
      headers: { authorization: `Bearer ${key}` },
      payload: { label: 'SecretLabel' },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe('internal_error');
    expect(response.body).not.toContain('SecretLabel');
    expect(logs.join('')).toContain('request failed');
    expect(logs.join('')).not.toContain('SecretLabel');
    await app.close();
  });

  it('treats SQL in names as text', async () => {
    const { send, createStudent } = await api.signUp();
    const studentId = await createStudent();
    const subject = "x'); drop table students; --";
    await send('POST', '/v1/assessments', { ...RESULT, studentId, subject });
    const listed = await send('GET', `/v1/students/${studentId}/subjects`);
    expect(listed.body.data[0].name).toBe(subject);
  });

  it('sends protective headers and no CORS permission by default', async () => {
    const { send } = await api.signUp();
    const { headers } = await send('GET', '/v1/students');
    expect(headers['cache-control']).toBe('no-store');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['strict-transport-security']).toBeTruthy();
    const cross = await api.app.inject({
      url: '/health',
      headers: { origin: 'https://example.com' },
    });
    expect(cross.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('limits request rates and body sizes', async () => {
    const limited = await buildApp({
      db: api.db,
      config: { logLevel: 'silent', rateLimitMax: 3, corsOrigins: [], trustedProxies: 0 },
    });
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      // A forged address must not avoid the limit when no proxy is trusted.
      const headers = { 'x-forwarded-for': `10.0.0.${i}` };
      statuses.push((await limited.inject({ url: '/v1/students', headers })).statusCode);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
    expect((await limited.inject('/health')).json().error.code).toBe('rate_limited');
    await limited.close();

    const { send } = await api.signUp();
    const large = await send('POST', '/v1/students', { label: 'x'.repeat(2_000_000) });
    expect(large.status).toBe(413);
  });
});

describe('configuration', () => {
  it('names invalid variables without repeating their values', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL');
    expect(() =>
      loadConfig({ DATABASE_URL: 'postgres://user:hunter2@host/db', PORT: 'hunter2' }),
    ).toThrow(/^(?!.*hunter2).*PORT/);
    expect(
      loadConfig({ DATABASE_URL: 'x', CORS_ORIGINS: 'https://a.test, https://b.test' }),
    ).toMatchObject({
      host: '127.0.0.1',
      port: 3000,
      corsOrigins: ['https://a.test', 'https://b.test'],
    });
  });
});
