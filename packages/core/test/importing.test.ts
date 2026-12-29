import { describe, expect, it } from 'vitest';
import { ImportError, OpenStudy } from '@openstudy/core';

const create = () => new OpenStudy({ today: () => '2026-06-30' });

const CSV = `Subject,Topic,Score,Max Score,Date,Type
Chemistry,Energetics,18,25,2026-05-01,Past Paper
Chemistry,"Bonding, structure",absent,30,2026-05-08,quiz
`;

describe('CSV import', () => {
  it('previews without saving, then imports', async () => {
    const study = create();
    const preview = await study.previewImport(CSV);
    expect(preview).toMatchObject({
      format: 'csv',
      errors: [],
      summary: { new: 2, duplicates: 0, errors: 0 },
    });
    expect(preview.entries[0]).toMatchObject({
      rows: [2],
      assessment: { score: 18, maximumScore: 25, assessmentType: 'past_paper' },
    });
    expect(preview.entries[1]!.assessment).toMatchObject({
      score: null,
      topics: [{ topic: 'Bonding, structure', score: null, maximumScore: 30 }],
    });
    expect(await study.listAssessments()).toEqual([]);

    expect((await study.importAssessments(CSV)).imported).toHaveLength(2);
    expect(await study.importAssessments(CSV)).toMatchObject({
      imported: [],
      skippedDuplicates: 2,
    });
    expect(await study.listAssessments()).toHaveLength(2);
  });

  it.each([
    ['Points Earned', 'Points Possible', 'Test Date'],
    ['Marks_Obtained', 'Maximum Marks', 'Exam-Date'],
  ])('maps %s, %s and %s but ignores an ambiguous grade', async (score, maximum, date) => {
    const preview = await create().previewImport(
      `Subject,${score},${maximum},${date},Grade\nHistory,12,16,2026-05-01,B`,
    );
    expect(preview.errors).toEqual([]);
    expect(preview.ignoredColumns).toEqual(['Grade']);
    expect(preview.entries[0]!.assessment).toMatchObject({
      score: 12,
      maximumScore: 16,
      assessedAt: '2026-05-01',
    });
  });

  it('accepts essays', async () => {
    const { errors, entries } = await create().previewImport(
      'subject,topic,score,maximumScore,date,type\nHistory,Appeasement,12,16,2026-05-01,Essay',
    );
    expect(errors).toEqual([]);
    expect(entries[0]!.assessment.assessmentType).toBe('essay');
  });

  it('combines rows that share an id into one assessment', async () => {
    const study = create();
    await study.importAssessments(
      [
        'id,subject,topic,score,maximumScore,date',
        'mock-1,Maths,Algebra,30,40,2026-05-01',
        'mock-1,Maths,Geometry,20,60,2026-05-01',
      ].join('\n'),
    );
    const [assessment, ...others] = await study.listAssessments();
    expect(others).toEqual([]);
    expect(assessment).toMatchObject({ id: 'mock-1', score: 50, maximumScore: 100 });
    const subject = await study.getSubjectProgress({ subject: 'Maths' });
    expect(subject.assessmentCount).toBe(1);
    expect(subject.weightedPerformance).toBe(50);
  });

  it('uses overall columns when given, and does not invent a total from missing marks', async () => {
    const study = create();
    const header = 'id,subject,topic,score,max,overall score,overall max,date';
    const { imported } = await study.importAssessments(
      [
        header,
        'a,Maths,Algebra,30,40,70,120,2026-05-01',
        'a,Maths,Geometry,20,60,70,120,2026-05-01',
        'b,Maths,Algebra,10,40,,,2026-05-02',
        'b,Maths,Geometry,,60,,,2026-05-02',
      ].join('\n'),
    );
    expect(imported[0]).toMatchObject({ score: 70, maximumScore: 120 });
    expect(imported[1]).toMatchObject({ score: null, maximumScore: 100 });
  });

  it('reports every problem with its row and column', async () => {
    const preview = await create().previewImport(
      [
        'subject,topic,score,max,date,type,shoe size',
        'Maths,Algebra,12,10,2026-05-01,quiz,9',
        'Maths,Algebra,8/10,10,2026-05-02,quiz,9',
        'Maths,Algebra,8,10,03/04/2026,quiz,9',
        'Maths,Algebra,8,10,2026-02-30,quiz,9',
        'Maths,Algebra,8,,2026-05-03,pop quiz,9',
        ',Algebra,8,10,2026-05-03,quiz,9',
        'Maths,Algebra,8,10,2026-05-03,quiz,9,extra',
        'Maths,Algebra,8,10,2026-05-04,quiz,9',
      ].join('\n'),
    );
    expect(preview.errors.map(({ row, field }) => [row, field])).toEqual([
      [2, 'score'],
      [3, 'score'],
      [4, 'assessedAt'],
      [5, 'assessedAt'],
      [6, 'assessmentType'],
      [6, 'maximumScore'],
      [7, 'subject'],
      [8, null],
    ]);
    expect(preview.summary).toEqual({ new: 1, duplicates: 0, errors: 8 });
    expect(preview.ignoredColumns).toEqual(['shoe size']);
  });

  it('imports nothing if any row is invalid, unless told to skip', async () => {
    const study = create();
    const text = 'subject,score,max,date\nMaths,8,10,2026-05-01\nMaths,99,10,2026-05-02';
    await expect(study.importAssessments(text)).rejects.toThrow(ImportError);
    expect(await study.listAssessments()).toEqual([]);
    const result = await study.importAssessments(text, { skipInvalid: true });
    expect(result.imported).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
  });

  it('reads slash dates only when told their order', async () => {
    const text = 'subject,score,max,date\nMaths,8,10,3/4/2026';
    const dateIn = async (dateFormat: 'dmy' | 'mdy') =>
      (await create().previewImport(text, { dateFormat })).entries[0]!.assessment.assessedAt;
    expect(await dateIn('dmy')).toBe('2026-04-03');
    expect(await dateIn('mdy')).toBe('2026-03-04');
    expect((await create().previewImport(text)).errors[0]!.message).toContain('ambiguous');
  });

  it('finds duplicates within the file', async () => {
    const row = 'Maths,8,10,2026-05-01';
    const preview = await create().previewImport(`subject,score,max,date\n${row}\n${row}`);
    expect(preview.entries.map((entry) => entry.duplicateOf)).toEqual([null, 'file']);
  });

  it('handles byte order marks, CRLF, semicolons, blank lines and quoted line breaks', async () => {
    const text =
      '\uFEFFsubject;title;score;max;date\r\n\r\nMaths;"Paper ""1""\nCalculator";8;10;2026-05-01\r\nMaths;P2;9;10;2026-05-02';
    const preview = await create().previewImport(text);
    expect(preview.errors).toEqual([]);
    expect(preview.entries.map((entry) => [entry.rows, entry.assessment.title])).toEqual([
      [[3], 'Paper "1"\nCalculator'],
      [[5], 'P2'],
    ]);
  });

  it.each([
    ['', 'empty'],
    ['subject,score,max,date', 'no rows'],
    ['subject,date\nMaths,2026-01-01', 'missing: score, maximumScore'],
    ['subject,score,mark,max,date\nMaths,1,2,3,2026-01-01', 'More than one column'],
    ['subject,score,max,date\n"Maths,1,2,2026-01-01', 'never closed'],
    ['subject,score,max,date\n"Maths"s,1,2,2026-01-01', 'after a closing quotation'],
  ])('explains why %j cannot be read', async (text, message) => {
    await expect(create().previewImport(text)).rejects.toThrow(message);
  });

  it('requires rows of one assessment to agree', async () => {
    const preview = await create().previewImport(
      [
        'id,subject,topic,score,max,date',
        'x,Maths,Algebra,1,2,2026-01-01',
        'x,Physics,,1,2,2026-01-01',
      ].join('\n'),
    );
    expect(preview.errors.map((error) => error.field)).toEqual(['subject', 'topic']);
  });
});

describe('JSON import', () => {
  const list = [
    { subject: 'Maths', topic: 'Algebra', score: 8, maximumScore: 10, assessedAt: '2026-05-01' },
    { subject: 'Maths', score: 'eight', maximumScore: 10, assessedAt: '2026-05-01' },
  ];

  it('accepts a list or an object, and reports problems by position', async () => {
    for (const content of [list, { assessments: list }]) {
      const preview = await create().previewImport(JSON.stringify(content));
      expect(preview.format).toBe('json');
      expect(preview.summary).toEqual({ new: 1, duplicates: 0, errors: 1 });
      expect(preview.errors[0]).toMatchObject({ row: 2, field: 'score' });
    }
  });

  it('assigns records to the current student whatever the file says', async () => {
    const study = create().forStudent('me');
    const { imported } = await study.importAssessments(
      JSON.stringify([{ ...list[0], studentId: 'someone-else' }]),
    );
    expect(imported[0]!.studentId).toBe('me');
  });

  it('does not repeat file contents in errors', async () => {
    const error = await create()
      .previewImport('[{"subject": "Private detail" oops')
      .catch((caught: unknown) => caught as Error);
    expect((error as Error).message).toBe('The file is not valid JSON.');
  });

  it('rejects other shapes', async () => {
    await expect(create().previewImport('{"rows": []}')).rejects.toThrow('Expected a list');
  });
});

describe('export and re-import', () => {
  async function sample() {
    const study = create();
    await study.addAssessments([
      {
        id: 'mock',
        subject: 'Maths',
        title: '=HYPERLINK("http://example.com")',
        score: 55,
        maximumScore: 100,
        assessedAt: '2026-05-01',
        assessmentType: 'mock',
        difficulty: 4,
        weight: 2,
        topics: [
          { topic: 'Algebra', score: 30, maximumScore: 50, difficulty: 5 },
          { topic: "'Quoted', topic" },
          { topic: '-ve numbers' },
        ],
      },
      { id: 'plain', subject: 'Maths', score: null, maximumScore: 20, assessedAt: '2026-05-02' },
    ]);
    return study;
  }

  it('round-trips through JSON', async () => {
    const study = await sample();
    const copy = create();
    await copy.importAssessments(JSON.stringify(await study.exportData()));
    expect(await copy.listAssessments()).toEqual(await study.listAssessments());
  });

  it('round-trips through CSV without running as a spreadsheet formula', async () => {
    const study = await sample();
    const csv = await study.exportAssessmentsCsv();
    expect(csv).toContain(`"'=HYPERLINK`);
    expect(csv).toContain(`'-ve numbers`);
    const copy = create();
    await copy.importAssessments(csv);
    expect(await copy.listAssessments()).toEqual(await study.listAssessments());
  });
});
