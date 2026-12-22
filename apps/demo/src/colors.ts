import type { StudentProgress } from '@openstudy/core';

const SLOTS = 8;

/**
 * A subject's chart colour. It depends on the subject's place among all subjects,
 * never on the current filter, so a subject keeps its colour everywhere.
 */
export function subjectColor(progress: StudentProgress, subject: string): string {
  const index = progress.subjects.findIndex((item) => item.subject === subject);
  return index >= 0 && index < SLOTS ? `var(--series-${index + 1})` : 'var(--muted-mark)';
}
