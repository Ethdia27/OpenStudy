import { DEFAULT_ANALYTICS_CONFIG, DEFAULT_REVISION_CONFIG } from '@openstudy/core';
import { useId } from 'react';
import { download } from '../download.js';
import { Card, PageHeader } from '../components/ui.js';
import { minutes, plural } from '../format.js';
import { resetToSample } from '../storage.js';
import { useStudy } from '../study.js';

export function SettingsPage() {
  const { settings, updateSettings, change, study } = useStudy();
  const { analytics, revision } = settings;
  const halfLife = analytics.recencyHalfLifeDays ?? DEFAULT_ANALYTICS_CONFIG.recencyHalfLifeDays;
  const threshold =
    analytics.attention?.performanceThreshold ??
    DEFAULT_ANALYTICS_CONFIG.attention.performanceThreshold;
  const target = revision.targetMastery ?? DEFAULT_REVISION_CONFIG.targetMastery;
  const session = revision.sessionMinutes ?? DEFAULT_REVISION_CONFIG.sessionMinutes;

  return (
    <>
      <PageHeader title="Settings">
        These are options of the OpenStudy engine. Every figure updates as you change them.
      </PageHeader>

      <Card title="Analytics">
        <Slider
          label="Recency half-life"
          value={halfLife}
          display={plural(halfLife, 'day')}
          min={30}
          max={720}
          step={30}
          hint="A result this old counts half as much as a new one. Lower values react faster to change."
          onChange={(recencyHalfLifeDays) =>
            void updateSettings({ ...settings, analytics: { ...analytics, recencyHalfLifeDays } })
          }
        />
        <Slider
          label="Attention threshold"
          value={threshold}
          display={`${threshold}%`}
          min={30}
          max={90}
          step={5}
          hint="Topics with several results below this are flagged."
          onChange={(performanceThreshold) =>
            void updateSettings({
              ...settings,
              analytics: {
                ...analytics,
                attention: { ...analytics.attention, performanceThreshold },
              },
            })
          }
        />
      </Card>

      <Card title="Revision">
        <Slider
          label="Target mastery"
          value={target}
          display={String(target)}
          min={50}
          max={100}
          step={5}
          hint="The further a topic is below this, the higher its priority."
          onChange={(targetMastery) =>
            void updateSettings({ ...settings, revision: { ...revision, targetMastery } })
          }
        />
        <Slider
          label="Session length"
          value={session}
          display={minutes(session)}
          min={15}
          max={120}
          step={5}
          hint="Applies to the next plan you create."
          onChange={(sessionMinutes) =>
            void updateSettings({ ...settings, revision: { ...revision, sessionMinutes } })
          }
        />
        <button
          className="button"
          onClick={() => void updateSettings({ analytics: {}, revision: {} })}
        >
          Restore defaults
        </button>
      </Card>

      <Card title="Your data">
        <p className="muted">Records are kept in this browser. No account or server is involved.</p>
        <div className="actions">
          <button
            className="button"
            onClick={() =>
              void study
                .exportData()
                .then((data) =>
                  download(
                    'openstudy-export.json',
                    JSON.stringify(data, null, 2),
                    'application/json',
                  ),
                )
            }
          >
            Export everything as JSON
          </button>
          <button
            className="button"
            onClick={() =>
              void study
                .exportAssessmentsCsv()
                .then((csv) => download('openstudy-assessments.csv', csv, 'text/csv'))
            }
          >
            Export assessments as CSV
          </button>
          {/* Export the calculated report separately from raw records. */}
          <button
            className="button"
            onClick={() =>
              void study
                .generateReport()
                .then((report) =>
                  download(
                    'openstudy-report.json',
                    JSON.stringify(report, null, 2),
                    'application/json',
                  ),
                )
            }
          >
            Export full report as JSON
          </button>
        </div>
        <div className="actions">
          <button
            className="button"
            onClick={() => {
              if (!confirm('Replace all records with the synthetic sample data?')) return;
              void change(resetToSample, 'Sample data restored.');
            }}
          >
            Restore sample data
          </button>
          <button
            className="button danger"
            onClick={() => {
              if (!confirm('Delete every record in this browser? This cannot be undone.')) return;
              void change((engine) => engine.deleteAllData(), 'All records deleted.');
            }}
          >
            Delete all records
          </button>
        </div>
      </Card>
    </>
  );
}

function Slider({
  label,
  hint,
  value,
  display,
  onChange,
  ...range
}: {
  label: string;
  hint: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const hintId = useId();
  return (
    <label className="slider">
      <span>
        <strong>{label}</strong>
        {/* Not an <output>, which would take the label's name away from the slider. */}
        <span>{display}</span>
      </span>
      <input
        type="range"
        value={value}
        aria-label={label}
        aria-describedby={hintId}
        aria-valuetext={display}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        {...range}
      />
      <small className="muted" id={hintId}>
        {hint}
      </small>
    </label>
  );
}
