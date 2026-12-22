import type { Mastery, TopicProgress } from '@openstudy/core';
import { useState } from 'react';
import { subjectColor } from '../colors.js';
import {
  Card,
  ConfidenceLabel,
  Empty,
  PageHeader,
  StatusLabel,
  TrendLabel,
} from '../components/ui.js';
import { longDate, percent, plural, typeName } from '../format.js';
import { href } from '../router.js';
import { useStudy } from '../study.js';
import { PerformanceChart } from './SubjectsPage.js';

const MASTERY: Record<Mastery['level'], string> = {
  not_assessed: 'Not assessed',
  emerging: 'Emerging',
  developing: 'Developing',
  secure: 'Secure',
  strong: 'Strong',
};

export function TopicTable({
  topics,
  showSubject,
}: {
  topics: TopicProgress[];
  showSubject: boolean;
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Topic</th>
            {showSubject && <th>Subject</th>}
            <th className="bar-column">Weighted performance</th>
            <th>Mastery estimate</th>
            <th>Trend</th>
            <th>Confidence</th>
            <th className="number">Results</th>
          </tr>
        </thead>
        <tbody>
          {topics.map((topic) => (
            <tr key={`${topic.subject}/${topic.topic}`}>
              <td>
                <a href={href('topics', topic.subject, topic.topic)}>{topic.topic}</a>
              </td>
              {showSubject && <td>{topic.subject}</td>}
              <td className="bar-column">
                <span className="bar-cell">
                  <span className="bar-track" aria-hidden="true">
                    <i style={{ width: `${topic.weightedPerformance ?? 0}%` }} />
                  </span>
                  <span className="number">{percent(topic.weightedPerformance)}</span>
                </span>
              </td>
              <td>{MASTERY[topic.mastery.level]}</td>
              <td>
                <TrendLabel trend={topic.trend} />
              </td>
              <td>
                <ConfidenceLabel confidence={topic.confidence} />
              </td>
              <td className="number">{topic.assessmentCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ORDERS = {
  lowest: 'Lowest performance first',
  highest: 'Highest performance first',
  name: 'Name',
};

export function TopicsPage() {
  const { progress } = useStudy();
  const [subject, setSubject] = useState('');
  const [order, setOrder] = useState<keyof typeof ORDERS>('lowest');

  const topics = progress.subjects
    .filter((item) => subject === '' || item.subject === subject)
    .flatMap((item) => item.topics)
    .sort((a, b) => {
      if (order === 'name') return a.topic < b.topic ? -1 : 1;
      // Topics without results go last either way.
      if (a.weightedPerformance === null || b.weightedPerformance === null) {
        return Number(a.weightedPerformance === null) - Number(b.weightedPerformance === null);
      }
      const difference = a.weightedPerformance - b.weightedPerformance;
      return order === 'lowest' ? difference : -difference;
    });

  return (
    <>
      <PageHeader title="Topic performance">
        Select a topic to see how its figures were calculated
      </PageHeader>
      <div className="filters">
        <select
          aria-label="Subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        >
          <option value="">All subjects</option>
          {progress.subjects.map((item) => (
            <option key={item.subject}>{item.subject}</option>
          ))}
        </select>
        <select
          aria-label="Order"
          value={order}
          onChange={(event) => setOrder(event.target.value as keyof typeof ORDERS)}
        >
          {Object.entries(ORDERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <Card>
        {topics.length === 0 ? (
          <Empty>There are no topics yet.</Empty>
        ) : (
          <TopicTable topics={topics} showSubject={subject === ''} />
        )}
      </Card>
    </>
  );
}

const FACTORS = {
  quantity: 'Number of results',
  recency: 'How recent they are',
  consistency: 'How consistent they are',
  completeness: 'How well they are described',
};

export function TopicPage({ subject, topic: name }: { subject: string; topic: string }) {
  const { progress, report } = useStudy();
  const topic = progress.subjects
    .find((item) => item.subject === subject)
    ?.topics.find((item) => item.topic === name);
  if (!topic) {
    return (
      <>
        <PageHeader title="Topic not found" />
        <Card>
          <Empty>
            It may have been deleted. <a href={href('topics')}>See all topics</a>.
          </Empty>
        </Card>
      </>
    );
  }
  const priority = report.revisionPriorities.find(
    (item) => item.subject === subject && item.topic === name,
  );
  const { explanation, mastery, confidence } = topic;

  return (
    <>
      <a className="back" href={href('subjects', subject)}>
        {subject}
      </a>
      <PageHeader title={topic.topic}>{explanation.summary}</PageHeader>

      <dl className="card stat-row">
        <div>
          <dt>Weighted performance</dt>
          <dd className="big">{percent(topic.weightedPerformance)}</dd>
        </div>
        <div>
          <dt>Mastery estimate</dt>
          <dd>
            {MASTERY[mastery.level]}
            {mastery.estimate !== null && ` (${mastery.estimate})`}
          </dd>
        </div>
        <div>
          <dt>Trend</dt>
          <dd>
            <TrendLabel trend={topic.trend} />
          </dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd>
            <ConfidenceLabel confidence={confidence} />
          </dd>
        </div>
        {priority && (
          <div>
            <dt>Status</dt>
            <dd>
              <StatusLabel status={priority.status} />
            </dd>
          </div>
        )}
      </dl>

      <Card>
        <PerformanceChart progress={topic} color={subjectColor(progress, subject)} />
        <p className="muted">{topic.trend.explanation}</p>
      </Card>

      {topic.assessmentCount > 0 && (
        <>
          <div className="grid two">
            <Card title="How mastery was estimated">
              <ol className="steps">
                {mastery.steps.map((step) => (
                  <li key={step.name}>
                    <span className="number">{step.value.toFixed(1)}</span>
                    <span>{step.description}</span>
                  </li>
                ))}
                <li className="total">
                  <span className="number">{mastery.estimate}</span>
                  <span>Estimate, rounded to a whole number</span>
                </li>
              </ol>
              <p className="muted">{mastery.explanation}</p>
            </Card>
            <Card title="What confidence is based on">
              <ul className="factor-bars">
                {Object.entries(FACTORS).map(([key, label]) => {
                  const value = confidence.factors[key as keyof typeof FACTORS];
                  return (
                    <li key={key}>
                      <span>{label}</span>
                      <span className="bar-track" aria-hidden="true">
                        <i style={{ width: `${value * 100}%` }} />
                      </span>
                      <span className="number">{percent(value * 100)}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="muted">{confidence.explanation}</p>
            </Card>
          </div>

          <Card title="How weighted performance was calculated">
            <p className="muted">
              Each result counts in proportion to its weight. A result loses half its weight every{' '}
              {plural(report.methodology.recencyHalfLifeDays, 'day')}.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Assessment</th>
                    <th>Date</th>
                    <th className="number">Marks</th>
                    <th className="number">Result</th>
                    <th className="number">Age in days</th>
                    <th className="number">Recency weight</th>
                    <th className="number">Total weight</th>
                    <th className="number">Influence</th>
                  </tr>
                </thead>
                <tbody>
                  {explanation.evidence.toReversed().map((item) => (
                    <tr key={item.assessmentId}>
                      <td>
                        {item.title ?? typeName(item.assessmentType)}
                        {item.source === 'inferred' && <span className="muted"> (inferred)</span>}
                      </td>
                      <td>{longDate(item.assessedAt)}</td>
                      <td className="number">
                        {item.score}/{item.maximumScore}
                      </td>
                      <td className="number">{percent(item.percentage)}</td>
                      <td className="number">{item.ageDays}</td>
                      <td className="number">{item.weights.recency.toFixed(3)}</td>
                      <td className="number">{item.weight.toFixed(3)}</td>
                      <td className="number">{percent(item.influence * 100)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
