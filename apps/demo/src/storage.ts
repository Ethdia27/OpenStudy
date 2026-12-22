import type {
  AnalyticsSettings,
  Assessment,
  DeclaredTopic,
  PerformanceReport,
  RevisionPlan,
  RevisionSettings,
  StudentProgress,
  UpcomingAssessment,
} from '@openstudy/core';
import {
  MemoryStorage,
  OpenStudy,
  WebStorage,
  analyticsSettingsSchema,
  revisionSettingsSchema,
} from '@openstudy/core';
import { loadSampleData } from '@openstudy/core/sample-data';

export interface Settings {
  analytics: AnalyticsSettings;
  revision: RevisionSettings;
}

/** Everything the pages show, read from the engine in one go. */
export interface Snapshot {
  today: string;
  progress: StudentProgress;
  report: PerformanceReport;
  assessments: Assessment[];
  upcoming: UpcomingAssessment[];
  declaredTopics: DeclaredTopic[];
  plan: RevisionPlan | null;
}

export interface InitialState {
  settings: Settings;
  snapshot: Snapshot;
}

const SETTINGS_KEY = 'openstudy-demo-settings';
const STARTED_KEY = 'openstudy-demo-started';

/** Browsers can refuse access to localStorage; the demo then runs in memory. */
function openLocalStorage(): Storage | null {
  try {
    localStorage.setItem('openstudy-demo-test', '1');
    localStorage.removeItem('openstudy-demo-test');
    return localStorage;
  } catch {
    return null;
  }
}

const browserStorage = openLocalStorage();
const storage = browserStorage ? new WebStorage(browserStorage) : new MemoryStorage();

export function openStudy(settings: Settings): OpenStudy {
  return new OpenStudy({ studentId: 'demo-student', storage, ...settings });
}

export function readSettings(): Settings {
  const defaults: Settings = { analytics: {}, revision: {} };
  try {
    const saved = JSON.parse(browserStorage?.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
    return {
      analytics: analyticsSettingsSchema.parse(saved.analytics ?? {}),
      revision: revisionSettingsSchema.parse(saved.revision ?? {}),
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: Settings): void {
  browserStorage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function takeSnapshot(study: OpenStudy): Promise<Snapshot> {
  const [progress, report, data, upcoming] = await Promise.all([
    study.getProgress(),
    study.generateReport(),
    study.exportData(),
    study.listUpcomingAssessments(),
  ]);
  return {
    today: progress.asOf,
    progress,
    report,
    assessments: data.assessments,
    upcoming,
    declaredTopics: data.topics,
    plan: data.revisionPlans[0] ?? null,
  };
}

/** Replaces all records with the synthetic sample and a plan based on it. */
export async function resetToSample(study: OpenStudy): Promise<void> {
  await study.deleteAllData();
  const { asOf } = await study.getProgress();
  const { availability } = await loadSampleData(study, asOf);
  await study.createRevisionPlan({ availability });
}

export async function prepareStorage(): Promise<InitialState> {
  const settings = readSettings();
  const study = openStudy(settings);
  if (!browserStorage?.getItem(STARTED_KEY)) {
    await resetToSample(study);
    browserStorage?.setItem(STARTED_KEY, '1');
  }
  return { settings, snapshot: await takeSnapshot(study) };
}
