import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OpenStudyApiError, OpenStudyClient, OpenStudyConnectionError } from '@openstudy/sdk';
import { RESULT, createTestApi } from '../../api/test/helpers.js';

let api: Awaited<ReturnType<typeof createTestApi>>;
let baseUrl: string;
const requested = new Set<string>();

beforeAll(async () => {
  api = await createTestApi();
  api.app.addHook('onResponse', async (request) => {
    requested.add(`${request.method} ${request.routeOptions.url}`);
  });
  await api.app.listen({ host: '127.0.0.1', port: 0 });
  baseUrl = `http://127.0.0.1:${(api.app.server.address() as AddressInfo).port}`;
});
afterAll(() => api.close());

const connect = async () => new OpenStudyClient({ baseUrl, apiKey: (await api.signUp()).key });

describe('OpenStudyClient over HTTP', () => {
  it('covers every operation the API documents', async () => {
    const client = await connect();
    const { students, assessments, analytics, revision, account } = client;

    const student = await students.create({ label: 'Pseudonym' });
    expect(await students.get(student.id)).toEqual(student);
    expect((await students.list({ limit: 10 })).meta.total).toBe(1);

    const added = await assessments.create({ ...RESULT, studentId: student.id });
    expect(await assessments.get(added.id)).toEqual(added);
    const outcome = await assessments.import(student.id, {
      content: 'subject,topic,score,max,date\nChemistry,Bonding,5,10,01/06/2026',
      dateFormat: 'dmy',
    });
    expect(outcome.assessments[0]!.assessedAt).toBe('2026-06-01');
    expect((await assessments.list(student.id, { topic: 'Bonding' })).data).toHaveLength(1);

    const kinetics = await students.setTopic(student.id, {
      subject: 'Chemistry',
      topic: 'Kinetics',
    });
    expect(await students.listTopics(student.id, { subject: 'chemistry' })).toContainEqual(
      kinetics,
    );
    expect(await students.listSubjects(student.id)).toEqual([
      { name: 'Chemistry', topicCount: 3, assessmentCount: 2 },
    ]);

    expect((await analytics.progress(student.id)).assessmentCount).toBe(2);
    expect((await analytics.topicMastery(kinetics.id)).mastery.level).toBe('not_assessed');
    expect((await analytics.weakTopics(student.id))[0]!.topic).toBe('Bonding');
    expect((await analytics.report(student.id, { asOf: '2026-06-10' })).asOf).toBe('2026-06-10');

    const upcoming = await revision.addUpcomingAssessment(student.id, {
      subject: 'Chemistry',
      date: '2026-08-01',
    });
    expect(await revision.listUpcomingAssessments(student.id)).toEqual([upcoming]);
    expect(await revision.priorities(student.id)).toHaveLength(3);
    const plan = await revision.createPlan({
      studentId: student.id,
      availability: { weekly: { wednesday: 90, sunday: 90 } },
    });
    const done = await revision.updateTask(plan.id, plan.tasks[0]!.id, { status: 'completed' });
    expect(done.tasks[0]!.status).toBe('completed');
    const moved = await revision.reschedule(plan.id, { asOf: '2026-07-06' });
    expect(await revision.getPlan(plan.id)).toEqual(moved);
    expect(await revision.listPlans(student.id)).toEqual([moved]);
    await revision.deletePlan(plan.id);
    await revision.deleteUpcomingAssessment(upcoming.id);

    await account.replaceSettings({ analytics: { recencyHalfLifeDays: 60 } });
    expect((await account.getSettings()).analytics).toEqual({ recencyHalfLifeDays: 60 });
    const key = await account.createApiKey({ scope: 'read', label: 'Dashboard' });
    expect(await account.listApiKeys()).toHaveLength(2);
    await account.revokeApiKey(key.id);

    expect((await students.export(student.id)).assessments).toHaveLength(2);
    await assessments.delete(added.id);
    await students.delete(student.id);
    await account.eraseEverything();

    const { paths } = api.app.swagger() as { paths: Record<string, object> };
    const documented = Object.entries(paths)
      .filter(([path]) => path.startsWith('/v1/'))
      .flatMap(([path, methods]) =>
        Object.keys(methods).map(
          (method) => `${method.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ':$1')}`,
        ),
      );
    expect(documented.filter((operation) => !requested.has(operation))).toEqual([]);
  });

  it('pages through long lists', async () => {
    const client = await connect();
    const { id } = await client.students.create();
    const rows = Array.from({ length: 450 }, (_, index) => `Maths,${index},500,2026-01-01`);
    await client.assessments.import(id, {
      content: ['subject,score,max,date', ...rows].join('\n'),
    });
    const scores = new Set<number | null>();
    for await (const assessment of client.assessments.listAll(id)) scores.add(assessment.score);
    expect(scores.size).toBe(450);
  });

  it('turns API errors into typed errors', async () => {
    const client = await connect();
    const { id } = await client.students.create();
    const error = await client.assessments
      .create({ ...RESULT, studentId: id, score: 200 })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OpenStudyApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'validation_failed',
      details: [{ path: 'score' }],
      requestId: expect.any(String) as string,
    });
    const stranger = new OpenStudyClient({ baseUrl, apiKey: 'wrong' });
    await expect(stranger.students.list()).rejects.toMatchObject({ status: 401 });
  });
});

describe('connection problems', () => {
  const clientWith = (fetch: typeof globalThis.fetch, timeoutMs?: number) =>
    new OpenStudyClient({ baseUrl: 'https://api.test/', apiKey: 'key', fetch, timeoutMs });

  it('explains unreachable servers and timeouts', async () => {
    const unreachable = clientWith(() => Promise.reject(new TypeError('fetch failed')));
    await expect(unreachable.students.list()).rejects.toThrow(OpenStudyConnectionError);
    const slow = clientWith(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason as Error));
        }),
      10,
    );
    await expect(slow.students.list()).rejects.toThrow('within 10 ms');
  });

  it('copes with answers that are not from OpenStudy', async () => {
    const page = clientWith(() => Promise.resolve(new Response('<html>')));
    await expect(page.students.list()).rejects.toThrow('not JSON');
    const gateway = clientWith(() => Promise.resolve(new Response('<html>', { status: 502 })));
    await expect(gateway.students.list()).rejects.toMatchObject({ status: 502, code: 'unknown' });
    const limited = clientWith(() =>
      Promise.resolve(new Response('{}', { status: 429, headers: { 'retry-after': '7' } })),
    );
    await expect(limited.students.list()).rejects.toMatchObject({ retryAfterSeconds: 7 });
  });

  it('ignores slashes at the end of the base URL, however many there are', async () => {
    const urls: string[] = [];
    const fetch = ((url: URL) => {
      urls.push(url.href);
      return Promise.resolve(Response.json({ data: [] }));
    }) as typeof globalThis.fetch;
    const client = new OpenStudyClient({ baseUrl: 'https://api.test/study//', apiKey: 'k', fetch });
    await client.account.listApiKeys();
    expect(urls).toEqual(['https://api.test/study/v1/api-keys']);

    // Trimming with /\/+$/ takes quadratic time here, about 14 seconds.
    const hostile = `https://api.test${'/'.repeat(200_000)}x`;
    const started = performance.now();
    new OpenStudyClient({ baseUrl: hostile, apiKey: 'k' });
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('escapes IDs and requires sensible options', async () => {
    let url = '';
    const client = clientWith((input) => {
      url = String(input as URL);
      return Promise.resolve(new Response('{"data":{}}'));
    });
    await client.students.get('../account');
    expect(url).toBe('https://api.test/v1/students/..%2Faccount');
    expect(() => new OpenStudyClient({ baseUrl: 'api.test', apiKey: 'k' })).toThrow('baseUrl');
    expect(() => new OpenStudyClient({ baseUrl: 'https://api.test', apiKey: '' })).toThrow(
      'apiKey',
    );
  });
});
