# Analytics methodology

This page explains how each figure is calculated, so that you can check it, question it and tune it. The code is in [`packages/analytics`](../packages/analytics/src).

All calculations are deterministic: the same records, settings and `asOf` day always give the same result.

## Principles

1. **Missing is not zero.** An assessment without a result is counted in `missingResultCount` and left out of every calculation.
2. **Say how sure you are.** Performance always comes with a confidence level.
3. **One result proves little.** Trends need three results. "Needs attention" needs at least two low ones.
4. **Show the working.** Each result includes its evidence, weights and steps.

## Evidence

An assessment becomes one piece of evidence for its subject and one for each topic it covers.

A topic's own marks are **direct** evidence. If a topic was covered but not marked separately, OpenStudy uses the marks that no other topic claims, shared between the topics without marks. This is **inferred** evidence. With _n_ such topics, each counts as 1/_n_ of a result.

Each piece of evidence has a weight:

```
weight = recency × assessment type × assessment weight × share
```

| Part              | Value                                                           |
| ----------------- | --------------------------------------------------------------- |
| Recency           | 2^(−*t*/_h_), where _t_ is age in days and _h_ is the half-life |
| Assessment type   | 1, unless set in `assessmentTypeWeights`                        |
| Assessment weight | The `weight` recorded with the assessment. 1 by default.        |
| Share             | 1 for direct evidence, 1/_n_ for inferred                       |

With the default half-life of 180 days, a result from 180 days ago counts half as much as one from today, and one from 360 days ago a quarter.

## Weighted performance

The weighted mean of the percentages. Using percentages means that assessments with different maximum marks can be compared.

**Example**, from the [quick start](../README.md#quick-start), as of 30 June:

| Result      | Age      | Weight | Influence |
| ----------- | -------- | ------ | --------- |
| 31/50 = 62% | 120 days | 0.630  | 27%       |
| 33/50 = 66% | 71 days  | 0.761  | 32%       |
| 42/50 = 84% | 8 days   | 0.970  | 41%       |

(62 × 0.630 + 66 × 0.761 + 84 × 0.970) ÷ (0.630 + 0.761 + 0.970) = **72.3%**

A subject's performance uses the overall marks of each assessment, once each, and not an average of its topics. Overall performance is the plain mean of the subjects, so a subject with many tests does not dominate.

## Trend

A trend compares every pair of results, which makes it resistant to a single unusual one:

- **Size** is the Theil–Sen slope: the median slope between all pairs, multiplied by the time covered.
- **Consistency** is Kendall's tau: how often a later result is higher than an earlier one, from −1 to 1.

| Direction           | When                                                                   |
| ------------------- | ---------------------------------------------------------------------- |
| `improving`         | Change of at least 5 points up, and tau of at least 0.4                |
| `declining`         | The same, downwards                                                    |
| `stable`            | Anything smaller or less consistent                                    |
| `insufficient_data` | Results on fewer than 3 different days, or covering fewer than 14 days |

Only results from the 365 days before the latest one are used. A trend is `tentative` below six results and `established` from there on. Unlike performance, trends do not weight results.

`improvement` is a separate, simpler figure: weighted performance now, minus weighted performance 90 days ago. It is `null` when there was nothing to compare with.

## Confidence

Confidence describes the evidence, not the student. It combines four factors:

| Factor       | Share | Full marks when                                                           |
| ------------ | ----- | ------------------------------------------------------------------------- |
| Quantity     | 40%   | There are 5 results                                                       |
| Recency      | 30%   | The latest result is from today. Halves with each half-life.              |
| Consistency  | 20%   | Consecutive results do not vary. Zero at a typical variation of 25 points |
| Completeness | 10%   | Topic marks, difficulty and type were all recorded                        |

A score of 0.7 is `high` and 0.4 is `medium`. Whatever the score, fewer than 3 results is always `low`, and fewer than 5 is never `high`.

Typical variation looks at the differences between consecutive results, so a steady improvement does not count as inconsistency.

## Mastery estimate

A single number from 0 to 100 that combines the above. The result includes each step.

1. **Adjust for difficulty.** Difficulty runs from 1 to 5, and 3 is typical. A result at 50% moves by 5 points for each step away from 3. The effect shrinks to nothing at 0% and 100%.
2. **Blend.** 75% recency-weighted mean and 25% long-run mean.
3. **Account for limited evidence.** The estimate is pulled towards 50, as if there were half a fresh result of 50%. The more recent evidence there is, the less this matters.
4. **Allow for inconsistency.** Subtract 0.15 points for each point of typical variation, up to 10.

| Estimate  | Level          |
| --------- | -------------- |
| None      | `not_assessed` |
| Under 40  | `emerging`     |
| 40 to 59  | `developing`   |
| 60 to 79  | `secure`       |
| 80 and up | `strong`       |

**Limits.** This is a transparent rule of thumb. It is not a psychometric model such as item response theory or Bayesian knowledge tracing, and its constants were chosen by judgement, not fitted to data. It has not been validated against exam outcomes. If you have consented, anonymised data and an interest in validating it, please [get involved](../CONTRIBUTING.md).

## Areas requiring attention

| Status                | When                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `needs_attention`     | Weighted performance is below 60%, with at least 2 results below 60%                               |
| `watch`               | Below 60% but with only one low result; or declining; or 15 points or more below the whole subject |
| `not_enough_evidence` | Fewer than 2 results, and nothing of concern so far                                                |
| `on_track`            | Everything else                                                                                    |

`getWeakTopics()` returns the first two, with reasons. Pass `includeAll: true` for every topic.

## Settings

Pass these as `analytics` when creating the engine, or store them with `PUT /v1/settings`.

| Setting                          | Default | Effect                                                  |
| -------------------------------- | ------- | ------------------------------------------------------- |
| `recencyHalfLifeDays`            | 180     | Shorter reacts faster; longer is steadier               |
| `assessmentTypeWeights`          | `{}`    | For example `{ mock: 2, homework: 0.5 }`                |
| `improvementPeriodDays`          | 90      | How far back `improvement` compares                     |
| `trend.minimumAssessments`       | 3       | Different days with results needed. Cannot go below 3.  |
| `trend.minimumSpanDays`          | 14      | Time the results must cover                             |
| `trend.windowDays`               | 365     | How far back a trend looks                              |
| `trend.changeThreshold`          | 5       | Smallest change that counts, in points                  |
| `trend.consistencyThreshold`     | 0.4     | Smallest tau that counts                                |
| `trend.establishedAssessments`   | 6       | Results before a trend stops being tentative            |
| `mastery.recentShare`            | 0.75    | Balance of recent and long-run performance              |
| `mastery.priorEstimate`          | 50      | What limited evidence is pulled towards                 |
| `mastery.priorStrength`          | 0.5     | Strength of the pull, in fresh results. 0 turns it off. |
| `mastery.difficultyAdjustment`   | 5       | Points for each difficulty step at 50%. 0 turns it off. |
| `mastery.inconsistencyPenalty`   | 0.15    | 0 turns it off                                          |
| `mastery.developingFrom`         | 40      | Level boundary                                          |
| `mastery.secureFrom`             | 60      | Level boundary                                          |
| `mastery.strongFrom`             | 80      | Level boundary                                          |
| `confidence.targetAssessments`   | 5       | Results needed for `high`                               |
| `confidence.minimumAssessments`  | 3       | Results needed for more than `low`                      |
| `confidence.variationLimit`      | 25      | Variation at which consistency reaches zero             |
| `attention.performanceThreshold` | 60      | What counts as low                                      |
| `attention.minimumAssessments`   | 2       | Low results needed. Cannot go below 2.                  |
| `attention.relativeGap`          | 15      | Points below the subject that put a topic on watch      |
