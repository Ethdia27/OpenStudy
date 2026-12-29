# Data and file formats

Schemas for everything here are in [`@openstudy/schemas`](../packages/schemas/src), as Zod schemas with TypeScript types.

## Assessment

| Field            | Type                     | Notes                                                                                                                 |
| ---------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `subject`        | string, required         |                                                                                                                       |
| `score`          | number or null, required | `null` means no result. Never treated as zero.                                                                        |
| `maximumScore`   | number, required         | Above zero                                                                                                            |
| `assessedAt`     | string, required         | `2026-06-22`, or a date-time with an offset such as `2026-06-22T09:30:00+01:00`                                       |
| `topic`          | string                   | Shorthand for an assessment of a single topic                                                                         |
| `topics`         | list                     | `{ topic, score, maximumScore, difficulty }` for each topic. Use this or `topic`, not both.                           |
| `title`          | string                   |                                                                                                                       |
| `assessmentType` | string                   | `exam`, `mock`, `past_paper`, `test`, `quiz`, `homework`, `essay`, `coursework`, `practical` or `other` (the default) |
| `examBoard`      | string                   | Any name                                                                                                              |
| `qualification`  | string                   | Any name or code                                                                                                      |
| `difficulty`     | number, 1 to 5           | 3 is typical                                                                                                          |
| `weight`         | number                   | Importance compared with a normal assessment. 1 by default.                                                           |
| `id`             | string                   | Generated if left out                                                                                                 |
| `metadata`       | object                   | Up to 50 values of your own. Not used in calculations.                                                                |

Rules:

- A score cannot be negative or above its maximum, and topic marks cannot add up to more than the overall marks.
- Unknown fields are rejected, so that a misspelt name is not silently ignored.
- Names are matched without regard to case or extra spaces. "Organic chemistry" and "organic Chemistry" are one topic.
- The day of `assessedAt` is taken as written and never converted between time zones.

Two assessments are duplicates if their subject, title, day, type, marks and topic marks are all the same.

Subjects, exam boards and qualifications are free text, so any education system works. `QUALIFICATIONS` and `EXAM_BOARDS` list common ones: GCSE, International GCSE, AS and A level, the IB and university degrees, with their UK and international boards. Other systems are [welcome](good-first-issues.md).

## CSV files

The first row names the columns. Commas, semicolons and tabs all work as separators.

```csv
subject,topic,score,maximumScore,assessedAt,assessmentType
Chemistry,Kinetics,18,25,2026-04-20,test
Chemistry,Bonding,,30,2026-05-04,test
```

The second row has an empty score, so it is recorded as having no result.

| Column                                | Also accepted as                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `subject` (required)                  | `course`                                                                                          |
| `score` (required)                    | `mark`, `marks`, `points earned`, `marks obtained`                                                |
| `maximumScore` (required)             | `max score`, `maximum`, `max`, `max marks`, `out of`, `total`, `points possible`, `maximum marks` |
| `assessedAt` (required)               | `date`, `assessment date`, `test date`, `exam date`                                               |
| `topic`                               | `unit`                                                                                            |
| `title`                               | `name`, `assessment`, `assessment name`, `paper`                                                  |
| `assessmentType`                      | `type`                                                                                            |
| `examBoard`                           | `board`                                                                                           |
| `qualification`                       | `level`                                                                                           |
| `difficulty`, `topicDifficulty`       |                                                                                                   |
| `weight`                              | `weighting`                                                                                       |
| `id`                                  | `assessment id`                                                                                   |
| `overallScore`, `overallMaximumScore` | `overall mark`, `overall max`                                                                     |

Case, spaces and punctuation in column names do not matter. Columns that are not recognised are reported and ignored.

**Several topics in one assessment.** Give the rows the same `id`:

```csv
id,subject,title,topic,score,maximumScore,assessedAt,assessmentType
mock-1,Physics,Spring mock,Waves,18,30,2026-04-20,mock
mock-1,Physics,Spring mock,Fields,12,30,2026-04-20,mock
```

The overall marks are the sum of the topics, unless `overallScore` and `overallMaximumScore` are given.

**Dates.** Only ISO dates are accepted by default, because 03/04/2026 means two different days. Choose `dateFormat: 'dmy'` or `'mdy'` for other files.

**Limits.** 10 MB and 20,000 rows for each file, in the library and the API.

## JSON files

Either a list of assessments, or an object with an `assessments` list. Files from `exportData()` work as they are; only their assessments are imported.

```json
[
  {
    "subject": "Chemistry",
    "topic": "Kinetics",
    "score": 18,
    "maximumScore": 25,
    "assessedAt": "2026-04-20"
  }
]
```

## Importing

```ts
const preview = await study.previewImport(text); // changes nothing
preview.summary; // { new: 12, duplicates: 3, errors: 1 }
preview.errors; // [{ row: 7, field: 'score', message: 'must not exceed maximumScore (30)' }]

await study.importAssessments(text); // throws if any row is invalid, and imports nothing
await study.importAssessments(text, { skipInvalid: true }); // imports the valid rows
```

Duplicates are always left out and counted.

## Exporting

- `exportData()` returns everything held about the student as JSON, marked with a format and version.
- `exportAssessmentsCsv()` returns assessments in the format above, so they can be imported again. Text that a spreadsheet could run as a formula is made harmless.

## Database

The API's tables, defined in [`schema.ts`](../packages/api/src/db/schema.ts):

```mermaid
erDiagram
  users ||--o{ api_keys : has
  users ||--o| user_settings : has
  users ||--o{ students : owns
  users |o--o{ qualifications : adds
  students ||--o{ subjects : studies
  subjects ||--o{ topics : contains
  students ||--o{ assessments : sits
  subjects ||--o{ assessments : in
  qualifications |o--o{ assessments : towards
  assessments ||--o{ assessment_results : "breaks down into"
  topics ||--o{ assessment_results : "measured by"
  students ||--o{ upcoming_assessments : expects
  upcoming_assessments ||--o{ upcoming_assessment_topics : covers
  topics ||--o{ upcoming_assessment_topics : "covered by"
  students ||--o{ revision_plans : follows
  revision_plans ||--o{ revision_tasks : contains
  topics ||--o{ revision_tasks : revises
```

`users` are API accounts, such as an application or a school. They are not students. Deleting a user or a student deletes everything below it.

Reports and analytics are not stored. They are calculated from the assessments when asked for.
