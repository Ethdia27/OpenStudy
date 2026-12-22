import { addDays, type ImportOptions, type ImportPreview } from '@openstudy/core';
import { useState, type DragEvent } from 'react';
import { download } from '../download.js';
import { Card, Empty, Field, Icon, PageHeader } from '../components/ui.js';
import { longDate, plural, typeName } from '../format.js';
import { href } from '../router.js';
import { useStudy } from '../study.js';

const MAXIMUM_BYTES = 10_000_000;

/** Includes a duplicate and an invalid row, to show how both are reported. */
function exampleFile(today: string): string {
  const row = (daysAgo: number, cells: string) => cells.replace('DATE', addDays(today, -daysAgo));
  return [
    'id,subject,title,topic,score,maximumScore,assessedAt,assessmentType',
    row(20, ',Biology,Cells quiz,Cells,17,25,DATE,quiz'),
    row(13, ',Biology,Genetics test,Genetics,28,40,DATE,test'),
    row(13, ',Biology,Genetics test,Genetics,28,40,DATE,test'),
    row(6, 'bio-mock,Biology,Mock paper,Cells,21,30,DATE,mock'),
    row(6, 'bio-mock,Biology,Mock paper,Genetics,15,30,DATE,mock'),
    row(6, 'bio-mock,Biology,Mock paper,Ecology,24,40,DATE,mock'),
    row(4, ',Biology,Ecology quiz,Ecology,32,30,DATE,quiz'),
  ].join('\n');
}

export function ImportPage() {
  const { study, change, today } = useStudy();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [dateFormat, setDateFormat] = useState<NonNullable<ImportOptions['dateFormat']>>('iso');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const check = async (next: { name: string; text: string }, format = dateFormat) => {
    setFile(next);
    try {
      setPreview(await study.previewImport(next.text, { dateFormat: format }));
      setError(null);
    } catch (caught) {
      setPreview(null);
      setError((caught as Error).message);
    }
  };
  const open = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > MAXIMUM_BYTES) {
      setPreview(null);
      setError('The file is too large. Split it into files under 10 MB.');
      return;
    }
    await check({ name: chosen.name, text: await chosen.text() });
  };
  const reset = () => {
    setFile(null);
    setPreview(null);
    setError(null);
  };
  const confirmImport = async () => {
    const count = preview!.summary.new;
    const imported = await change(
      (engine) => engine.importAssessments(file!.text, { dateFormat, skipInvalid: true }),
      `${plural(count, 'assessment')} imported.`,
    );
    if (imported) reset();
  };

  return (
    <>
      <PageHeader title="Import data">
        Bring in assessment results from a CSV or JSON file. Nothing is saved until you confirm.
      </PageHeader>

      <Card>
        <label
          className={dragging ? 'dropzone dragging' : 'dropzone'}
          onDragOver={(event: DragEvent) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event: DragEvent) => {
            event.preventDefault();
            setDragging(false);
            void open(event.dataTransfer.files[0]);
          }}
        >
          <Icon name="import" />
          <strong>{file ? file.name : 'Choose a file or drop it here'}</strong>
          <span className="muted">CSV or JSON, up to 10 MB. It is read on this device only.</span>
          <input
            type="file"
            accept=".csv,.json,.txt,text/csv,application/json"
            onChange={(event) => {
              void open(event.target.files?.[0]);
              event.target.value = ''; // so that the same file can be chosen again
            }}
          />
        </label>
        <div className="import-options">
          <Field label="Dates are written as">
            <select
              value={dateFormat}
              onChange={(event) => {
                const format = event.target.value as typeof dateFormat;
                setDateFormat(format);
                if (file) void check(file, format);
              }}
            >
              <option value="iso">Year-month-day (2026-06-22)</option>
              <option value="dmy">Day/month/year (22/06/2026)</option>
              <option value="mdy">Month/day/year (06/22/2026)</option>
            </select>
          </Field>
          <div className="actions">
            <button
              className="button"
              onClick={() => void check({ name: 'example.csv', text: exampleFile(today) })}
            >
              Try an example
            </button>
            <button
              className="button quiet"
              onClick={() => download('openstudy-example.csv', exampleFile(today), 'text/csv')}
            >
              Download example
            </button>
          </div>
        </div>
      </Card>

      {error && (
        <Card>
          <p className="form-error" role="alert">
            {error}
          </p>
        </Card>
      )}

      {preview && (
        <>
          <dl className="card stat-row">
            <div>
              <dt>Ready to import</dt>
              <dd className="big">{preview.summary.new}</dd>
            </div>
            <div>
              <dt>Duplicates left out</dt>
              <dd className="big">{preview.summary.duplicates}</dd>
            </div>
            <div>
              <dt>Errors</dt>
              <dd className="big">{preview.summary.errors}</dd>
            </div>
            <div className="actions">
              <button className="button" onClick={reset}>
                Cancel
              </button>
              <button
                className="button primary"
                disabled={preview.summary.new === 0}
                onClick={() => void confirmImport()}
              >
                Import {plural(preview.summary.new, 'assessment')}
              </button>
            </div>
          </dl>

          {preview.errors.length > 0 && (
            <Card title="Rows that cannot be imported">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th className="number">Row</th>
                      <th>Column</th>
                      <th>Problem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.errors.slice(0, 100).map((item, index) => (
                      <tr key={index}>
                        <td className="number">{item.row}</td>
                        <td>{item.field ?? 'Whole row'}</td>
                        <td className="wrap">{item.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          {preview.ignoredColumns.length > 0 && (
            <p className="muted">
              Columns that were not recognised and will be ignored:{' '}
              {preview.ignoredColumns.join(', ')}.
            </p>
          )}

          <Card title="Preview">
            {preview.entries.length === 0 ? (
              <Empty>No valid rows were found.</Empty>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Rows</th>
                      <th>Subject</th>
                      <th>Assessment</th>
                      <th>Topics</th>
                      <th>Date</th>
                      <th className="number">Marks</th>
                      <th>Result of import</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.entries.slice(0, 100).map(({ rows, assessment, duplicateOf }) => (
                      <tr key={rows[0]} className={duplicateOf ? 'dimmed' : ''}>
                        <td>{rows.length > 1 ? `${rows[0]}–${rows.at(-1)}` : rows[0]}</td>
                        <td>{assessment.subject}</td>
                        <td>{assessment.title ?? typeName(assessment.assessmentType)}</td>
                        <td className="wrap">
                          {assessment.topics.map((item) => item.topic).join(', ') || '–'}
                        </td>
                        <td>{longDate(assessment.assessedAt)}</td>
                        <td className="number">
                          {assessment.score ?? '–'}/{assessment.maximumScore}
                        </td>
                        <td>
                          {duplicateOf === 'saved'
                            ? 'Already recorded'
                            : duplicateOf === 'file'
                              ? 'Repeated in this file'
                              : 'New'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.entries.length > 100 && (
                  <p className="muted">Showing the first 100 of {preview.entries.length}.</p>
                )}
              </div>
            )}
          </Card>
        </>
      )}

      {!preview && (
        <Card title="Columns">
          <p>
            A CSV file needs a header row with <code>subject</code>, <code>score</code>,{' '}
            <code>maximumScore</code> and <code>assessedAt</code>. It may also have{' '}
            <code>topic</code>, <code>title</code>, <code>assessmentType</code>,{' '}
            <code>examBoard</code>, <code>qualification</code>, <code>difficulty</code> and{' '}
            <code>weight</code>.
          </p>
          <p>
            Give rows the same <code>id</code> to combine them into one assessment that covers
            several topics. Leave <code>score</code> empty if there is no result.
          </p>
          <p>
            JSON files exported from <a href={href('settings')}>Settings</a> can be imported here
            too.
          </p>
        </Card>
      )}
    </>
  );
}
