# OpenStudy

An open source educational analytics engine designed to help developers build analytics that understand student performance, identity and learning gaps.

Give it assessment results. It tells you how a student is doing in each topic, whether they are improving, how sure it is, what to revise next and why. Every figure comes with the evidence and steps that produced it.

![The demo dashboard, showing overall performance, trends by subject and topics that need attention. All data is synthetic.](docs/images/overview.png)

- **Runs anywhere.** The engine is a TypeScript library. It needs no server, database or account, and works in Node.js and in the browser.
- **Explains itself.** No black box: each result lists the assessments behind it, their weights and the calculation.
- **Careful with evidence.** A missing result is never a zero, and one bad test never makes a topic "weak".
- **Private by default.** No telemetry and no network calls. Students are opaque IDs, not names.
- **Ready to host.** An optional REST API adds PostgreSQL storage, API keys and an OpenAPI document.

> **Status: 0.1, before the first release.** The packages are not on npm yet, so install from source as shown below. The API may change before 1.0. See the [roadmap](docs/roadmap.md) for what is and is not done.

## Quick start

You need Node.js 22.13 or later and [pnpm](https://pnpm.io/installation).

```bash
git clone https://github.com/Ethdia27/OpenStudy.git
```

```bash
cd OpenStudy && pnpm install && pnpm build:packages
```

```bash
pnpm --filter @openstudy/example-quick-start start
```

That runs [examples/quick-start](examples/quick-start/src/index.ts), which does this:

<!-- quick-start -->

```ts
import { OpenStudy } from '@openstudy/core';

const study = new OpenStudy({ recencyHalfLifeDays: 180 });

await study.addAssessment({
  subject: 'Chemistry',
  topic: 'Organic synthesis',
  score: 31,
  maximumScore: 50,
  assessedAt: '2026-03-02',
  assessmentType: 'test',
});
await study.addAssessment({
  subject: 'Chemistry',
  topic: 'Organic synthesis',
  score: 33,
  maximumScore: 50,
  assessedAt: '2026-04-20',
  assessmentType: 'test',
});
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
  asOf: '2026-06-30',
});

console.log(progress.weightedPerformance); // 72.3
console.log(progress.trend.direction); // improving
console.log(progress.mastery.level); // secure
console.log(progress.confidence.level); // medium
console.log(progress.explanation.summary);
// 72.3%, a weighted mean of 3 results. The latest, 84% on 2026-06-22, carries 41% of the weight.
```

To use the packages in your own project before they are published, see [Getting started](docs/getting-started.md#use-it-in-your-own-project).

## What you can do with it

```ts
await study.getWeakTopics(); // topics with several low results or a decline, with reasons
await study.getRevisionPriorities(); // every topic, ranked, with the five factors behind its score
await study.generateReport(); // the whole picture as JSON, including chart-ready series

await study.addUpcomingAssessment({ subject: 'Chemistry', date: '2026-07-20' });
await study.createRevisionPlan({ availability: { weekly: { monday: 60, saturday: 90 } } });

const preview = await study.previewImport(csvText); // errors by row, and duplicates
await study.importAssessments(csvText);

await study.exportData();
await study.deleteAllData();
```

## Try the dashboard

Open the [live demo](https://ethdia27.github.io/OpenStudy/), or run it yourself:

```bash
pnpm demo
```

The demo runs the same engine in your browser on synthetic data. It covers progress, assessment history, revision planning, and importing your own CSV or JSON files. What you enter stays in your browser.

## Packages

| Package                                      | What it is for                                        |
| -------------------------------------------- | ----------------------------------------------------- |
| [`@openstudy/core`](packages/core)           | The engine. Start here.                               |
| [`@openstudy/sdk`](packages/sdk)             | Typed client for a hosted OpenStudy API               |
| [`@openstudy/schemas`](packages/schemas)     | Zod schemas and types for every input and output      |
| [`@openstudy/analytics`](packages/analytics) | The calculations as pure functions                    |
| [`@openstudy/revision`](packages/revision)   | Priorities and scheduling as pure functions           |
| [`packages/api`](packages/api)               | The REST API, to host yourself. Not published to npm. |
| [`apps/demo`](apps/demo)                     | The dashboard                                         |

## Documentation

- [Getting started](docs/getting-started.md)
- [Integration guide](docs/integration-guide.md): add OpenStudy to an app you already have
- [REST API](docs/api.md)
- [Data and file formats](docs/data-schema.md)
- [Analytics methodology](docs/analytics-methodology.md) and [revision algorithm](docs/revision-algorithm.md)
- [Architecture](docs/architecture.md)
- [Security and privacy](docs/security-and-privacy.md)
- [Roadmap](docs/roadmap.md)

## What it is not

OpenStudy summarises marks. It does not measure ability, predict grades or diagnose anything, and its mastery estimate is a documented rule of thumb that has not been validated against outcomes. Do not use it on its own to make decisions that affect a student.

## Contributing

Contributions of every size are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains the setup, and there is a list of [good first issues](docs/good-first-issues.md). Ask questions and share ideas in [Discussions](https://github.com/Ethdia27/OpenStudy/discussions). Report security problems [privately](SECURITY.md).

## Licence

[MIT](LICENSE)
