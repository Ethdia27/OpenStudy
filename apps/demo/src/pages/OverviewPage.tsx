import { subjectColor } from '../colors.js';
import { ChangeBars, LineChart, Sparkline } from '../components/charts.js';
import {
  Card,
  ConfidenceLabel,
  Empty,
  PageHeader,
  StatusLabel,
  TrendLabel,
} from '../components/ui.js';
import { minutes, percent, plural, relativeDay, shortDate, typeName } from '../format.js';
import { href } from '../router.js';
import { useStudy } from '../study.js';

export function OverviewPage() {
  const { progress, report, upcoming, plan, today, change } = useStudy();
  const topics = progress.subjects.flatMap((subject) => subject.topics);
  const needAttention = report.areasRequiringAttention.filter(
    (item) => item.status === 'needs_attention',
  ).length;
  const nextAssessment = upcoming[0];
  const tasks = plan?.tasks.filter((task) => task.status === 'pending').slice(0, 5) ?? [];
  const changes = topics
    .flatMap((topic) => (topic.improvement ? [{ topic, change: topic.improvement.change }] : []))
    .sort((a, b) => b.change - a.change);

  if (progress.assessmentCount === 0) {
    return (
      <>
        <PageHeader title="Overview" />
        <Card>
          <Empty>
            There are no assessments yet. <a href={href('import')}>Import a file</a> or{' '}
            <a href={href('history')}>add one by hand</a>. The sample data can be restored in{' '}
            <a href={href('settings')}>Settings</a>.
          </Empty>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Overview">
        {plural(progress.assessmentCount, 'assessment')} in{' '}
        {plural(progress.subjects.length, 'subject')}
      </PageHeader>

      <div className="overview-top">
        <Card className="hero">
          <h2>Overall performance</h2>
          <div className="hero-value">{percent(progress.overallPerformance)}</div>
          <p className="muted">
            The average of all subjects. Recent results count for more than older ones.
          </p>
          <dl className="hero-stats">
            <div>
              <dt>Need attention</dt>
              <dd>{plural(needAttention, 'topic')}</dd>
            </div>
            <div>
              <dt>Next assessment</dt>
              <dd>
                {nextAssessment
                  ? `${nextAssessment.subject}, ${relativeDay(nextAssessment.date, today).toLowerCase()}`
                  : 'None recorded'}
              </dd>
            </div>
          </dl>
        </Card>
        <Card>
          <LineChart
            title="Performance over time"
            description="Weighted performance after each assessment"
            series={report.charts.subjectPerformance.map((series) => ({
              name: series.name,
              color: subjectColor(progress, series.name),
              points: series.points.map((point) => ({
                date: point.date,
                value: point.weightedPerformance,
              })),
            }))}
          />
        </Card>
      </div>

      <div className="grid three">
        {progress.subjects.map((subject) => (
          <a
            key={subject.subject}
            className="card subject-card"
            href={href('subjects', subject.subject)}
          >
            <h2>{subject.subject}</h2>
            <div className="subject-figure">
              <span className="big">{percent(subject.weightedPerformance)}</span>
              <Sparkline
                values={subject.history.map((point) => point.weightedPerformance)}
                color={subjectColor(progress, subject.subject)}
              />
            </div>
            <div className="label-row">
              <TrendLabel trend={subject.trend} />
              <ConfidenceLabel confidence={subject.confidence} />
              <span className="muted">confidence</span>
            </div>
          </a>
        ))}
      </div>

      <div className="grid two">
        <Card
          title="Areas requiring attention"
          link={{ href: href('topics'), label: 'All topics' }}
        >
          {report.areasRequiringAttention.length === 0 ? (
            <Empty>No topic stands out at the moment.</Empty>
          ) : (
            <ul className="rows">
              {report.areasRequiringAttention.slice(0, 5).map((item) => (
                <li key={`${item.subject}/${item.topic}`}>
                  <div>
                    <a href={href('topics', item.subject, item.topic)}>{item.topic}</a>
                    <p className="muted">{item.reasons[0]}</p>
                  </div>
                  <StatusLabel status={item.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Change over the last 90 days">
          {changes.length === 0 ? (
            <Empty>This needs results both before and during the last 90 days.</Empty>
          ) : (
            <ChangeBars
              rows={changes
                .slice(0, 4)
                .concat(changes.slice(4).slice(-4))
                .map((item) => ({
                  key: `${item.topic.subject}/${item.topic.topic}`,
                  label: item.topic.topic,
                  detail: item.topic.subject,
                  link: href('topics', item.topic.subject, item.topic.topic),
                  change: item.change,
                }))}
            />
          )}
        </Card>
        <Card title="Recent assessments" link={{ href: href('history'), label: 'Full history' }}>
          <ul className="rows">
            {report.assessmentHistory.slice(0, 5).map((item) => (
              <li key={item.assessmentId}>
                <div>
                  <strong>{item.title ?? typeName(item.assessmentType)}</strong>
                  <p className="muted">
                    {item.subject}, {shortDate(item.assessedAt)}
                  </p>
                </div>
                <span className="number">
                  {item.percentage === null ? (
                    <span className="muted">No result</span>
                  ) : (
                    percent(item.percentage)
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Upcoming revision" link={{ href: href('planner'), label: 'Open planner' }}>
          {tasks.length === 0 ? (
            <Empty>
              Nothing is planned. <a href={href('planner')}>Create a revision plan</a>.
            </Empty>
          ) : (
            <ul className="rows">
              {tasks.map((task) => (
                <li key={task.id}>
                  <label className="task-check">
                    <input
                      type="checkbox"
                      checked={false}
                      onChange={() =>
                        void change(
                          (study) =>
                            study.updateRevisionTask(plan!.id, task.id, { status: 'completed' }),
                          `${task.topic} marked as done.`,
                        )
                      }
                    />
                    <span>
                      <strong>{task.topic}</strong>
                      <span className="muted">
                        {typeName(task.activity)} for {minutes(task.minutes)}
                      </span>
                    </span>
                  </label>
                  <span className={task.date < today ? 'overdue' : 'muted'}>
                    {relativeDay(task.date, today)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
