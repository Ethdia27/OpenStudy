import { describe, expect, it } from 'vitest';
import { calculateStudentProgress, resolveAnalyticsConfig } from '@openstudy/analytics';
import {
  RevisionPlanError,
  availableMinutes,
  createRevisionPlan,
  prioritiseRevision,
  reschedulePlan,
  resolveRevisionConfig,
  summarisePlan,
  updateTask,
  type CreatePlanOptions,
  type PriorityOptions,
} from '@openstudy/revision';
import {
  normaliseAssessment,
  revisionPlanSchema,
  type Availability,
  type RevisionSettings,
  type UpcomingAssessment,
} from '@openstudy/schemas';

const ASOF = '2026-06-01'; // a Monday
const analyticsConfig = resolveAnalyticsConfig();
const config = resolveRevisionConfig();

type Results = Record<string, [date: string, score: number][]>;

function progressFor(topics: Results, declared: string[] = []) {
  const assessments = Object.entries(topics).flatMap(([topic, results]) =>
    results.map(([assessedAt, score], index) =>
      normaliseAssessment(
        { subject: 'Biology', topic, score, maximumScore: 100, assessedAt },
        { id: `${topic}-${index}`, studentId: 's' },
      ),
    ),
  );
  return calculateStudentProgress('s', assessments, {
    asOf: ASOF,
    config: analyticsConfig,
    declaredTopics: declared.map((topic) => ({ subject: 'Biology', topic })),
  });
}

function priorities(
  topics: Results,
  options: Partial<PriorityOptions> & { declared?: string[] } = {},
) {
  const { declared, ...rest } = options;
  return prioritiseRevision(progressFor(topics, declared), { config, analyticsConfig, ...rest });
}

const upcoming = (date: string, topics: string[] = []): UpcomingAssessment => ({
  id: date,
  subject: 'Biology',
  title: null,
  date,
  topics,
});

const SAMPLE: Results = {
  Cells: [
    ['2026-03-01', 35],
    ['2026-04-01', 40],
    ['2026-05-20', 38],
  ],
  Genetics: [
    ['2026-03-01', 60],
    ['2026-04-01', 62],
    ['2026-05-20', 65],
  ],
  Ecology: [
    ['2026-03-01', 92],
    ['2026-04-01', 95],
    ['2026-05-20', 94],
  ],
};

describe('prioritiseRevision', () => {
  it('ranks weaker topics first and picks a suitable activity', () => {
    const ranked = priorities(SAMPLE);
    expect(ranked.map((item) => [item.rank, item.topic, item.activity])).toEqual([
      [1, 'Cells', 'relearn'],
      [2, 'Genetics', 'practise'],
      [3, 'Ecology', 'maintain'],
    ]);
  });

  it('has a score equal to the sum of its explained factors', () => {
    for (const item of priorities(SAMPLE, { upcomingAssessments: [upcoming('2026-06-20')] })) {
      const factors = Object.values(item.factors);
      const total = factors.reduce((sum, factor) => sum + factor.points, 0);
      expect(Math.abs(total - item.score)).toBeLessThanOrEqual(0.3); // rounding only
      expect(factors.every((factor) => factor.explanation.length > 0)).toBe(true);
      expect(factors.reduce((sum, factor) => sum + factor.weight, 0)).toBeCloseTo(1, 3);
    }
  });

  it('does not treat one poor result like a proven weakness', () => {
    const [proven, single] = priorities({
      Proven: [
        ['2026-05-01', 20],
        ['2026-05-10', 20],
        ['2026-05-28', 20],
      ],
      Single: [['2026-05-28', 20]],
    });
    expect(proven!.topic).toBe('Proven');
    expect(proven!.level).toBe('high');
    expect(single!.level).not.toBe('high');
    expect(single!.activity).toBe('diagnose');
    expect(single!.factors.performance.explanation).toContain('few results');
  });

  it('writes a single day as "1 day"', () => {
    const [item] = priorities(
      { Cells: [['2026-05-31', 40]] },
      { upcomingAssessments: [upcoming('2026-06-02')] },
    );
    expect(item!.factors.staleness.explanation).toBe('Last assessed 1 day ago.');
    expect(item!.factors.upcomingAssessment.explanation).toBe(
      'Next assessed in 1 day, on 2026-06-02.',
    );
  });

  it('suggests a diagnosis for topics that have never been assessed', () => {
    const [item] = priorities({}, { declared: ['Enzymes'] });
    expect(item).toMatchObject({ activity: 'diagnose', status: 'not_enough_evidence' });
    expect(item!.factors.staleness.value).toBe(1);
  });

  it('raises topics that are declining or going stale', () => {
    const [falling] = priorities({
      Steady: [
        ['2026-03-01', 70],
        ['2026-04-01', 70],
        ['2026-05-20', 70],
      ],
      Falling: [
        ['2026-03-01', 85],
        ['2026-04-01', 75],
        ['2026-05-20', 65],
      ],
    });
    expect(falling!.topic).toBe('Falling');

    const [stale] = priorities({
      Fresh: [
        ['2026-05-19', 70],
        ['2026-05-20', 70],
      ],
      Stale: [
        ['2026-01-19', 70],
        ['2026-01-20', 70],
      ],
    });
    expect(stale!.topic).toBe('Stale');
  });

  it('responds to upcoming assessments, but only for the topics they cover', () => {
    const near = priorities(SAMPLE, {
      upcomingAssessments: [upcoming('2026-06-11', ['genetics'])],
    });
    const genetics = near.find((item) => item.topic === 'Genetics')!;
    expect(genetics.nextAssessmentDate).toBe('2026-06-11');
    expect(genetics.factors.upcomingAssessment.value).toBeCloseTo(1 - 10 / 60, 3);
    expect(near.find((item) => item.topic === 'Cells')!.nextAssessmentDate).toBeNull();

    const past = priorities(SAMPLE, { upcomingAssessments: [upcoming('2026-05-31')] });
    expect(past.every((item) => item.nextAssessmentDate === null)).toBe(true);
  });

  it('respects priorities set by the user', () => {
    const base = priorities(SAMPLE).find((item) => item.topic === 'Ecology')!;
    const raised = priorities(SAMPLE, {
      userPriorities: [{ subject: 'biology', topic: 'ecology', priority: 'high' }],
    }).find((item) => item.topic === 'Ecology')!;
    expect(raised.score).toBeCloseTo(base.score + 5, 1);
  });

  it('can be reweighted, and rejects weights that are all zero', () => {
    const settings: RevisionSettings = {
      factorWeights: {
        performance: 1,
        trend: 0,
        staleness: 0,
        upcomingAssessment: 0,
        userPriority: 0,
      },
    };
    const ecology = priorities(SAMPLE, { config: resolveRevisionConfig(settings) }).at(-1)!;
    expect(ecology.score).toBe(ecology.factors.performance.points);
    settings.factorWeights!.performance = 0;
    expect(() => resolveRevisionConfig(settings)).toThrow('above zero');
  });
});

const WEEKDAYS: Availability = {
  weekly: { monday: 60, tuesday: 60, wednesday: 60, thursday: 60, friday: 60 },
};

function plan(overrides: Partial<CreatePlanOptions> = {}) {
  let id = 0;
  return createRevisionPlan({
    planId: 'plan',
    studentId: 's',
    priorities: priorities(SAMPLE),
    availability: WEEKDAYS,
    startDate: ASOF,
    endDate: '2026-06-14',
    config,
    createTaskId: () => `t${++id}`,
    ...overrides,
  });
}

describe('createRevisionPlan', () => {
  it('is reproducible and matches the published schema', () => {
    expect(plan()).toEqual(plan());
    expect(revisionPlanSchema.parse(plan())).toEqual(plan());
  });

  it('never exceeds the time available or schedules days off', () => {
    const { tasks, unusedMinutes } = plan({
      availability: { ...WEEKDAYS, overrides: { '2026-06-03': 0, '2026-06-06': 120 } },
    });
    const byDate = Map.groupBy(tasks, (task) => task.date);
    for (const [date, items] of byDate) {
      const total = items.reduce((sum, task) => sum + task.minutes, 0);
      expect(total).toBeLessThanOrEqual(date === '2026-06-06' ? 120 : 60);
    }
    expect(byDate.has('2026-06-03')).toBe(false);
    expect(byDate.has('2026-06-07')).toBe(false);
    expect(byDate.get('2026-06-06')).toHaveLength(2);
    const planned = tasks.reduce((sum, task) => sum + task.minutes, 0);
    expect(planned + unusedMinutes).toBe(9 * 60 + 120);
  });

  it('spaces out sessions on the same topic', () => {
    const dates = plan({ config: resolveRevisionConfig({ minimumGapDays: 4 }) })
      .tasks.filter((task) => task.topic === 'Cells')
      .map((task) => Number(task.date.slice(-2)));
    expect(dates.length).toBeGreaterThan(1);
    dates.slice(1).forEach((day, index) => expect(day - dates[index]!).toBeGreaterThanOrEqual(4));
  });

  it('gives higher priorities more time without starving the rest', () => {
    const long = plan({ endDate: '2026-07-31' });
    expect(long.allocation.map((item) => item.topic)).toEqual(['Cells', 'Genetics', 'Ecology']);
    const minutes = long.allocation.map((item) => item.minutes);
    expect(minutes[0]).toBeGreaterThan(minutes[2]!);
    expect(minutes[2]).toBeGreaterThan(0);
  });

  it('stops revising a topic once its last assessment has arrived', () => {
    const { tasks } = plan({ upcomingAssessments: [upcoming('2026-06-05', ['Cells'])] });
    const cells = tasks.filter((task) => task.topic === 'Cells');
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((task) => task.date < '2026-06-05')).toBe(true);
    expect(tasks.some((task) => task.date >= '2026-06-05')).toBe(true);
  });

  it('respects session length, topic limits and custom rules', () => {
    const short = plan({
      config: resolveRevisionConfig({
        sessionMinutes: 25,
        minimumSessionMinutes: 10,
        maximumTopics: 2,
      }),
    });
    expect(short.tasks[0]!.minutes).toBe(25);
    expect(new Set(short.tasks.map((task) => task.topic))).toEqual(new Set(['Cells', 'Genetics']));

    const custom = plan({
      canSchedule: ({ topic, date }) => !(topic === 'Cells' && date < '2026-06-08'),
    });
    expect(custom.tasks.find((task) => task.topic === 'Cells')!.date >= '2026-06-08').toBe(true);
  });

  it('copes with nothing to plan', () => {
    expect(plan({ priorities: [] })).toMatchObject({ tasks: [], unusedMinutes: 600 });
    expect(plan({ availability: { weekly: {} } })).toMatchObject({ tasks: [], unusedMinutes: 0 });
  });

  it('rejects impossible or excessive ranges', () => {
    expect(() => plan({ endDate: '2026-05-31' })).toThrow(RevisionPlanError);
    expect(() => plan({ endDate: '2030-01-01' })).toThrow('at most 366 days');
  });

  it('reads availability by weekday and date', () => {
    const availability = { weekly: { sunday: 30 }, overrides: { '2026-06-14': 90 } };
    expect(availableMinutes(availability, '2026-06-07')).toBe(30);
    expect(availableMinutes(availability, '2026-06-14')).toBe(90);
    expect(availableMinutes(availability, '2026-06-08')).toBe(0);
  });
});

describe('completing and rescheduling', () => {
  it('records completion without changing the original plan', () => {
    const original = plan();
    const updated = updateTask(original, 't1', {
      status: 'completed',
      actualMinutes: 50,
      on: '2026-06-01T18:00:00Z',
    });
    expect(updated.tasks[0]).toMatchObject({
      status: 'completed',
      completedOn: '2026-06-01',
      actualMinutes: 50,
    });
    expect(original.tasks[0]!.status).toBe('pending');
    expect(updateTask(updated, 't1', { status: 'pending', on: ASOF })).toEqual(original);
    expect(() => updateTask(original, 'nope', { status: 'skipped', on: ASOF })).toThrow('no task');
  });

  it('moves only overdue tasks, keeps the rest, and stays within the time available', () => {
    const original = updateTask(plan(), 't1', { status: 'completed', on: ASOF });
    const availability = { weekly: { ...WEEKDAYS.weekly, saturday: 180, sunday: 180 } };
    const moved = reschedulePlan(original, { asOf: '2026-06-04', availability, config });

    expect(moved.tasks).toHaveLength(original.tasks.length);
    expect(moved.tasks.find((task) => task.id === 't1')!.date).toBe('2026-06-01');
    for (const task of original.tasks.filter((item) => item.date >= '2026-06-04')) {
      expect(moved.tasks.find((item) => item.id === task.id)).toEqual(task);
    }
    const relocated = moved.tasks.filter((task) => task.originalDate !== null);
    expect(relocated.map((task) => task.id).sort()).toEqual(['t2', 't3']);
    expect(relocated.every((task) => task.date >= '2026-06-04')).toBe(true);
    for (const [date, tasks] of Map.groupBy(moved.tasks, (task) => task.date)) {
      const total = tasks.reduce((sum, task) => sum + task.minutes, 0);
      expect(total).toBeLessThanOrEqual(availableMinutes(availability, date));
    }
  });

  it('marks tasks that no longer fit as missed', () => {
    const moved = reschedulePlan(plan(), { asOf: '2026-06-15', config });
    expect(moved.tasks.every((task) => task.status === 'missed')).toBe(true);
    expect(moved.allocation).toEqual([]);
  });

  it('does not move a task past the assessment it prepares for', () => {
    const upcomingAssessments = [upcoming('2026-06-03', ['Cells'])];
    const original = plan({ upcomingAssessments });
    const moved = reschedulePlan(original, { asOf: '2026-06-04', upcomingAssessments, config });
    const cells = moved.tasks.filter((task) => task.topic === 'Cells');
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((task) => task.status === 'missed')).toBe(true);
  });

  it('summarises progress', () => {
    const updated = updateTask(plan(), 't1', { status: 'completed', actualMinutes: 30, on: ASOF });
    const summary = summarisePlan(updated, '2026-06-03');
    expect(summary).toMatchObject({ total: 10, completed: 1, pending: 9, overdue: 1 });
    expect(summary.completedMinutes).toBe(30);
    expect(summary.completionRate).toBeCloseTo(0.1);
  });
});
