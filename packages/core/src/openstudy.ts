import type { AnalyticsConfig } from '@openstudy/analytics';
import {
  ComparisonError,
  calculateStudentProgress,
  calculateSubjectProgress,
  calculateTopicProgress,
  compareAssessments,
  findWeakTopics,
  listSubjectNames,
  listTopicRefs,
  rankTopicsByAttention,
  resolveAnalyticsConfig,
  sortChronologically,
} from '@openstudy/analytics';
import type { RevisionConfig, SchedulingRule } from '@openstudy/revision';
import {
  RevisionPlanError,
  createRevisionPlan,
  prioritiseRevision,
  reschedulePlan,
  resolveRevisionConfig,
  updateTask,
} from '@openstudy/revision';
import type {
  AnalyticsSettings,
  Assessment,
  AssessmentComparison,
  AssessmentInput,
  Availability,
  PerformanceReport,
  RevisionPlan,
  RevisionPriority,
  RevisionSettings,
  StudentExport,
  StudentProgress,
  Subject,
  SubjectProgress,
  TaskUpdate,
  Topic,
  TopicAttention,
  TopicProgress,
  TopicRef,
  UpcomingAssessment,
  UpcomingAssessmentInput,
  UserPriority,
} from '@openstudy/schemas';
import {
  addDays,
  analyticsSettingsSchema,
  assessmentInputSchema,
  availabilitySchema,
  createId,
  declaredTopicSchema,
  idSchema,
  isoDateSchema,
  nameKey,
  nameSchema,
  normaliseAssessment,
  revisionSettingsSchema,
  taskUpdateSchema,
  toCalendarDay,
  topicRefSchema,
  upcomingAssessmentInputSchema,
} from '@openstudy/schemas';
import { assessmentsToCsv } from './csv.js';
import { ImportError, NotFoundError, ValidationError, parse } from './errors.js';
import { fingerprintAssessment } from './fingerprint.js';
import type { ImportOptions, ImportPreview } from './importing.js';
import { buildImportPreview } from './importing.js';
import { buildReport } from './report.js';
import type { NewAssessment, StorageAdapter } from './storage.js';
import { MemoryStorage } from './storage.js';

export interface OpenStudyOptions {
  /** Whose records to work with. Use an opaque ID, not a name. Defaults to `local`. */
  studentId?: string;
  /** Where records are kept. Defaults to memory. */
  storage?: StorageAdapter;
  /** Shorthand for `analytics.recencyHalfLifeDays`. Defaults to 180. */
  recencyHalfLifeDays?: number;
  analytics?: AnalyticsSettings;
  revision?: RevisionSettings;
  /** An extra rule every scheduled revision session must satisfy. */
  canSchedule?: SchedulingRule;
  /** Today's date. Defaults to the current day in the local time zone. */
  today?: () => string;
}

export interface AsOfOptions {
  /**
   * Analyse the data as it stood on this day, ignoring later assessments. Defaults
   * to today. Set it to make results reproducible.
   */
  asOf?: string;
}

export type DuplicatePolicy = 'error' | 'skip' | 'allow';

export interface AssessmentFilter {
  subject?: string;
  topic?: string;
}

export interface NewRevisionPlan extends AsOfOptions {
  availability: Availability;
  /** Defaults to `asOf`. */
  startDate?: string;
  /** Inclusive. Defaults to two weeks including the start date. */
  endDate?: string;
}

export interface ImportResult {
  imported: Assessment[];
  skippedDuplicates: number;
  /** Rows left out. Always empty unless `skipInvalid` was set. */
  errors: ImportPreview['errors'];
}

/**
 * The OpenStudy engine for one student.
 *
 * Works offline and keeps records in memory unless given a `storage` adapter. All
 * calculations are deterministic for a given set of records and `asOf` day.
 */
export class OpenStudy {
  readonly studentId: string;
  /** Settings in use, with defaults filled in. */
  readonly config: { analytics: AnalyticsConfig; revision: RevisionConfig };
  readonly #options: OpenStudyOptions;
  readonly #storage: StorageAdapter;
  readonly #today: () => string;

  constructor(options: OpenStudyOptions = {}) {
    this.studentId = parse(idSchema, options.studentId ?? 'local', 'studentId');
    const analytics = { ...options.analytics };
    if (options.recencyHalfLifeDays !== undefined) {
      analytics.recencyHalfLifeDays = options.recencyHalfLifeDays;
    }
    this.config = {
      analytics: resolveAnalyticsConfig(
        parse(analyticsSettingsSchema, analytics, 'analytics settings'),
      ),
      revision: resolveRevisionConfig(
        parse(revisionSettingsSchema, options.revision ?? {}, 'revision settings'),
      ),
    };
    this.#storage = options.storage ?? new MemoryStorage();
    this.#today = options.today ?? localToday;
    this.#options = { ...options, storage: this.#storage };
  }

  /** The same configuration and storage, for another student. */
  forStudent(studentId: string): OpenStudy {
    return new OpenStudy({ ...this.#options, studentId });
  }

  // Assessments ---------------------------------------------------------------

  /** Records an assessment. Throws `DuplicateAssessmentError` if it is already there. */
  async addAssessment(
    input: AssessmentInput,
    options: { onDuplicate?: 'error' | 'allow' } = {},
  ): Promise<Assessment> {
    const [assessment] = await this.addAssessments([input], options);
    return assessment!;
  }

  /**
   * Records several assessments, or none if any is invalid. Resolves to those that
   * were stored, which excludes duplicates when `onDuplicate` is `skip`.
   */
  async addAssessments(
    inputs: readonly AssessmentInput[],
    { onDuplicate = 'error' }: { onDuplicate?: DuplicatePolicy } = {},
  ): Promise<Assessment[]> {
    const assessments = inputs.map((input, index) =>
      this.#toAssessment(
        input,
        inputs.length === 1 ? 'assessment' : `assessment at index ${index}`,
      ),
    );
    return this.#store(assessments, onDuplicate);
  }

  /** Assessments, oldest first. */
  async listAssessments(filter: AssessmentFilter = {}): Promise<Assessment[]> {
    const all = await this.#storage.listAssessments(this.studentId);
    const subject = filter.subject === undefined ? null : nameKey(filter.subject);
    const topic = filter.topic === undefined ? null : nameKey(filter.topic);
    return sortChronologically(
      all.filter(
        (assessment) =>
          (subject === null || nameKey(assessment.subject) === subject) &&
          (topic === null || assessment.topics.some((item) => nameKey(item.topic) === topic)),
      ),
    );
  }

  async getAssessment(assessmentId: string): Promise<Assessment> {
    const all = await this.#storage.listAssessments(this.studentId);
    const found = all.find((assessment) => assessment.id === assessmentId);
    if (!found) throw new NotFoundError(`There is no assessment with ID "${assessmentId}".`);
    return found;
  }

  async deleteAssessment(assessmentId: string): Promise<void> {
    if (!(await this.#storage.deleteAssessment(this.studentId, assessmentId))) {
      throw new NotFoundError(`There is no assessment with ID "${assessmentId}".`);
    }
  }

  /** Compares two results in the same subject. */
  async compareAssessments(firstId: string, secondId: string): Promise<AssessmentComparison> {
    const [first, second] = await Promise.all([
      this.getAssessment(firstId),
      this.getAssessment(secondId),
    ]);
    try {
      return compareAssessments(first, second);
    } catch (error) {
      if (error instanceof ComparisonError) {
        throw new ValidationError('comparison', [{ path: '', message: error.message }]);
      }
      throw error;
    }
  }

  // Subjects and topics -------------------------------------------------------

  async listSubjects(): Promise<Subject[]> {
    const { assessments, topics } = await this.#load();
    const refs = listTopicRefs(assessments, topics);
    return listSubjectNames(assessments, topics).map((name) => ({
      name,
      topicCount: refs.filter((ref) => nameKey(ref.subject) === nameKey(name)).length,
      assessmentCount: assessments.filter((item) => nameKey(item.subject) === nameKey(name)).length,
    }));
  }

  async listTopics(filter: { subject?: string } = {}): Promise<Topic[]> {
    const { assessments, topics } = await this.#load();
    return listTopicRefs(assessments, topics)
      .filter(
        (ref) => filter.subject === undefined || nameKey(ref.subject) === nameKey(filter.subject),
      )
      .map((ref) => ({
        subject: ref.subject,
        name: ref.topic,
        assessmentCount: assessments.filter(
          (item) =>
            nameKey(item.subject) === nameKey(ref.subject) &&
            item.topics.some((result) => nameKey(result.topic) === nameKey(ref.topic)),
        ).length,
      }));
  }

  /**
   * Registers a topic before it has been assessed, or changes how much priority it
   * gets in revision. Registering a whole syllabus lets plans cover untested topics.
   */
  async setTopic(topic: TopicRef & { priority?: UserPriority }): Promise<void> {
    const parsed = parse(declaredTopicSchema, { priority: 'normal', ...topic }, 'topic');
    await this.#storage.saveTopic(this.studentId, parsed);
  }

  // Analytics -----------------------------------------------------------------

  /** Progress in every subject and topic. */
  async getProgress(options: AsOfOptions = {}): Promise<StudentProgress> {
    const { assessments, topics } = await this.#load();
    return calculateStudentProgress(
      this.studentId,
      assessments,
      this.#progressOptions(options, topics),
    );
  }

  async getSubjectProgress(options: { subject: string } & AsOfOptions): Promise<SubjectProgress> {
    const wanted = parse(nameSchema, options.subject, 'subject');
    const { assessments, topics } = await this.#load();
    const subject = findSubject(listSubjectNames(assessments, topics), wanted);
    return calculateSubjectProgress(assessments, subject, this.#progressOptions(options, topics));
  }

  async getTopicProgress(options: TopicRef & AsOfOptions): Promise<TopicProgress> {
    const { subject, topic } = options;
    const wanted = parse(topicRefSchema, { subject, topic }, 'topic');
    const { assessments, topics } = await this.#load();
    const subjectName = findSubject(listSubjectNames(assessments, topics), wanted.subject);
    const refs = listTopicRefs(assessments, topics).filter((ref) => ref.subject === subjectName);
    const ref = refs.find((item) => nameKey(item.topic) === nameKey(wanted.topic));
    if (!ref) {
      throw new NotFoundError(
        `There is no topic "${wanted.topic}" in ${subjectName}. ${describeChoices(refs.map((item) => item.topic))}`,
      );
    }
    return calculateTopicProgress(assessments, ref, this.#progressOptions(options, topics));
  }

  /**
   * Topics that need attention or are worth watching, most urgent first, with
   * reasons. Pass `includeAll` for the status of every topic.
   */
  async getWeakTopics(
    options: AsOfOptions & { subject?: string; includeAll?: boolean } = {},
  ): Promise<TopicAttention[]> {
    const progress = await this.getProgress(options);
    const rank = options.includeAll ? rankTopicsByAttention : findWeakTopics;
    return rank(progress, this.config.analytics.attention).filter(
      (item) => options.subject === undefined || nameKey(item.subject) === nameKey(options.subject),
    );
  }

  /** A complete, JSON-serialisable report, including series ready to chart. */
  async generateReport(options: AsOfOptions = {}): Promise<PerformanceReport> {
    const { assessments, topics, upcoming } = await this.#load();
    const progress = calculateStudentProgress(
      this.studentId,
      assessments,
      this.#progressOptions(options, topics),
    );
    const priorities = prioritiseRevision(progress, {
      config: this.config.revision,
      analyticsConfig: this.config.analytics,
      upcomingAssessments: upcoming,
      userPriorities: topics,
    });
    return buildReport(progress, assessments, priorities, this.config.analytics);
  }

  // Revision ------------------------------------------------------------------

  /** Records a future assessment so that revision can be timed around it. */
  async addUpcomingAssessment(input: UpcomingAssessmentInput): Promise<UpcomingAssessment> {
    const parsed = parse(upcomingAssessmentInputSchema, input, 'upcoming assessment');
    const upcoming: UpcomingAssessment = {
      id: parsed.id ?? createId(),
      subject: parsed.subject,
      title: parsed.title ?? null,
      date: parsed.date,
      topics: parsed.topics ?? [],
    };
    await this.#storage.insertUpcomingAssessment(this.studentId, upcoming);
    return upcoming;
  }

  /** Upcoming assessments on or after `asOf`, soonest first. */
  async listUpcomingAssessments(options: AsOfOptions = {}): Promise<UpcomingAssessment[]> {
    const asOf = this.#asOf(options);
    return (await this.#storage.listUpcomingAssessments(this.studentId))
      .filter((item) => item.date >= asOf)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  }

  async deleteUpcomingAssessment(id: string): Promise<void> {
    if (!(await this.#storage.deleteUpcomingAssessment(this.studentId, id))) {
      throw new NotFoundError(`There is no upcoming assessment with ID "${id}".`);
    }
  }

  /** Every topic ranked by how much it would benefit from revision, with reasons. */
  async getRevisionPriorities(options: AsOfOptions = {}): Promise<RevisionPriority[]> {
    return (await this.generateReport(options)).revisionPriorities;
  }

  /** Builds and saves a revision plan that fits the time available. */
  async createRevisionPlan(options: NewRevisionPlan): Promise<RevisionPlan> {
    const availability = parse(availabilitySchema, options.availability, 'availability');
    const asOf = this.#asOf(options);
    const startDate = this.#day(options.startDate ?? asOf, 'startDate');
    const endDate = this.#day(options.endDate ?? addDays(startDate, 13), 'endDate');
    const [priorities, upcomingAssessments] = await Promise.all([
      this.getRevisionPriorities({ asOf }),
      this.#storage.listUpcomingAssessments(this.studentId),
    ]);
    const plan = this.#planning(() =>
      createRevisionPlan({
        studentId: this.studentId,
        priorities,
        availability,
        startDate,
        endDate,
        // Assessments already sat must not stop the topic from being revised.
        upcomingAssessments: upcomingAssessments.filter((item) => item.date >= startDate),
        config: this.config.revision,
        canSchedule: this.#options.canSchedule,
      }),
    );
    await this.#storage.saveRevisionPlan(this.studentId, plan);
    return plan;
  }

  /** Newest first. */
  listRevisionPlans(): Promise<RevisionPlan[]> {
    return this.#storage.listRevisionPlans(this.studentId);
  }

  async getRevisionPlan(planId: string): Promise<RevisionPlan> {
    const plan = await this.#storage.getRevisionPlan(this.studentId, planId);
    if (!plan) throw new NotFoundError(`There is no revision plan with ID "${planId}".`);
    return plan;
  }

  async deleteRevisionPlan(planId: string): Promise<void> {
    if (!(await this.#storage.deleteRevisionPlan(this.studentId, planId))) {
      throw new NotFoundError(`There is no revision plan with ID "${planId}".`);
    }
  }

  /** Marks a task as completed or skipped, or returns it to pending. */
  async updateRevisionTask(
    planId: string,
    taskId: string,
    update: TaskUpdate & AsOfOptions,
  ): Promise<RevisionPlan> {
    const { asOf, ...change } = update;
    const parsed = parse(taskUpdateSchema, change, 'task update');
    const plan = await this.getRevisionPlan(planId);
    if (!plan.tasks.some((task) => task.id === taskId)) {
      throw new NotFoundError(`The plan has no task with ID "${taskId}".`);
    }
    const updated = updateTask(plan, taskId, { ...parsed, on: this.#asOf({ asOf }) });
    await this.#storage.saveRevisionPlan(this.studentId, updated);
    return updated;
  }

  /** Moves overdue tasks into free time in the rest of the plan. */
  async rescheduleRevisionPlan(
    planId: string,
    options: AsOfOptions & { availability?: Availability } = {},
  ): Promise<RevisionPlan> {
    const asOf = this.#asOf(options);
    const availability =
      options.availability && parse(availabilitySchema, options.availability, 'availability');
    const [plan, upcoming] = await Promise.all([
      this.getRevisionPlan(planId),
      this.#storage.listUpcomingAssessments(this.studentId),
    ]);
    const updated = reschedulePlan(plan, {
      asOf,
      availability,
      upcomingAssessments: upcoming.filter((item) => item.date >= plan.startDate),
      config: this.config.revision,
      canSchedule: this.#options.canSchedule,
    });
    await this.#storage.saveRevisionPlan(this.studentId, updated);
    return updated;
  }

  // Import, export and deletion -------------------------------------------------

  /** Checks a CSV or JSON file and reports what importing it would do. */
  async previewImport(text: string, options: ImportOptions = {}): Promise<ImportPreview> {
    const existing = await this.#storage.listAssessments(this.studentId);
    return buildImportPreview(text, this.studentId, existing, options);
  }

  /**
   * Imports a CSV or JSON file, leaving out duplicates. If any row is invalid
   * nothing is imported, unless `skipInvalid` is set.
   */
  async importAssessments(
    text: string,
    options: ImportOptions & { skipInvalid?: boolean } = {},
  ): Promise<ImportResult> {
    const preview = await this.previewImport(text, options);
    if (preview.errors.length > 0 && !options.skipInvalid) {
      throw new ImportError(
        `Nothing was imported because the file has ${preview.errors.length} ${preview.errors.length === 1 ? 'error' : 'errors'}. Fix them, or pass { skipInvalid: true }.`,
        preview.errors,
      );
    }
    const imported = await this.#store(
      preview.entries.filter((entry) => entry.status === 'new').map((entry) => entry.assessment),
      'error',
    );
    return {
      imported,
      skippedDuplicates: preview.summary.duplicates,
      errors: preview.errors,
    };
  }

  /** Everything held about the student. */
  async exportData(): Promise<StudentExport> {
    const [assessments, topics, upcomingAssessments, revisionPlans] = await Promise.all([
      this.listAssessments(),
      this.#storage.listTopics(this.studentId),
      this.#storage.listUpcomingAssessments(this.studentId),
      this.#storage.listRevisionPlans(this.studentId),
    ]);
    return {
      format: 'openstudy-export',
      version: 1,
      studentId: this.studentId,
      assessments,
      topics,
      upcomingAssessments,
      revisionPlans,
    };
  }

  /** Assessments as CSV, with one row per topic. */
  async exportAssessmentsCsv(): Promise<string> {
    return assessmentsToCsv(await this.listAssessments());
  }

  /** Permanently erases everything held about the student. */
  async deleteAllData(): Promise<void> {
    await this.#storage.deleteStudentData(this.studentId);
  }

  // Internals -----------------------------------------------------------------

  #toAssessment(input: AssessmentInput, what: string): Assessment {
    const parsed = parse(assessmentInputSchema, input, what);
    if (parsed.studentId !== undefined && parsed.studentId !== this.studentId) {
      throw new ValidationError(what, [
        {
          path: 'studentId',
          message: 'belongs to another student; use forStudent() to switch student',
        },
      ]);
    }
    return normaliseAssessment(parsed, {
      id: parsed.id ?? createId(),
      studentId: this.studentId,
    });
  }

  async #store(assessments: Assessment[], onDuplicate: DuplicatePolicy): Promise<Assessment[]> {
    let entries: NewAssessment[] = assessments.map((assessment) => ({
      assessment,
      fingerprint: onDuplicate === 'allow' ? null : fingerprintAssessment(assessment),
    }));
    if (onDuplicate === 'skip') {
      const existing = await this.#storage.listAssessments(this.studentId);
      const ids = new Set(existing.map((assessment) => assessment.id));
      const fingerprints = new Set<string | null>(existing.map(fingerprintAssessment));
      entries = entries.filter(({ assessment, fingerprint }) => {
        if (ids.has(assessment.id) || fingerprints.has(fingerprint)) return false;
        ids.add(assessment.id);
        fingerprints.add(fingerprint);
        return true;
      });
    }
    if (entries.length > 0) await this.#storage.insertAssessments(this.studentId, entries);
    return entries.map((entry) => entry.assessment);
  }

  async #load() {
    const [assessments, topics, upcoming] = await Promise.all([
      this.#storage.listAssessments(this.studentId),
      this.#storage.listTopics(this.studentId),
      this.#storage.listUpcomingAssessments(this.studentId),
    ]);
    return { assessments, topics, upcoming };
  }

  #progressOptions(options: AsOfOptions, declaredTopics: readonly TopicRef[]) {
    return { asOf: this.#asOf(options), config: this.config.analytics, declaredTopics };
  }

  #asOf(options: AsOfOptions): string {
    return this.#day(options.asOf ?? this.#today(), 'asOf');
  }

  #day(value: string, name: string): string {
    return toCalendarDay(parse(isoDateSchema, value, name));
  }

  #planning<T>(work: () => T): T {
    try {
      return work();
    } catch (error) {
      if (error instanceof RevisionPlanError) {
        throw new ValidationError('revision plan', [{ path: '', message: error.message }]);
      }
      throw error;
    }
  }
}

function findSubject(names: readonly string[], wanted: string): string {
  const found = names.find((name) => nameKey(name) === nameKey(wanted));
  if (found === undefined) {
    throw new NotFoundError(`There is no subject "${wanted}". ${describeChoices(names)}`);
  }
  return found;
}

function describeChoices(names: readonly string[]): string {
  if (names.length === 0) return 'Nothing has been recorded yet.';
  const shown = names.slice(0, 10).join(', ');
  return `Known: ${shown}${names.length > 10 ? ', …' : ''}.`;
}

/** Today in the local time zone, so a result entered today is never "in the future". */
function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
