import { ASSESSMENT_TYPES, type AssessmentComparison, type AssessmentType } from '@openstudy/core';
import { useRef, useState, type FormEvent } from 'react';
import { Card, Empty, Field, Icon, PageHeader } from '../components/ui.js';
import { longDate, percent, plural, signed, typeName } from '../format.js';
import { useStudy } from '../study.js';

export function HistoryPage() {
  const { report, progress, study, change } = useStudy();
  const [subject, setSubject] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [comparison, setComparison] = useState<AssessmentComparison | string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const history = report.assessmentHistory.filter(
    (item) => subject === '' || item.subject === subject,
  );
  const titleOf = (id: string) => {
    const item = report.assessmentHistory.find((entry) => entry.assessmentId === id);
    return item ? (item.title ?? typeName(item.assessmentType)) : 'Deleted assessment';
  };

  const toggle = (id: string) => {
    setComparison(null);
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(-2),
    );
  };
  const compare = async () => {
    try {
      setComparison(await study.compareAssessments(selected[0]!, selected[1]!));
    } catch (error) {
      setComparison((error as Error).message);
    }
  };

  return (
    <>
      <PageHeader
        title="Assessment history"
        actions={
          <button className="button primary" onClick={() => dialog.current?.showModal()}>
            Add assessment
          </button>
        }
      >
        Select two results in the same subject to compare them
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
        <button className="button" disabled={selected.length !== 2} onClick={() => void compare()}>
          Compare selected
        </button>
        <span className="muted">
          {plural(history.length, 'assessment')}
          {selected.length > 0 && `, ${selected.length} selected`}
        </span>
      </div>

      {typeof comparison === 'string' && (
        <Card>
          <Empty>{comparison}</Empty>
        </Card>
      )}
      {comparison && typeof comparison === 'object' && (
        <Card title="Comparison">
          <dl className="stat-row plain">
            <div>
              <dt>{titleOf(comparison.earlier.assessmentId)}</dt>
              <dd className="big">{percent(comparison.earlier.percentage)}</dd>
            </div>
            <div>
              <dt>{titleOf(comparison.later.assessmentId)}</dt>
              <dd className="big">{percent(comparison.later.percentage)}</dd>
            </div>
            <div>
              <dt>Change over {plural(comparison.daysApart, 'day')}</dt>
              <dd className="big">{signed(comparison.change)}</dd>
            </div>
            {comparison.topics.map((topic) => (
              <div key={topic.topic}>
                <dt>{topic.topic}</dt>
                <dd>
                  {percent(topic.earlierPercentage)} to {percent(topic.laterPercentage)} (
                  {signed(topic.change)})
                </dd>
              </div>
            ))}
          </dl>
          {comparison.caveats.length > 0 && (
            <p className="muted">Compare with care. {comparison.caveats.join(' ')}</p>
          )}
        </Card>
      )}

      <Card>
        {history.length === 0 ? (
          <Empty>There are no assessments yet.</Empty>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>
                    <span className="visually-hidden">Select</span>
                  </th>
                  <th>Assessment</th>
                  <th>Subject</th>
                  <th>Topics</th>
                  <th>Type</th>
                  <th>Date</th>
                  <th className="number">Marks</th>
                  <th className="number">Result</th>
                  <th>
                    <span className="visually-hidden">Delete</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => {
                  const title = item.title ?? typeName(item.assessmentType);
                  return (
                    <tr key={item.assessmentId}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${title}`}
                          checked={selected.includes(item.assessmentId)}
                          onChange={() => toggle(item.assessmentId)}
                        />
                      </td>
                      <td>{title}</td>
                      <td>{item.subject}</td>
                      <td className="wrap">{item.topics.join(', ') || '–'}</td>
                      <td>{typeName(item.assessmentType)}</td>
                      <td>{longDate(item.assessedAt)}</td>
                      <td className="number">
                        {item.score ?? '–'}/{item.maximumScore}
                      </td>
                      <td className="number">
                        {item.percentage === null ? (
                          <span className="muted">No result</span>
                        ) : (
                          percent(item.percentage)
                        )}
                      </td>
                      <td>
                        <button
                          className="button quiet"
                          aria-label={`Delete ${title}`}
                          onClick={() => {
                            if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
                            setSelected([]);
                            setComparison(null);
                            void change(
                              (engine) => engine.deleteAssessment(item.assessmentId),
                              `${title} deleted.`,
                            );
                          }}
                        >
                          <Icon name="close" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <dialog ref={dialog} aria-labelledby="add-title">
        <AddAssessment onClose={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function AddAssessment({ onClose }: { onClose: () => void }) {
  const { progress, today, study, change } = useStudy();
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => (data.get(name) as string).trim();
    try {
      // The engine validates the input; its messages are shown as they are.
      const added = await study.addAssessment({
        subject: text('subject'),
        topic: text('topic') || null,
        title: text('title') || null,
        score: text('score') === '' ? null : Number(text('score')),
        maximumScore: Number(text('maximumScore')),
        assessedAt: text('assessedAt'),
        assessmentType: text('assessmentType') as AssessmentType,
        difficulty: text('difficulty') === '' ? null : Number(text('difficulty')),
      });
      setError(null);
      form.reset();
      onClose();
      await change(() => Promise.resolve(), `${added.title ?? 'Assessment'} added.`);
    } catch (caught) {
      setError((caught as Error).message);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)}>
      <h2 id="add-title">Add assessment</h2>
      <div className="form-grid">
        <Field label="Subject">
          <input name="subject" list="subjects" required />
        </Field>
        <Field label="Topic">
          <input name="topic" list="topics" />
        </Field>
        <Field label="Title">
          <input name="title" placeholder="Optional" />
        </Field>
        <Field label="Type">
          <select name="assessmentType" defaultValue="test">
            {ASSESSMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {typeName(type)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Score" hint="Leave empty if there is no result">
          <input name="score" type="number" min="0" step="any" />
        </Field>
        <Field label="Maximum score">
          <input name="maximumScore" type="number" min="0" step="any" required />
        </Field>
        <Field label="Date">
          <input name="assessedAt" type="date" defaultValue={today} max={today} required />
        </Field>
        <Field label="Difficulty">
          <select name="difficulty" defaultValue="">
            <option value="">Not recorded</option>
            <option value="1">1, much easier than usual</option>
            <option value="2">2</option>
            <option value="3">3, typical</option>
            <option value="4">4</option>
            <option value="5">5, much harder than usual</option>
          </select>
        </Field>
      </div>
      <datalist id="subjects">
        {progress.subjects.map((item) => (
          <option key={item.subject} value={item.subject} />
        ))}
      </datalist>
      <datalist id="topics">
        {progress.subjects.flatMap((item) =>
          item.topics.map((topic) => (
            <option key={`${item.subject}/${topic.topic}`} value={topic.topic} />
          )),
        )}
      </datalist>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="actions end">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button className="button primary">Add assessment</button>
      </div>
    </form>
  );
}
