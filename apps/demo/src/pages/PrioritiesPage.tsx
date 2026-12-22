import type { RevisionPriority, UserPriority } from '@openstudy/core';
import { nameKey } from '@openstudy/core';
import { useState } from 'react';
import { Card, Empty, PageHeader, StatusLabel } from '../components/ui.js';
import { typeName } from '../format.js';
import { href } from '../router.js';
import { useStudy } from '../study.js';

const FACTORS: [keyof RevisionPriority['factors'], string][] = [
  ['performance', 'Performance'],
  ['trend', 'Trend'],
  ['staleness', 'Time since assessed'],
  ['upcomingAssessment', 'Upcoming assessment'],
  ['userPriority', 'Your priority'],
];
const factorColor = (index: number) => `var(--series-${index + 1})`;

const ACTIVITIES = {
  diagnose: 'Check what is known first',
  relearn: 'Go back over the material',
  practise: 'Practise with questions',
  maintain: 'Keep it fresh with a light review',
};

export function PrioritiesPage() {
  const { report, progress, declaredTopics, change } = useStudy();
  const [subject, setSubject] = useState('');
  const priorities = report.revisionPriorities.filter(
    (item) => subject === '' || item.subject === subject,
  );
  const priorityOf = (item: RevisionPriority) =>
    declaredTopics.find(
      (topic) =>
        nameKey(topic.subject) === nameKey(item.subject) &&
        nameKey(topic.topic) === nameKey(item.topic),
    )?.priority ?? 'normal';

  return (
    <>
      <PageHeader title="Revision priorities">
        Topics that would benefit most from revision now, and why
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
      </div>
      <Card>
        <ul className="legend">
          {FACTORS.map(([key, label], index) => (
            <li key={key}>
              <i className="key-box" style={{ background: factorColor(index) }} />
              {label}
            </li>
          ))}
        </ul>
        {priorities.length === 0 && <Empty>There are no topics yet.</Empty>}
        <ol className="priorities">
          {priorities.map((item) => (
            <li key={`${item.subject}/${item.topic}`}>
              <div className="priority-head">
                <span className="rank number">{item.rank}</span>
                <div>
                  <a href={href('topics', item.subject, item.topic)}>{item.topic}</a>
                  <span className="muted">
                    {item.subject}. {ACTIVITIES[item.activity]}.
                  </span>
                </div>
                <StatusLabel status={item.status} />
                <strong className="number">
                  {typeName(item.level)} ({Math.round(item.score)})
                </strong>
              </div>
              <details>
                <summary
                  aria-label={`Why ${item.topic}: ${FACTORS.map(([key, label]) => `${label} ${item.factors[key].points}`).join(', ')}`}
                >
                  <span className="segments" aria-hidden="true">
                    {FACTORS.map(([key, label], index) =>
                      item.factors[key].points > 0 ? (
                        <i
                          key={key}
                          title={`${label}: ${item.factors[key].points} points`}
                          style={{
                            width: `${item.factors[key].points}%`,
                            background: factorColor(index),
                          }}
                        />
                      ) : null,
                    )}
                  </span>
                  <span className="details-link">Why</span>
                </summary>
                <table className="factor-table">
                  <tbody>
                    {FACTORS.map(([key, label], index) => (
                      <tr key={key}>
                        <td>
                          <i className="key-box" style={{ background: factorColor(index) }} />
                          {label}
                        </td>
                        <td className="wrap">{item.factors[key].explanation}</td>
                        <td className="number">
                          {item.factors[key].points.toFixed(1)} of{' '}
                          {(item.factors[key].weight * 100).toFixed(0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <label className="inline-field">
                  Your priority for this topic
                  <select
                    value={priorityOf(item)}
                    onChange={(event) =>
                      void change((study) =>
                        study.setTopic({
                          subject: item.subject,
                          topic: item.topic,
                          priority: event.target.value as UserPriority,
                        }),
                      )
                    }
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                </label>
              </details>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
