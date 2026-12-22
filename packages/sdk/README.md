# @openstudy/sdk

A typed client for a hosted [OpenStudy](https://github.com/Ethdia27/OpenStudy) REST API. It uses `fetch` and has no dependencies beyond the shared types.

To run the analytics inside your own application, with no server, use `@openstudy/core` instead.

```bash
npm install @openstudy/sdk
```

```ts
import { OpenStudyApiError, OpenStudyClient } from '@openstudy/sdk';

const client = new OpenStudyClient({
  baseUrl: 'https://openstudy.example.com',
  apiKey: process.env.OPENSTUDY_API_KEY!,
});

const student = await client.students.create({ label: 'learner-7f3a' });
const weakTopics = await client.analytics.weakTopics(student.id);

try {
  await client.students.get('00000000-0000-4000-8000-000000000000');
} catch (error) {
  if (error instanceof OpenStudyApiError && error.code === 'not_found') {
    // error.status, error.details and error.requestId say more
  }
}
```

Methods are grouped as `students`, `assessments`, `analytics`, `revision` and `account`.

**Use it on a server.** An API key can reach every student in its account, so it must never be sent to a browser or an app.

Documentation: [REST API](https://github.com/Ethdia27/OpenStudy/blob/main/docs/api.md).
