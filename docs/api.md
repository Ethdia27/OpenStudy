# REST API

The API stores records in PostgreSQL and runs the same engine as `@openstudy/core`. You host it yourself; there is no public OpenStudy service.

- Browse every endpoint, with its parameters and responses, at `/docs` on a running server.
- [openapi.json](openapi.json) is the same information for tools and code generators.
- From TypeScript or JavaScript, use [`@openstudy/sdk`](../packages/sdk).

## Run it

You need Node.js 22.13 or later, pnpm, and PostgreSQL 15 or later. Docker can provide the database:

```bash
docker compose up -d
```

```bash
cp packages/api/.env.example packages/api/.env
```

```bash
pnpm install && pnpm build:packages
```

```bash
pnpm --filter @openstudy/api db:migrate
```

```bash
pnpm --filter @openstudy/api user:create
```

The last command prints an API key, once. Then start the server on http://localhost:3000:

```bash
pnpm --filter @openstudy/api dev
```

To start with synthetic data instead of an empty account, use `db:seed` in place of `user:create`. It prints a key and the ID of a sample student.

`docker compose --profile api up` builds and runs the API in a container too.

### Configuration

| Variable          | Default     | Purpose                                                            |
| ----------------- | ----------- | ------------------------------------------------------------------ |
| `DATABASE_URL`    | (required)  | PostgreSQL connection string                                       |
| `HOST`            | `127.0.0.1` | Address to listen on. Use `0.0.0.0` in a container.                |
| `PORT`            | `3000`      |                                                                    |
| `LOG_LEVEL`       | `info`      | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`     |
| `RATE_LIMIT_MAX`  | `300`       | Requests a minute from one IP address                              |
| `CORS_ORIGINS`    | (none)      | Comma-separated origins that may call the API from a browser       |
| `TRUSTED_PROXIES` | `0`         | Number of reverse proxies in front, so that client IPs are correct |

Before exposing the API to the internet, read the [deployment checklist](security-and-privacy.md#deployment-checklist).

## Authentication

Send an API key with every request to `/v1`:

```bash
curl http://localhost:3000/v1/students -H "Authorization: Bearer $OPENSTUDY_API_KEY"
```

A key belongs to an account, and an account sees only its own students. Records of other accounts answer `404`, as if they did not exist. Keys have the scope `read` or `write`, and can expire.

**Keep keys on your server.** A key gives access to every student in the account, so never put one in a web page or a mobile app. Your own backend should decide which student each person may see.

## A first session

```bash
curl -X POST http://localhost:3000/v1/students \
  -H "Authorization: Bearer $OPENSTUDY_API_KEY" -H "Content-Type: application/json" \
  -d '{"label": "learner-7f3a"}'
```

Use the `id` in the response as `STUDENT_ID`:

```bash
curl -X POST http://localhost:3000/v1/assessments \
  -H "Authorization: Bearer $OPENSTUDY_API_KEY" -H "Content-Type: application/json" \
  -d '{
    "studentId": "'"$STUDENT_ID"'",
    "subject": "Chemistry",
    "topic": "Organic synthesis",
    "score": 42,
    "maximumScore": 50,
    "assessedAt": "2026-06-22",
    "assessmentType": "mock"
  }'
```

```bash
curl "http://localhost:3000/v1/students/$STUDENT_ID/progress?asOf=2026-06-30" \
  -H "Authorization: Bearer $OPENSTUDY_API_KEY"
```

The same in TypeScript:

```ts
import { OpenStudyClient } from '@openstudy/sdk';

const client = new OpenStudyClient({ baseUrl: 'http://localhost:3000', apiKey });
const student = await client.students.create({ label: 'learner-7f3a' });
await client.assessments.create({
  studentId: student.id,
  subject: 'Chemistry',
  topic: 'Organic synthesis',
  score: 42,
  maximumScore: 50,
  assessedAt: '2026-06-22',
  assessmentType: 'mock',
});
const progress = await client.analytics.progress(student.id, { asOf: '2026-06-30' });
```

## Endpoints

| Students and records               |                                                   |
| ---------------------------------- | ------------------------------------------------- |
| `POST /v1/students`                | Create a student                                  |
| `GET /v1/students`                 | List students                                     |
| `GET /v1/students/:id`             | Get a student                                     |
| `DELETE /v1/students/:id`          | Erase a student and all of their records          |
| `GET /v1/students/:id/export`      | Export everything held about a student            |
| `GET /v1/students/:id/subjects`    | List subjects                                     |
| `GET /v1/students/:id/topics`      | List topics, with the IDs that `mastery` needs    |
| `PUT /v1/students/:id/topics`      | Register a topic, or change its revision priority |
| `POST /v1/assessments`             | Record an assessment                              |
| `GET /v1/students/:id/assessments` | Assessment history, newest first                  |
| `GET /v1/assessments/:id`          | Get an assessment                                 |
| `DELETE /v1/assessments/:id`       | Delete an assessment                              |
| `POST /v1/students/:id/imports`    | Import a CSV or JSON file. `dryRun` previews it.  |

| Analytics                          |                                                       |
| ---------------------------------- | ----------------------------------------------------- |
| `GET /v1/students/:id/progress`    | Progress in every subject and topic                   |
| `GET /v1/topics/:id/mastery`       | One topic: performance, trend, confidence and mastery |
| `GET /v1/students/:id/weak-topics` | Topics that need attention, with reasons              |
| `GET /v1/reports/:id`              | Full report. `:id` is the student's ID.               |

| Revision                                     |                                   |
| -------------------------------------------- | --------------------------------- |
| `GET /v1/students/:id/revision-priorities`   | Ranked topics, with factors       |
| `POST /v1/revision-plans`                    | Create a plan                     |
| `GET /v1/students/:id/revision-plans`        | List plans                        |
| `GET /v1/revision-plans/:id`                 | Get a plan                        |
| `DELETE /v1/revision-plans/:id`              | Delete a plan                     |
| `PATCH /v1/revision-plans/:id/tasks/:taskId` | Complete, skip or reopen a task   |
| `POST /v1/revision-plans/:id/reschedule`     | Move overdue tasks into free time |
| `POST /v1/students/:id/upcoming-assessments` | Record a future assessment        |
| `GET /v1/students/:id/upcoming-assessments`  | List future assessments           |
| `DELETE /v1/upcoming-assessments/:id`        | Delete a future assessment        |

| Account and service                           |                                                 |
| --------------------------------------------- | ----------------------------------------------- |
| `GET`, `POST /v1/api-keys`                    | List or create keys                             |
| `DELETE /v1/api-keys/:id`                     | Revoke a key                                    |
| `GET`, `PUT /v1/settings`                     | Analytics and revision settings for the account |
| `DELETE /v1/account?confirm=erase-everything` | Erase the account and all of its students       |
| `GET /health`, `GET /ready`                   | The service is up; the database answers         |

Analytics are calculated on request from the stored records, so they are never out of date.

## Responses

Success has `data`, and lists that come in pages add `meta`:

```json
{ "data": [], "meta": { "total": 120, "limit": 50, "offset": 0 } }
```

Errors always have the same shape. Rely on `code`, not on `message`:

```json
{
  "error": {
    "code": "validation_failed",
    "message": "The request is invalid.",
    "details": [{ "path": "score", "message": "must not exceed maximumScore (50)" }],
    "requestId": "0b9f6c1e-…"
  }
}
```

| Status | Code                                 | Meaning                                                          |
| ------ | ------------------------------------ | ---------------------------------------------------------------- |
| 400    | `validation_failed`, `bad_request`   | The request is invalid                                           |
| 401    | `unauthenticated`                    | The key is missing, wrong, revoked or expired                    |
| 403    | `forbidden`                          | The key can only read                                            |
| 404    | `not_found`                          | There is no such record in your account                          |
| 409    | `duplicate_assessment`, `key_in_use` | It was already recorded; or a key tried to revoke itself         |
| 422    | `import_failed`                      | The file has errors. `details` gives the row and column of each. |
| 429    | `rate_limited`                       | Wait for the number of seconds in `Retry-After`                  |
| 500    | `internal_error`                     | A fault in the server. Quote the `requestId` when reporting it.  |

## Notes

- **Dates.** `asOf` defaults to today in UTC. If your users are elsewhere, pass their date.
- **Duplicates.** Recording an identical assessment answers `409`. Send `"allowDuplicate": true` if it really happened twice.
- **Versions.** Breaking changes will come under a new prefix, such as `/v2`. Until OpenStudy 1.0, `/v1` may still change; every change is listed in the [changelog](../CHANGELOG.md).
