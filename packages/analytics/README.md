# @openstudy/analytics

The calculations behind [OpenStudy](https://github.com/Ethdia27/OpenStudy), as pure functions: weighted performance, trends, confidence, mastery estimates and areas requiring attention.

Most applications should use `@openstudy/core`, which adds validation, storage and imports. Use this package if you already hold valid assessments and only want the figures.

```bash
npm install @openstudy/analytics
```

```ts
import { calculateStudentProgress, resolveAnalyticsConfig } from '@openstudy/analytics';

const progress = calculateStudentProgress('learner-7f3a', assessments, {
  asOf: '2026-06-30',
  config: resolveAnalyticsConfig({ recencyHalfLifeDays: 90 }),
});
```

The functions never read the clock, so `asOf` is required.

Documentation: [methodology](https://github.com/Ethdia27/OpenStudy/blob/main/docs/analytics-methodology.md).
