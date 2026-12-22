# @openstudy/core

The OpenStudy engine. Record assessments, understand progress and plan revision, with an explanation for every figure. It runs in Node.js and in the browser, without a server.

```bash
npm install @openstudy/core
```

```ts
import { OpenStudy } from '@openstudy/core';

const study = new OpenStudy({ recencyHalfLifeDays: 180 });

await study.addAssessment({
  subject: 'Chemistry',
  topic: 'Organic synthesis',
  score: 42,
  maximumScore: 50,
  assessedAt: '2026-06-22',
  assessmentType: 'mock',
});

const progress = await study.getTopicProgress({
  subject: 'Chemistry',
  topic: 'Organic synthesis',
});
```

| To                      | Use                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Record results          | `addAssessment`, `addAssessments`, `listAssessments`, `getAssessment`, `deleteAssessment`, `compareAssessments`                    |
| Read analytics          | `getProgress`, `getSubjectProgress`, `getTopicProgress`, `getWeakTopics`, `generateReport`                                         |
| Plan revision           | `addUpcomingAssessment`, `setTopic`, `getRevisionPriorities`, `createRevisionPlan`, `updateRevisionTask`, `rescheduleRevisionPlan` |
| Import and export       | `previewImport`, `importAssessments`, `exportData`, `exportAssessmentsCsv`, `deleteAllData`                                        |
| Work with many students | `forStudent(id)`                                                                                                                   |

Records live in memory by default. Pass `storage` to keep them: `WebStorage` for browsers, `JsonFileStorage` from `@openstudy/core/node`, or your own `StorageAdapter`.

`@openstudy/core/sample-data` provides synthetic records for tests and demonstrations.

Documentation: [getting started](https://github.com/Ethdia27/OpenStudy/blob/main/docs/getting-started.md), [integration guide](https://github.com/Ethdia27/OpenStudy/blob/main/docs/integration-guide.md), [methodology](https://github.com/Ethdia27/OpenStudy/blob/main/docs/analytics-methodology.md).
