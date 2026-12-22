import { OpenStudy } from '@openstudy/core';

const study = new OpenStudy({ recencyHalfLifeDays: 180 });

// The results are synthetic.
await study.addAssessments([
  {
    subject: 'Chemistry',
    topic: 'Organic synthesis',
    score: 31,
    maximumScore: 50,
    assessedAt: '2026-03-02',
    assessmentType: 'test',
  },
  {
    subject: 'Chemistry',
    topic: 'Organic synthesis',
    score: 33,
    maximumScore: 50,
    assessedAt: '2026-04-20',
    assessmentType: 'test',
  },
  {
    subject: 'Chemistry',
    topic: 'Organic synthesis',
    score: 42,
    maximumScore: 50,
    assessedAt: '2026-06-22',
    assessmentType: 'mock',
  },
]);

// `asOf` fixes the day the figures are calculated for. Leave it out to use today.
const progress = await study.getTopicProgress({
  subject: 'Chemistry',
  topic: 'Organic synthesis',
  asOf: '2026-06-30',
});

console.log(`Weighted performance: ${progress.weightedPerformance}%`);
console.log(`Trend:                ${progress.trend.direction}. ${progress.trend.explanation}`);
console.log(`Mastery estimate:     ${progress.mastery.estimate} (${progress.mastery.level})`);
console.log(
  `Confidence:           ${progress.confidence.level}. ${progress.confidence.explanation}`,
);
console.log(`\n${progress.explanation.summary}`);
