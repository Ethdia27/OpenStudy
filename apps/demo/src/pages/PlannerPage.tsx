import {
  addDays,
  summarisePlan,
  type Availability,
  type DayOfWeek,
  type RevisionTask,
} from '@openstudy/core';
import { useState, type FormEvent } from 'react';
import { Card, Empty, Field, Icon, PageHeader } from '../components/ui.js';
import { dayHeading, longDate, minutes, plural, relativeDay, typeName } from '../format.js';
import { href } from '../router.js';
import { useStudy } from '../study.js';

const DAYS: DayOfWeek[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export function PlannerPage() {
  const { plan, today, change } = useStudy();
  const progress = plan && summarisePlan(plan, today);
  const tasksByDate = new Map<string, RevisionTask[]>();
  for (const task of plan?.tasks ?? []) {
    tasksByDate.set(task.date, [...(tasksByDate.get(task.date) ?? []), task]);
  }

  return (
    <>
      <PageHeader title="Revision planner">
        Time is shared between topics in proportion to their priority
      </PageHeader>

      <div className="planner">
        <div>
          {plan && progress && (
            <>
              <Card
                title={`${longDate(plan.startDate)} to ${longDate(plan.endDate)}`}
                className="plan-summary"
              >
                <div className="bar-cell">
                  <span
                    className="bar-track"
                    role="img"
                    aria-label={`${progress.completed} of ${progress.total} tasks done`}
                  >
                    <i style={{ width: `${progress.completionRate * 100}%` }} />
                  </span>
                  <span>
                    {progress.completed} of {plural(progress.total, 'task')} done
                  </span>
                </div>
                <p className="muted">
                  {minutes(progress.completedMinutes)} of {minutes(progress.plannedMinutes)}{' '}
                  completed
                  {plan.unusedMinutes > 0 && `, ${minutes(plan.unusedMinutes)} left free`}
                </p>
                {progress.overdue > 0 && (
                  <div className="notice">
                    <span>{plural(progress.overdue, 'task is', 'tasks are')} overdue.</span>
                    <button
                      className="button"
                      onClick={() =>
                        void change(async (study) => {
                          const updated = await study.rescheduleRevisionPlan(plan.id);
                          const missed = summarisePlan(updated, today).missed - progress.missed;
                          return describeReschedule(progress.overdue - missed, missed);
                        })
                      }
                    >
                      Reschedule
                    </button>
                  </div>
                )}
              </Card>
              {[...tasksByDate].map(([date, tasks]) => (
                <section key={date} className="day">
                  <h2>
                    {dayHeading(date)} <span className="muted">{relativeDay(date, today)}</span>
                  </h2>
                  {tasks.map((task) => (
                    <Task key={task.id} task={task} planId={plan.id} />
                  ))}
                </section>
              ))}
            </>
          )}
          {!plan && (
            <Card>
              <Empty>There is no plan yet. Enter the time available and create one.</Empty>
            </Card>
          )}
        </div>
        <div>
          <PlanForm />
          <UpcomingAssessments />
        </div>
      </div>
    </>
  );
}

function describeReschedule(moved: number, missed: number): string {
  const parts = [];
  if (moved > 0) parts.push(`${plural(moved, 'task')} moved into free time.`);
  if (missed > 0) {
    parts.push(
      `${plural(missed, 'task')} did not fit and ${missed === 1 ? 'is' : 'are'} marked as missed. Create a new plan to fit everything in again.`,
    );
  }
  return parts.join(' ');
}

function Task({ task, planId }: { task: RevisionTask; planId: string }) {
  const { change } = useStudy();
  const done = task.status === 'completed';
  const closed = task.status === 'skipped' || task.status === 'missed';
  const update = (status: 'pending' | 'completed' | 'skipped') =>
    void change((study) => study.updateRevisionTask(planId, task.id, { status }));

  return (
    <div className={`card task ${done || closed ? 'closed' : ''}`}>
      <label className="task-check">
        <input
          type="checkbox"
          checked={done}
          onChange={() => update(done ? 'pending' : 'completed')}
          aria-label={`${task.topic} done`}
        />
        <span>
          <strong>{task.topic}</strong>
          <span className="muted">
            {task.subject}. {typeName(task.activity)} for {minutes(task.minutes)}.
            {task.originalDate && ` Moved from ${longDate(task.originalDate)}.`}
          </span>
          <span className="muted">{task.reason}</span>
        </span>
      </label>
      {closed ? (
        <button className="button quiet" onClick={() => update('pending')}>
          {typeName(task.status)}, reopen
        </button>
      ) : (
        !done && (
          <button className="button quiet" onClick={() => update('skipped')}>
            Skip
          </button>
        )
      )}
    </div>
  );
}

function PlanForm() {
  const { plan, today, change } = useStudy();
  const [weekly, setWeekly] = useState<Availability['weekly']>(
    plan?.availability.weekly ?? { monday: 60, wednesday: 60, saturday: 90 },
  );
  const [weeks, setWeeks] = useState(2);
  const total = Object.values(weekly).reduce((sum, value) => sum + value, 0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (plan && !confirm('Replace the current plan? Completed tasks in it will be removed.'))
      return;
    void change(async (study) => {
      const created = await study.createRevisionPlan({
        availability: { weekly },
        endDate: addDays(today, weeks * 7 - 1),
      });
      if (plan) await study.deleteRevisionPlan(plan.id);
      return created;
    }, 'Revision plan created.');
  };

  return (
    <Card title="Time available">
      <form onSubmit={submit}>
        <div className="availability">
          {DAYS.map((day) => (
            <label key={day}>
              {typeName(day)}
              <span>
                <input
                  type="number"
                  min={0}
                  max={600}
                  step={5}
                  value={weekly[day] ?? 0}
                  onChange={(event) =>
                    setWeekly({
                      ...weekly,
                      [day]: Math.max(0, Math.round(event.target.valueAsNumber || 0)),
                    })
                  }
                />{' '}
                min
              </span>
            </label>
          ))}
        </div>
        <p className="muted">{minutes(total)} a week</p>
        <Field label="Length of plan">
          <select value={weeks} onChange={(event) => setWeeks(Number(event.target.value))}>
            {[1, 2, 4, 8].map((value) => (
              <option key={value} value={value}>
                {plural(value, 'week')}
              </option>
            ))}
          </select>
        </Field>
        <button className="button primary" disabled={total === 0}>
          {plan ? 'Create new plan' : 'Create plan'}
        </button>
      </form>
    </Card>
  );
}

function UpcomingAssessments() {
  const { upcoming, progress, today, change } = useStudy();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const added = await change(
      (study) =>
        study.addUpcomingAssessment({
          subject: data.get('subject') as string,
          title: (data.get('title') as string).trim() || null,
          date: data.get('date') as string,
        }),
      'Assessment added. Create a new plan to take it into account.',
    );
    if (added) form.reset();
  };

  return (
    <Card title="Upcoming assessments">
      {upcoming.length === 0 ? (
        <Empty>None recorded.</Empty>
      ) : (
        <ul className="rows">
          {upcoming.map((item) => (
            <li key={item.id}>
              <div>
                <strong>
                  {item.subject}
                  {item.title && `, ${item.title}`}
                </strong>
                <p className="muted">
                  {longDate(item.date)}. {relativeDay(item.date, today)}.
                  {item.topics.length > 0 && ` Covers ${item.topics.join(', ')}.`}
                </p>
              </div>
              <button
                className="button quiet"
                aria-label={`Delete ${item.subject} on ${longDate(item.date)}`}
                onClick={() =>
                  void change(
                    (study) => study.deleteUpcomingAssessment(item.id),
                    'Assessment removed.',
                  )
                }
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {progress.subjects.length === 0 ? (
        <p className="muted">
          <a href={href('import')}>Import results</a> before adding an assessment.
        </p>
      ) : (
        <form className="stack" onSubmit={(event) => void submit(event)}>
          <Field label="Subject">
            <select name="subject">
              {progress.subjects.map((item) => (
                <option key={item.subject}>{item.subject}</option>
              ))}
            </select>
          </Field>
          <Field label="Title">
            <input name="title" placeholder="Optional" />
          </Field>
          <Field label="Date">
            <input name="date" type="date" min={today} required />
          </Field>
          <button className="button">Add assessment</button>
        </form>
      )}
    </Card>
  );
}
