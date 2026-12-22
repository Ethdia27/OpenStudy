# Revision algorithm

This page explains how OpenStudy ranks topics and builds revision plans. The code is in [`packages/revision`](../packages/revision/src).

## Priorities

Each topic gets a score from 0 to 100, made of five factors:

| Factor              | Weight | 0 when                         | 1 when                               |
| ------------------- | ------ | ------------------------------ | ------------------------------------ |
| Performance         | 45%    | Mastery is at the target of 85 | Mastery is 0                         |
| Trend               | 15%    | Improving                      | Declining. Stable or unknown is 0.5. |
| Time since assessed | 15%    | Assessed today                 | 120 days ago or more, or never       |
| Upcoming assessment | 15%    | None within 60 days            | It is imminent                       |
| Your priority       | 10%    | Set to low                     | Set to high. Normal is 0.5.          |

```
score = 100 × (0.45 × performance + 0.15 × trend + 0.15 × staleness + 0.15 × upcoming + 0.10 × user)
```

Scores of 40 and above are `high`, and 25 and above are `medium`. Compare scores with each other rather than reading them as absolute.

Every priority lists its factors with their value, weight, points and an explanation, so you can answer "why this topic?"

### When evidence is thin

A topic with no results gets a neutral performance factor of 0.25. A topic with one result gets the average of 0.25 and what its result suggests. From two results on, the results decide. One poor result therefore cannot push a topic to the top by itself.

### Suggested activity

| Activity   | When                                 |
| ---------- | ------------------------------------ |
| `diagnose` | Fewer than 2 results: find out first |
| `relearn`  | Mastery is `emerging`                |
| `practise` | Mastery is `developing` or `secure`  |
| `maintain` | Mastery is `strong`                  |

## Plans

Plans fill the time the student has, day by day, in sessions of up to 45 minutes. Each session goes to the topic with the highest:

```
score ÷ (sessions already planned + 1)
```

This is the highest-averages method, used in some elections to share out seats in proportion to votes. Here it shares out time in proportion to priority. The most pressing topic comes first, and each session it gets lowers its claim, so the others get their turn.

As the plan moves forward, the upcoming assessment factor is recalculated for each day. Other factors stay as they were when the plan was made.

A session is only placed if:

- at least 20 minutes are left that day,
- the topic was last planned at least 2 days earlier,
- the topic still has an assessment ahead, if it had any recorded, and
- your own `canSchedule` rule, if you have one, allows it.

Time that cannot be filled is reported as `unusedMinutes`. A plan covers two weeks unless you set `endDate`, and at most 366 days.

## Completing and rescheduling

Tasks can be marked `completed`, `skipped` or back to `pending`.

`rescheduleRevisionPlan` moves overdue tasks into free time later in the same plan, highest priority first. Everything else stays where it is, so the plan the student knows changes as little as possible. Tasks that no longer fit are marked `missed`. If the plan has little free time, creating a new one gives better results.

## Settings

Pass these as `revision` when creating the engine, or store them with `PUT /v1/settings`.

| Setting                   | Default                      | Effect                                                             |
| ------------------------- | ---------------------------- | ------------------------------------------------------------------ |
| `factorWeights`           | 0.45, 0.15, 0.15, 0.15, 0.10 | Any scale. They are made to add up to 1, and 0 turns a factor off. |
| `targetMastery`           | 85                           | Mastery at which performance adds no pressure                      |
| `fullEvidenceAssessments` | 2                            | Results before performance counts in full                          |
| `staleAfterDays`          | 120                          | Age at which a topic is fully stale                                |
| `assessmentHorizonDays`   | 60                           | How far ahead upcoming assessments count                           |
| `sessionMinutes`          | 45                           | Longest session                                                    |
| `minimumSessionMinutes`   | 20                           | Shortest session worth planning                                    |
| `minimumGapDays`          | 2                            | Days between sessions on the same topic                            |
| `maximumTopics`           | 1000                         | Plan only the highest-ranked topics                                |

## Limits

The weights and thresholds are considered defaults, not findings from research. Spacing sessions and mixing topics are well supported study techniques, but this schedule has not been tested with students.
