import { MemoryStorage } from '@openstudy/core';
import { quizAttempts } from './quiz-app.js';
import { StudyService } from './study-service.js';

// In a real application, pass a StorageAdapter that uses your own database, and
// leave out `today`. It is fixed here so that the output is always the same.
const service = new StudyService({ storage: new MemoryStorage(), today: () => '2026-05-31' });
const learner = 'learner-7f3a';

console.log(`Recorded ${await service.recordAttempts(learner, quizAttempts)} attempts.`);
console.log(`Sent again: ${await service.recordAttempts(learner, quizAttempts)} new.\n`);

const { units, needsAttention } = await service.dashboard(learner);
console.table(units);

for (const unit of needsAttention) {
  console.log(`${unit.topic} (${unit.status}): ${unit.reasons.join(' ')}`);
}

const plan = await service.planRevision(
  learner,
  { course: 'GCSE Biology', date: '2026-06-19' },
  { weekly: { monday: 25, wednesday: 50, saturday: 50 } },
);
console.log('\nRevision plan');
for (const task of plan.tasks) {
  console.log(`${task.date}  ${task.minutes} min  ${task.activity.padEnd(9)} ${task.topic}`);
}
