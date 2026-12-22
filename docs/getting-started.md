# Getting started

## Requirements

- To use the libraries: Node.js 20.19 or later, or a current browser. The packages are ES modules only.
- To work in this repository or run the API: Node.js 22.13 or later and pnpm 10.

## Run the examples

```bash
git clone https://github.com/Ethdia27/OpenStudy.git
```

```bash
cd OpenStudy && pnpm install && pnpm build:packages
```

```bash
pnpm examples
```

- [quick-start](../examples/quick-start/src/index.ts): one file, one topic.
- [revision-app](../examples/revision-app/src/index.ts): an existing application that adds OpenStudy.
- [rest-client](../examples/rest-client/src/index.ts): calls a hosted API. It needs [the API running](api.md#run-it).

## Use it in your own project

The packages are not on npm yet. Once they are, this will be all you need:

```bash
npm install @openstudy/core
```

Until then, build tarballs from the repository:

```bash
pnpm -r --filter './packages/{schemas,analytics,revision,core}' exec pnpm pack --pack-destination /tmp/openstudy
```

Then install them together in your project:

```bash
npm install /tmp/openstudy/*.tgz
```

## Record results

```ts
import { OpenStudy } from '@openstudy/core';

const study = new OpenStudy();

await study.addAssessment({
  subject: 'Mathematics',
  title: 'Spring mock',
  score: 61,
  maximumScore: 80,
  assessedAt: '2026-04-20',
  assessmentType: 'mock',
  // Marks for each topic give much better topic figures than an overall mark.
  topics: [
    { topic: 'Integration', score: 24, maximumScore: 40 },
    { topic: 'Vectors', score: 37, maximumScore: 40 },
  ],
});
```

If there is no result, for example because the student was absent, pass `score: null`. It is counted as missing, never as zero.

Recording the same assessment twice throws a `DuplicateAssessmentError`. When adding many, choose what should happen:

```ts
await study.addAssessments(results, { onDuplicate: 'skip' }); // or 'allow', or 'error' (the default)
```

## Read the analytics

```ts
const { overallPerformance, subjects } = await study.getProgress();
const topic = await study.getTopicProgress({ subject: 'Mathematics', topic: 'Integration' });

topic.weightedPerformance; // number, or null if there are no results
topic.trend; // direction, size, strength and an explanation
topic.confidence; // level, score and the factors behind it
topic.mastery; // estimate, level and each step of the calculation
topic.explanation.evidence; // every result used, with its weight and influence
topic.history; // points for a chart
```

Every method accepts `asOf`, which calculates figures as they stood on that day and ignores later results. It defaults to today. Set it whenever you need reproducible output, for example in tests.

## Keep the data

By default records live in memory. Pass a storage adapter to keep them:

```ts
import { OpenStudy, WebStorage } from '@openstudy/core';
import { JsonFileStorage } from '@openstudy/core/node';

new OpenStudy({ storage: new WebStorage(localStorage) }); // in a browser
new OpenStudy({ storage: new JsonFileStorage('./openstudy-data.json') }); // in Node.js, one process
```

For an application with its own database, implement [`StorageAdapter`](integration-guide.md#store-records-in-your-own-database). To share data between services, host the [REST API](api.md).

## More than one student

```ts
const study = new OpenStudy({ storage });
const learner = study.forStudent('learner-7f3a');
await learner.getProgress();
```

Use an ID that means nothing outside your system. OpenStudy never needs a name.

## Change the rules

```ts
new OpenStudy({
  recencyHalfLifeDays: 90,
  analytics: {
    assessmentTypeWeights: { mock: 2, homework: 0.5 },
    attention: { performanceThreshold: 70 },
  },
  revision: { sessionMinutes: 30, targetMastery: 90 },
});
```

[Analytics methodology](analytics-methodology.md) and [Revision algorithm](revision-algorithm.md) describe every setting.
