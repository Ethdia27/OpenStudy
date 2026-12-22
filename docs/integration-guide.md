# Integration guide

This guide adds OpenStudy to an application that already has users and results. The finished code is in [examples/revision-app](../examples/revision-app/src), and runs with:

```bash
pnpm --filter @openstudy/example-revision-app start
```

## Library or API?

|                | `@openstudy/core`                               | REST API with `@openstudy/sdk`                           |
| -------------- | ----------------------------------------------- | -------------------------------------------------------- |
| Runs           | Inside your process or the browser              | As a separate service you host                           |
| Data lives     | Wherever your storage adapter puts it           | In the API's PostgreSQL database                         |
| Choose it when | Your application is in TypeScript or JavaScript | You use another language, or several services share data |

Both run the same engine and give the same figures.

## 1. Keep OpenStudy in one place

Write one module that translates between your data and OpenStudy's. The rest of your application should not need to know it exists.

```ts
import { OpenStudy, type StorageAdapter } from '@openstudy/core';

export class StudyService {
  readonly #engine: OpenStudy;

  constructor(storage: StorageAdapter) {
    this.#engine = new OpenStudy({ storage, recencyHalfLifeDays: 60 });
  }

  async recordAttempts(learnerId: string, attempts: QuizAttempt[]) {
    await this.#engine.forStudent(learnerId).addAssessments(
      attempts.map((attempt) => ({
        id: attempt.attemptId,
        subject: attempt.course,
        topic: attempt.unit,
        score: attempt.abandoned ? null : attempt.correct,
        maximumScore: attempt.questions,
        assessedAt: attempt.finishedAt,
        assessmentType: 'quiz' as const,
      })),
      { onDuplicate: 'skip' },
    );
  }
}
```

Three details matter here:

- **Pass your own `id`.** With `onDuplicate: 'skip'`, sending the same attempts again is harmless, so you can retry or replay.
- **Use `null` for a missing result.** Zero means the student sat it and scored nothing.
- **Take `learnerId` from your session, not from the request.** The library trusts the ID you give it. Checking who may see which student is your application's job.

## 2. Show the results

```ts
const engine = this.#engine.forStudent(learnerId);
const progress = await engine.getProgress();
const attention = await engine.getWeakTopics();
```

When presenting figures:

- Show confidence next to performance. "80%, low confidence" is honest; "80%" from one quiz is not.
- Show the `reasons` or `explanation` text. It is written to be displayed.
- Handle `null`. A topic without results has no performance, and that is different from 0%.
- Treat `not_enough_evidence` as a prompt to assess, not as a problem with the student.

`generateReport()` returns everything a dashboard needs in one object, including series for charts:

```ts
const report = await engine.generateReport();
report.charts.subjectPerformance;
// [{ name: 'GCSE Biology', points: [{ date, percentage, weightedPerformance }, …] }]
```

## 3. Plan revision

```ts
await engine.addUpcomingAssessment({ subject: 'GCSE Biology', date: '2026-06-19' });

const plan = await engine.createRevisionPlan({
  availability: {
    weekly: { monday: 25, wednesday: 50, saturday: 50 },
    overrides: { '2026-06-06': 0 }, // a day off
  },
});

await engine.updateRevisionTask(plan.id, plan.tasks[0].id, { status: 'completed' });
await engine.rescheduleRevisionPlan(plan.id); // moves overdue tasks into free time
```

Add your own rules with `canSchedule`. This allows one session on each topic in any week:

```ts
new OpenStudy({
  canSchedule: ({ topic, date, tasks }) =>
    !tasks.some((task) => task.topic === topic && daysApart(task.date, date) < 7),
});
```

## Store records in your own database

Implement [`StorageAdapter`](../packages/core/src/storage.ts). It has thirteen methods, all of them simple reads and writes; the engine does the rest. The main points:

- Every method receives the student's ID. Include it in every query.
- `insertAssessments` must store all entries or none. Throw `DuplicateAssessmentError` if an ID or a non-null fingerprint is already used by that student.
- Return `Assessment` objects exactly as they were stored.
- `deleteStudentData` must remove everything.

`MemoryStorage` in the same file is a complete and short example. [`PostgresStorage`](../packages/api/src/storage.ts) shows one for a relational database, and [its tests](../packages/api/test/storage.test.ts) are a useful checklist.

## Handle errors

Errors thrown on purpose extend `OpenStudyError` and have a stable `code`:

```ts
import { DuplicateAssessmentError, ValidationError } from '@openstudy/core';

try {
  await study.addAssessment(input);
} catch (error) {
  if (error instanceof ValidationError)
    showProblems(error.issues); // [{ path, message }]
  else if (error instanceof DuplicateAssessmentError) showAlreadyRecorded();
  else throw error;
}
```

| Class                      | `code`                 | Meaning                                                  |
| -------------------------- | ---------------------- | -------------------------------------------------------- |
| `ValidationError`          | `validation_failed`    | The input is invalid. `issues` lists each problem.       |
| `DuplicateAssessmentError` | `duplicate_assessment` | An identical assessment is already recorded.             |
| `NotFoundError`            | `not_found`            | There is no record with that ID for this student.        |
| `ImportError`              | `import_failed`        | The file could not be imported. `errors` lists the rows. |

## Test your integration

Fix the date with `today` or `asOf`, and use `@openstudy/core/sample-data` for realistic synthetic records:

```ts
import { MemoryStorage, OpenStudy } from '@openstudy/core';
import { loadSampleData } from '@openstudy/core/sample-data';

const study = new OpenStudy({ storage: new MemoryStorage(), today: () => '2026-05-31' });
await loadSampleData(study, '2026-05-31');
```
