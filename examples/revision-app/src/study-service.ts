import {
  OpenStudy,
  type Availability,
  type RevisionPlan,
  type StorageAdapter,
  type TopicAttention,
} from '@openstudy/core';
import type { QuizAttempt } from './quiz-app.js';

export interface Dashboard {
  units: { name: string; performance: number | null; trend: string; confidence: string }[];
  needsAttention: TopicAttention[];
}

/** The one place in the application that knows about OpenStudy. */
export class StudyService {
  readonly #engine: OpenStudy;

  constructor(options: { storage: StorageAdapter; today?: () => string }) {
    this.#engine = new OpenStudy({
      ...options,
      // Quizzes say more about the last few weeks than about last year.
      recencyHalfLifeDays: 60,
      revision: { sessionMinutes: 25 },
      // An application rule: only one session on each topic in any week.
      canSchedule: ({ topic, date, tasks }) =>
        !tasks.some((task) => task.topic === topic && daysApart(task.date, date) < 7),
    });
  }

  /** Safe to call repeatedly with the same attempts: known ones are skipped. */
  async recordAttempts(learnerId: string, attempts: QuizAttempt[]): Promise<number> {
    const added = await this.#engine.forStudent(learnerId).addAssessments(
      attempts.map((attempt) => ({
        id: attempt.attemptId,
        subject: attempt.course,
        topic: attempt.unit,
        // A missing result is null. It is never counted as zero.
        score: attempt.abandoned ? null : attempt.correct,
        maximumScore: attempt.questions,
        assessedAt: attempt.finishedAt,
        assessmentType: 'quiz' as const,
      })),
      { onDuplicate: 'skip' },
    );
    return added.length;
  }

  async dashboard(learnerId: string): Promise<Dashboard> {
    const engine = this.#engine.forStudent(learnerId);
    const [progress, attention] = await Promise.all([engine.getProgress(), engine.getWeakTopics()]);
    return {
      units: progress.subjects.flatMap((subject) =>
        subject.topics.map((topic) => ({
          name: topic.topic,
          performance: topic.weightedPerformance,
          trend: topic.trend.direction,
          confidence: topic.confidence.level,
        })),
      ),
      needsAttention: attention,
    };
  }

  async planRevision(
    learnerId: string,
    exam: { course: string; date: string },
    availability: Availability,
  ): Promise<RevisionPlan> {
    const engine = this.#engine.forStudent(learnerId);
    await engine.addUpcomingAssessment({ subject: exam.course, date: exam.date });
    return engine.createRevisionPlan({ availability });
  }
}

function daysApart(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}
