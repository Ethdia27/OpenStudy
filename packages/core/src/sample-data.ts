import type {
  AssessmentInput,
  AssessmentType,
  Availability,
  UpcomingAssessmentInput,
} from '@openstudy/schemas';
import { addDays } from '@openstudy/schemas';
import type { OpenStudy } from './openstudy.js';

/**
 * Synthetic data for demonstrations, seeds and tests. Every value is generated from
 * the fixed patterns below; none of it describes a real student.
 */
export interface SampleData {
  assessments: AssessmentInput[];
  upcomingAssessments: UpcomingAssessmentInput[];
  untestedTopics: { subject: string; topic: string }[];
  availability: Availability;
}

interface TopicPattern {
  topic: string;
  /** Expected percentage at the start and end of the period. */
  from: number;
  to: number;
  /** Largest random deviation from the pattern, in points. */
  noise: number;
}

interface SubjectPattern {
  subject: string;
  examBoard: string;
  /** Days before the reference day on which each topic test was sat. */
  testOffset: number;
  /** Results on one topic alternate between these, starting with the first. */
  assessmentTypes: [AssessmentType, AssessmentType];
  topics: TopicPattern[];
  untested: string;
}

const SUBJECTS: SubjectPattern[] = [
  {
    subject: 'Chemistry',
    examBoard: 'AQA',
    testOffset: 3,
    assessmentTypes: ['test', 'quiz'],
    topics: [
      { topic: 'Energetics', from: 52, to: 88, noise: 4 },
      { topic: 'Bonding', from: 74, to: 78, noise: 5 },
      { topic: 'Kinetics', from: 48, to: 46, noise: 6 },
      { topic: 'Organic synthesis', from: 70, to: 55, noise: 4 },
    ],
    untested: 'Electrochemistry',
  },
  {
    subject: 'Mathematics',
    examBoard: 'Pearson Edexcel',
    testOffset: 6,
    assessmentTypes: ['test', 'quiz'],
    topics: [
      { topic: 'Differentiation', from: 78, to: 93, noise: 3 },
      { topic: 'Integration', from: 58, to: 76, noise: 5 },
      { topic: 'Vectors', from: 82, to: 84, noise: 4 },
      { topic: 'Statistics', from: 66, to: 57, noise: 12 },
    ],
    untested: 'Differential equations',
  },
  {
    subject: 'Physics',
    examBoard: 'OCR',
    testOffset: 9,
    assessmentTypes: ['test', 'quiz'],
    topics: [
      { topic: 'Mechanics', from: 72, to: 85, noise: 4 },
      { topic: 'Waves', from: 61, to: 63, noise: 5 },
      { topic: 'Electric circuits', from: 45, to: 58, noise: 5 },
      { topic: 'Fields', from: 55, to: 50, noise: 5 },
    ],
    untested: 'Nuclear physics',
  },
  {
    subject: 'History',
    examBoard: 'AQA',
    testOffset: 5,
    assessmentTypes: ['essay', 'test'],
    topics: [
      { topic: 'Tudor England', from: 64, to: 79, noise: 5 },
      { topic: 'Weimar and Nazi Germany', from: 58, to: 66, noise: 6 },
      { topic: 'The Cold War', from: 71, to: 69, noise: 5 },
      { topic: 'Source evaluation', from: 57, to: 49, noise: 5 },
    ],
    untested: 'Historical interpretations',
  },
  {
    subject: 'English Literature',
    examBoard: 'AQA',
    testOffset: 8,
    assessmentTypes: ['essay', 'test'],
    topics: [
      { topic: 'Othello', from: 66, to: 82, noise: 4 },
      { topic: 'The Great Gatsby', from: 74, to: 76, noise: 5 },
      { topic: 'Comparing poems', from: 53, to: 62, noise: 6 },
      { topic: 'Unseen poetry', from: 60, to: 52, noise: 5 },
    ],
    untested: 'Literary criticism',
  },
];

const PERIOD_DAYS = 280;
const TESTS_PER_TOPIC = 5;
const TEST_MARKS = [20, 25, 30, 40, 50];

/** A small seeded generator, so that the sample is identical on every run. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Builds the sample so that its latest results fall just before `today`. */
export function createSampleData(today: string): SampleData {
  const random = createRandom(2026);
  const assessments: AssessmentInput[] = [];
  const mark = (pattern: TopicPattern, daysAgo: number, maximum: number) => {
    const progress = 1 - daysAgo / PERIOD_DAYS;
    const expected = pattern.from + (pattern.to - pattern.from) * progress;
    const percentage = expected + (random() * 2 - 1) * pattern.noise;
    return Math.round((Math.min(100, Math.max(0, percentage)) / 100) * maximum);
  };

  for (const { subject, examBoard, testOffset, assessmentTypes, topics } of SUBJECTS) {
    const common = { subject, examBoard, qualification: 'A-level' };

    topics.forEach((pattern, topicIndex) => {
      for (let test = 0; test < TESTS_PER_TOPIC; test++) {
        const daysAgo = testOffset + topicIndex * 9 + (TESTS_PER_TOPIC - 1 - test) * 52;
        const assessmentType = assessmentTypes[test % 2]!;
        const maximumScore = TEST_MARKS[(test + topicIndex) % TEST_MARKS.length]!;
        assessments.push({
          ...common,
          title: `${pattern.topic} ${assessmentType === 'essay' ? 'essay' : 'test'} ${test + 1}`,
          topic: pattern.topic,
          score: mark(pattern, daysAgo, maximumScore),
          maximumScore,
          assessedAt: addDays(today, -daysAgo),
          assessmentType,
          difficulty: 2 + ((test + topicIndex) % 3),
        });
      }
    });

    // Mock papers cover every topic, with marks for each.
    for (const [index, daysAgo] of [150 + testOffset, 40 + testOffset].entries()) {
      const results = topics.map((pattern) => ({
        topic: pattern.topic,
        score: mark(pattern, daysAgo, 25),
        maximumScore: 25,
      }));
      assessments.push({
        ...common,
        title: `Mock paper ${index + 1}`,
        topics: results,
        score: results.reduce((sum, result) => sum + result.score, 0),
        maximumScore: 100,
        assessedAt: addDays(today, -daysAgo),
        assessmentType: 'mock',
        difficulty: 4,
        weight: 2,
      });
    }
  }

  // One missed test, to show that a missing result is not treated as zero.
  assessments.push({
    subject: 'Physics',
    examBoard: 'OCR',
    qualification: 'A-level',
    title: 'Waves practical',
    topic: 'Waves',
    score: null,
    maximumScore: 30,
    assessedAt: addDays(today, -12),
    assessmentType: 'practical',
  });

  return {
    assessments,
    upcomingAssessments: [
      {
        subject: 'Chemistry',
        title: 'Unit assessment',
        date: addDays(today, 16),
        topics: ['Kinetics', 'Organic synthesis'],
      },
      { subject: 'Mathematics', title: 'Paper 1', date: addDays(today, 24) },
      { subject: 'Physics', title: 'Paper 1', date: addDays(today, 31) },
      { subject: 'History', title: 'Paper 1', date: addDays(today, 27) },
      { subject: 'English Literature', title: 'Paper 1', date: addDays(today, 34) },
    ],
    untestedTopics: SUBJECTS.map(({ subject, untested }) => ({ subject, topic: untested })),
    availability: {
      weekly: { monday: 60, tuesday: 45, wednesday: 60, thursday: 45, saturday: 120, sunday: 90 },
    },
  };
}

/** Records the sample data for a student. */
export async function loadSampleData(study: OpenStudy, today: string): Promise<SampleData> {
  const sample = createSampleData(today);
  for (const topic of sample.untestedTopics) await study.setTopic(topic);
  await study.addAssessments(sample.assessments);
  for (const upcoming of sample.upcomingAssessments) await study.addUpcomingAssessment(upcoming);
  return sample;
}
