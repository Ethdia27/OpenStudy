# @openstudy/revision

Revision priorities and scheduling for [OpenStudy](https://github.com/Ethdia27/OpenStudy), as pure functions.

Most applications should use `@openstudy/core`, which combines this with storage and analytics.

```bash
npm install @openstudy/revision
```

- `prioritiseRevision` ranks topics by five explained factors.
- `createRevisionPlan` shares out study time in proportion to priority.
- `updateTask` and `reschedulePlan` return a changed copy of a plan.
- `summarisePlan` counts how far through it the student is.

Documentation: [revision algorithm](https://github.com/Ethdia27/OpenStudy/blob/main/docs/revision-algorithm.md).
