import type {
  AnalyticsSettings,
  Assessment,
  AssessmentInput,
  AttentionStatus,
  Availability,
  PerformanceReport,
  RevisionPlan,
  RevisionPriority,
  RevisionSettings,
  Student,
  StudentExport,
  StudentProgress,
  Subject,
  TaskUpdate,
  Topic,
  TopicAttention,
  TopicProgress,
  TopicRef,
  UpcomingAssessment,
  UpcomingAssessmentInput,
  UserPriority,
} from '@openstudy/schemas';
import { type ClientOptions, HttpClient } from './http.js';

export interface AsOf {
  /** Analyse the data as it stood on this day (`YYYY-MM-DD`). Defaults to today in UTC. */
  asOf?: string;
}

export interface PageOptions {
  /** At most 200. Defaults to 50. */
  limit?: number;
  offset?: number;
}

export interface Page<T> {
  data: T[];
  meta: { total: number; limit: number; offset: number };
}

export type HostedTopic = Topic & {
  /** Use with `analytics.topicMastery`. */
  id: string;
  priority: UserPriority;
};

export type NewAssessment = Omit<AssessmentInput, 'id' | 'studentId'> & {
  studentId: string;
  /** Record the assessment even if an identical one exists. */
  allowDuplicate?: boolean;
};

export interface ImportRequest {
  /** The text of a CSV or JSON file. */
  content: string;
  format?: 'csv' | 'json';
  /** Order of dates such as 03/04/2026. Only ISO 8601 is accepted by default. */
  dateFormat?: 'iso' | 'dmy' | 'mdy';
  /** Check the file without importing it. */
  dryRun?: boolean;
  /** Import the valid rows even if others are invalid. */
  skipInvalid?: boolean;
}

export interface ImportOutcome {
  dryRun: boolean;
  assessments: Assessment[];
  skippedDuplicates: number;
  errors: { row: number; field: string | null; message: string }[];
  ignoredColumns: string[];
}

export interface NewRevisionPlan extends AsOf {
  studentId: string;
  availability: Availability;
  startDate?: string;
  endDate?: string;
}

export interface Settings {
  analytics: AnalyticsSettings;
  revision: RevisionSettings;
}

export interface ApiKey {
  id: string;
  label: string | null;
  hint: string;
  scope: 'read' | 'write';
  expiresAt: string | null;
  createdAt: string;
}

const id = encodeURIComponent;

/**
 * Client for a hosted OpenStudy API. For calculations inside your own process, with
 * no server, use `OpenStudy` from `@openstudy/core` instead.
 */
export class OpenStudyClient {
  readonly students: Students;
  readonly assessments: Assessments;
  readonly analytics: Analytics;
  readonly revision: Revision;
  readonly account: Account;

  constructor(options: ClientOptions) {
    const http = new HttpClient(options);
    this.students = new Students(http);
    this.assessments = new Assessments(http);
    this.analytics = new Analytics(http);
    this.revision = new Revision(http);
    this.account = new Account(http);
  }
}

class Resource {
  constructor(protected readonly http: HttpClient) {}
}

class Students extends Resource {
  /** Creates a student. Prefer a pseudonym to a real name as the label. */
  create(student: { label?: string | null } = {}): Promise<Student> {
    return this.http.data('POST', '/students', { body: student });
  }
  list(page: PageOptions = {}): Promise<Page<Student>> {
    return this.http.send('GET', '/students', { query: { ...page } });
  }
  get(studentId: string): Promise<Student> {
    return this.http.data('GET', `/students/${id(studentId)}`);
  }
  /** Permanently erases the student and all of their records. */
  async delete(studentId: string): Promise<void> {
    await this.http.send('DELETE', `/students/${id(studentId)}`);
  }
  /** Everything held about the student. */
  export(studentId: string): Promise<StudentExport> {
    return this.http.data('GET', `/students/${id(studentId)}/export`);
  }
  listSubjects(studentId: string): Promise<Subject[]> {
    return this.http.data('GET', `/students/${id(studentId)}/subjects`);
  }
  listTopics(studentId: string, filter: { subject?: string } = {}): Promise<HostedTopic[]> {
    return this.http.data('GET', `/students/${id(studentId)}/topics`, { query: { ...filter } });
  }
  /** Registers a topic, or changes how much priority it gets in revision. */
  setTopic(
    studentId: string,
    topic: TopicRef & { priority?: UserPriority },
  ): Promise<HostedTopic> {
    return this.http.data('PUT', `/students/${id(studentId)}/topics`, { body: topic });
  }
}

class Assessments extends Resource {
  create(assessment: NewAssessment): Promise<Assessment> {
    return this.http.data('POST', '/assessments', { body: assessment });
  }
  /** One page of assessments, newest first. */
  list(
    studentId: string,
    options: PageOptions & { subject?: string; topic?: string } = {},
  ): Promise<Page<Assessment>> {
    return this.http.send('GET', `/students/${id(studentId)}/assessments`, {
      query: { ...options },
    });
  }
  /** Every assessment, newest first, fetching pages as they are needed. */
  async *listAll(
    studentId: string,
    filter: { subject?: string; topic?: string } = {},
  ): AsyncGenerator<Assessment, void> {
    const limit = 200;
    for (let offset = 0; ; offset += limit) {
      const { data, meta } = await this.list(studentId, { ...filter, limit, offset });
      yield* data;
      if (data.length === 0 || offset + limit >= meta.total) return;
    }
  }
  get(assessmentId: string): Promise<Assessment> {
    return this.http.data('GET', `/assessments/${id(assessmentId)}`);
  }
  async delete(assessmentId: string): Promise<void> {
    await this.http.send('DELETE', `/assessments/${id(assessmentId)}`);
  }
  import(studentId: string, request: ImportRequest): Promise<ImportOutcome> {
    return this.http.data('POST', `/students/${id(studentId)}/imports`, { body: request });
  }
}

class Analytics extends Resource {
  progress(studentId: string, options: AsOf = {}): Promise<StudentProgress> {
    return this.http.data('GET', `/students/${id(studentId)}/progress`, { query: { ...options } });
  }
  /** Find topic IDs with `students.listTopics`. */
  topicMastery(topicId: string, options: AsOf = {}): Promise<TopicProgress> {
    return this.http.data('GET', `/topics/${id(topicId)}/mastery`, { query: { ...options } });
  }
  weakTopics(
    studentId: string,
    options: AsOf & { subject?: string; status?: AttentionStatus } = {},
  ): Promise<TopicAttention[]> {
    return this.http.data('GET', `/students/${id(studentId)}/weak-topics`, {
      query: { ...options },
    });
  }
  report(studentId: string, options: AsOf = {}): Promise<PerformanceReport> {
    return this.http.data('GET', `/reports/${id(studentId)}`, { query: { ...options } });
  }
}

class Revision extends Resource {
  priorities(studentId: string, options: AsOf = {}): Promise<RevisionPriority[]> {
    return this.http.data('GET', `/students/${id(studentId)}/revision-priorities`, {
      query: { ...options },
    });
  }
  createPlan(plan: NewRevisionPlan): Promise<RevisionPlan> {
    return this.http.data('POST', '/revision-plans', { body: plan });
  }
  listPlans(studentId: string): Promise<RevisionPlan[]> {
    return this.http.data('GET', `/students/${id(studentId)}/revision-plans`);
  }
  getPlan(planId: string): Promise<RevisionPlan> {
    return this.http.data('GET', `/revision-plans/${id(planId)}`);
  }
  async deletePlan(planId: string): Promise<void> {
    await this.http.send('DELETE', `/revision-plans/${id(planId)}`);
  }
  updateTask(
    planId: string,
    taskId: string,
    update: TaskUpdate,
    options: AsOf = {},
  ): Promise<RevisionPlan> {
    return this.http.data('PATCH', `/revision-plans/${id(planId)}/tasks/${id(taskId)}`, {
      body: update,
      query: { ...options },
    });
  }
  /** Moves overdue tasks into free time in the rest of the plan. */
  reschedule(
    planId: string,
    options: AsOf & { availability?: Availability } = {},
  ): Promise<RevisionPlan> {
    return this.http.data('POST', `/revision-plans/${id(planId)}/reschedule`, { body: options });
  }
  addUpcomingAssessment(
    studentId: string,
    upcoming: Omit<UpcomingAssessmentInput, 'id'>,
  ): Promise<UpcomingAssessment> {
    return this.http.data('POST', `/students/${id(studentId)}/upcoming-assessments`, {
      body: upcoming,
    });
  }
  listUpcomingAssessments(studentId: string, options: AsOf = {}): Promise<UpcomingAssessment[]> {
    return this.http.data('GET', `/students/${id(studentId)}/upcoming-assessments`, {
      query: { ...options },
    });
  }
  async deleteUpcomingAssessment(upcomingId: string): Promise<void> {
    await this.http.send('DELETE', `/upcoming-assessments/${id(upcomingId)}`);
  }
}

class Account extends Resource {
  getSettings(): Promise<Settings> {
    return this.http.data('GET', '/settings');
  }
  /** Replaces all settings. Anything left out returns to its default. */
  replaceSettings(settings: Partial<Settings>): Promise<Settings> {
    return this.http.data('PUT', '/settings', { body: settings });
  }
  listApiKeys(): Promise<ApiKey[]> {
    return this.http.data('GET', '/api-keys');
  }
  /** The `key` in the result cannot be retrieved again. */
  createApiKey(options: {
    scope: 'read' | 'write';
    label?: string;
    expiresAt?: string;
  }): Promise<ApiKey & { key: string }> {
    return this.http.data('POST', '/api-keys', { body: options });
  }
  async revokeApiKey(keyId: string): Promise<void> {
    await this.http.send('DELETE', `/api-keys/${id(keyId)}`);
  }
  /** Permanently erases the account, its students and all of their records. */
  async eraseEverything(): Promise<void> {
    await this.http.send('DELETE', '/account', { query: { confirm: 'erase-everything' } });
  }
}

export type { Account, Analytics, Assessments, Revision, Students };
