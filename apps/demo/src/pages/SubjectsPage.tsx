import type { SubjectProgress } from '@openstudy/core';
import { subjectColor } from '../colors.js';
import { LineChart, Sparkline } from '../components/charts.js';
import { Card, ConfidenceLabel, Empty, PageHeader, TrendLabel } from '../components/ui.js';
import { longDate, percent, plural, signed, typeName } from '../format.js';
import { href } from '../router.js';
import { useStudy } from '../study.js';
import { TopicTable } from './TopicsPage.js';

export function SubjectsPage() {
  const { progress } = useStudy();
  return (
    <>
      <PageHeader title="Subjects">
        Overall results in each subject, counted once per assessment
      </PageHeader>
      {progress.subjects.length === 0 && (
        <Card>
          <Empty>There are no subjects yet.</Empty>
        </Card>
      )}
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
            <dl className="facts">
              <div>
                <dt>Trend</dt>
                <dd>
                  <TrendLabel trend={subject.trend} />
                </dd>
              </div>
              <div>
                <dt>Confidence</dt>
                <dd>
                  <ConfidenceLabel confidence={subject.confidence} />
                </dd>
              </div>
              <div>
                <dt>Recorded</dt>
                <dd>
                  {plural(subject.assessmentCount, 'result')},{' '}
                  {plural(subject.topics.length, 'topic')}
                </dd>
              </div>
            </dl>
          </a>
        ))}
      </div>
    </>
  );
}

function Improvement({ progress }: { progress: SubjectProgress }) {
  const { improvement } = progress;
  if (!improvement) return <>No earlier results to compare with</>;
  return (
    <>
      {signed(improvement.change)} points in {improvement.periodDays} days
    </>
  );
}

export function SubjectPage({ name }: { name: string }) {
  const { progress, report } = useStudy();
  const subject = progress.subjects.find((item) => item.subject === name);
  if (!subject) {
    return (
      <>
        <PageHeader title="Subject not found" />
        <Card>
          <Empty>
            It may have been deleted. <a href={href('subjects')}>See all subjects</a>.
          </Empty>
        </Card>
      </>
    );
  }
  const recommendations = report.revisionPriorities
    .filter((item) => item.subject === name && item.level !== 'low')
    .slice(0, 4);
  const history = report.assessmentHistory.filter((item) => item.subject === name);

  return (
    <>
      <a className="back" href={href('subjects')}>
        Subjects
      </a>
      <PageHeader title={subject.subject}>{subject.explanation.summary}</PageHeader>

      <dl className="card stat-row">
        <div>
          <dt>Weighted performance</dt>
          <dd className="big">{percent(subject.weightedPerformance)}</dd>
        </div>
        <div>
          <dt>Trend</dt>
          <dd>
            <TrendLabel trend={subject.trend} />
          </dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd>
            <ConfidenceLabel confidence={subject.confidence} />
          </dd>
        </div>
        <div>
          <dt>Recent change</dt>
          <dd>
            <Improvement progress={subject} />
          </dd>
        </div>
      </dl>

      <Card>
        <PerformanceChart progress={subject} color={subjectColor(progress, name)} />
      </Card>

      <Card title="Topics">
        {subject.topics.length === 0 ? (
          <Empty>No topics are recorded for this subject.</Empty>
        ) : (
          <TopicTable topics={subject.topics} showSubject={false} />
        )}
      </Card>

      <div className="grid two">
        <Card
          title="Revision recommendations"
          link={{ href: href('priorities'), label: 'All priorities' }}
        >
          {recommendations.length === 0 ? (
            <Empty>Nothing in this subject is pressing.</Empty>
          ) : (
            <ul className="rows">
              {recommendations.map((item) => (
                <li key={item.topic}>
                  <div>
                    <a href={href('topics', name, item.topic)}>{item.topic}</a>
                    <p className="muted">{item.explanation}</p>
                  </div>
                  <span>{typeName(item.activity)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Results">
          {/* Focusable, so that it can be scrolled with the keyboard. */}
          <ul className="rows scroll-rows" tabIndex={0} aria-label="Results">
            {history.map((item) => (
              <li key={item.assessmentId}>
                <div>
                  <strong>{item.title ?? typeName(item.assessmentType)}</strong>
                  <p className="muted">{longDate(item.assessedAt)}</p>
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
      </div>
    </>
  );
}

/** Individual results behind the weighted figure they add up to. */
export function PerformanceChart({
  progress,
  color,
}: {
  progress: Pick<SubjectProgress, 'history'>;
  color: string;
}) {
  return (
    <LineChart
      title="Results and weighted performance"
      series={[
        {
          name: 'Individual results',
          color: 'var(--muted-mark)',
          dotsOnly: true,
          points: progress.history.map((point) => ({
            date: point.assessedAt,
            value: point.percentage,
          })),
        },
        {
          name: 'Weighted performance',
          color,
          points: progress.history.map((point) => ({
            date: point.assessedAt,
            value: point.weightedPerformance,
          })),
        },
      ]}
    />
  );
}
