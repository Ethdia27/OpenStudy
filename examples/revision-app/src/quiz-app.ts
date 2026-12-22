/**
 * Stands in for an application you already have: its own names, its own shapes, and
 * no knowledge of OpenStudy. The records are synthetic.
 */
export interface QuizAttempt {
  attemptId: string;
  learnerId: string;
  course: string;
  unit: string;
  correct: number;
  questions: number;
  finishedAt: string;
  abandoned: boolean;
}

const attempt = (
  attemptId: string,
  unit: string,
  correct: number,
  finishedAt: string,
  abandoned = false,
): QuizAttempt => ({
  attemptId,
  learnerId: 'learner-7f3a',
  course: 'GCSE Biology',
  unit,
  correct,
  questions: 20,
  finishedAt,
  abandoned,
});

export const quizAttempts: QuizAttempt[] = [
  attempt('a1', 'Cell biology', 11, '2026-04-06T16:20:00Z'),
  attempt('a2', 'Cell biology', 14, '2026-04-27T16:05:00Z'),
  attempt('a3', 'Cell biology', 17, '2026-05-18T15:58:00Z'),
  attempt('a4', 'Inheritance', 9, '2026-04-13T17:10:00Z'),
  attempt('a5', 'Inheritance', 10, '2026-05-04T17:02:00Z'),
  attempt('a6', 'Inheritance', 8, '2026-05-25T17:15:00Z'),
  attempt('a7', 'Ecology', 16, '2026-05-11T18:30:00Z'),
  // Abandoned attempts have no meaningful result.
  attempt('a8', 'Ecology', 2, '2026-05-26T18:30:00Z', true),
];
