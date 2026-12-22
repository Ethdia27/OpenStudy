import { OpenStudyApiError, OpenStudyClient } from '@openstudy/sdk';

const baseUrl = process.env['OPENSTUDY_URL'] ?? 'http://localhost:3000';
const apiKey = process.env['OPENSTUDY_API_KEY'];
if (!apiKey) {
  console.error('Set OPENSTUDY_API_KEY. See docs/api.md for how to run the API and get a key.');
  process.exit(1);
}

const client = new OpenStudyClient({ baseUrl, apiKey });

// Identify students by an opaque label. OpenStudy never needs a name or an email.
const student = await client.students.create({ label: 'example-learner' });
try {
  const imported = await client.assessments.import(student.id, {
    content: [
      'subject,topic,score,maximumScore,assessedAt,assessmentType',
      'Physics,Waves,18,40,2026-02-10,test',
      'Physics,Waves,19,40,2026-03-10,test',
      'Physics,Waves,17,40,2026-04-14,test',
      'Physics,Mechanics,34,40,2026-04-14,test',
    ].join('\n'),
  });
  console.log(`Imported ${imported.assessments.length} assessments.`);

  const weakTopics = await client.analytics.weakTopics(student.id, { asOf: '2026-05-01' });
  for (const topic of weakTopics) {
    console.log(`${topic.topic} (${topic.status}): ${topic.reasons.join(' ')}`);
  }

  // The same marks again are reported as a conflict, with a code to act on.
  await client.assessments.create({
    studentId: student.id,
    subject: 'Physics',
    topic: 'Mechanics',
    score: 34,
    maximumScore: 40,
    assessedAt: '2026-04-14',
    assessmentType: 'test',
  });
} catch (error) {
  if (!(error instanceof OpenStudyApiError)) throw error;
  console.log(`Refused as expected: ${error.code} (${error.status})`);
} finally {
  await client.students.delete(student.id);
  console.log('Deleted the example student and their records.');
}
