import type {
  Assessment,
  DeclaredTopic,
  RevisionPlan,
  StudentData,
  UpcomingAssessment,
} from '@openstudy/schemas';
import { nameKey, studentDataSchema } from '@openstudy/schemas';
import { DuplicateAssessmentError, OpenStudyError } from './errors.js';
import { fingerprintAssessment } from './fingerprint.js';

export interface NewAssessment {
  assessment: Assessment;
  /**
   * Reject the assessment if the student already has one with this fingerprint.
   * Null records it unconditionally.
   */
  fingerprint: string | null;
}

/**
 * Where a student's records live. Implement this to back OpenStudy with any
 * database. Every method is scoped to one student and must never return or change
 * another student's records.
 */
export interface StorageAdapter {
  /** All of the student's assessments, in any order. */
  listAssessments(studentId: string): Promise<Assessment[]>;
  /**
   * Stores every assessment or none. Must throw `DuplicateAssessmentError` if an ID
   * or a non-null fingerprint is already in use by this student.
   */
  insertAssessments(studentId: string, entries: readonly NewAssessment[]): Promise<void>;
  /** Resolves to false if there was nothing to delete. */
  deleteAssessment(studentId: string, assessmentId: string): Promise<boolean>;

  listTopics(studentId: string): Promise<DeclaredTopic[]>;
  /** Inserts or updates the topic with the same subject and name, ignoring case. */
  saveTopic(studentId: string, topic: DeclaredTopic): Promise<void>;

  listUpcomingAssessments(studentId: string): Promise<UpcomingAssessment[]>;
  insertUpcomingAssessment(studentId: string, upcoming: UpcomingAssessment): Promise<void>;
  deleteUpcomingAssessment(studentId: string, id: string): Promise<boolean>;

  /** Newest first. */
  listRevisionPlans(studentId: string): Promise<RevisionPlan[]>;
  getRevisionPlan(studentId: string, planId: string): Promise<RevisionPlan | null>;
  /** Inserts the plan, or replaces the one with the same ID. */
  saveRevisionPlan(studentId: string, plan: RevisionPlan): Promise<void>;
  deleteRevisionPlan(studentId: string, planId: string): Promise<boolean>;

  /** Erases everything held about the student. */
  deleteStudentData(studentId: string): Promise<void>;
}

/** Reads and writes one block of text. The simplest way to add persistence. */
export interface TextStore {
  read(): string | null | Promise<string | null>;
  write(text: string): void | Promise<void>;
}

const EMPTY: StudentData = {
  assessments: [],
  topics: [],
  upcomingAssessments: [],
  revisionPlans: [],
};

/**
 * Keeps all records in memory and, given a `TextStore`, saves a JSON snapshot after
 * every change. Suited to tests, browsers, desktop apps and small tools; use a
 * database adapter when several processes share the data.
 */
export class SnapshotStorage implements StorageAdapter {
  #students: Promise<Map<string, StudentData>> | null = null;
  #lastWrite: Promise<unknown> = Promise.resolve();

  constructor(private readonly store: TextStore | null = null) {}

  async listAssessments(studentId: string) {
    return (await this.#read(studentId)).assessments;
  }

  async insertAssessments(studentId: string, entries: readonly NewAssessment[]) {
    await this.#change(studentId, (data) => {
      const ids = new Set(data.assessments.map((assessment) => assessment.id));
      const fingerprints = new Set(data.assessments.map(fingerprintAssessment));
      for (const { assessment, fingerprint } of entries) {
        if (ids.has(assessment.id)) {
          throw new DuplicateAssessmentError(
            `An assessment with ID "${assessment.id}" already exists.`,
          );
        }
        if (fingerprint !== null && fingerprints.has(fingerprint)) {
          throw new DuplicateAssessmentError();
        }
        ids.add(assessment.id);
        fingerprints.add(fingerprintAssessment(assessment));
        data.assessments.push(assessment);
      }
    });
  }

  async deleteAssessment(studentId: string, assessmentId: string) {
    return this.#change(studentId, (data) => remove(data.assessments, assessmentId));
  }

  async listTopics(studentId: string) {
    return (await this.#read(studentId)).topics;
  }

  async saveTopic(studentId: string, topic: DeclaredTopic) {
    await this.#change(studentId, (data) => {
      const existing = data.topics.find(
        (item) =>
          nameKey(item.subject) === nameKey(topic.subject) &&
          nameKey(item.topic) === nameKey(topic.topic),
      );
      if (existing) existing.priority = topic.priority;
      else data.topics.push(topic);
    });
  }

  async listUpcomingAssessments(studentId: string) {
    return (await this.#read(studentId)).upcomingAssessments;
  }

  async insertUpcomingAssessment(studentId: string, upcoming: UpcomingAssessment) {
    await this.#change(studentId, (data) => {
      if (data.upcomingAssessments.some((item) => item.id === upcoming.id)) {
        throw new DuplicateAssessmentError(
          `An upcoming assessment with ID "${upcoming.id}" already exists.`,
        );
      }
      data.upcomingAssessments.push(upcoming);
    });
  }

  async deleteUpcomingAssessment(studentId: string, id: string) {
    return this.#change(studentId, (data) => remove(data.upcomingAssessments, id));
  }

  async listRevisionPlans(studentId: string) {
    return (await this.#read(studentId)).revisionPlans.reverse();
  }

  async getRevisionPlan(studentId: string, planId: string) {
    const { revisionPlans } = await this.#read(studentId);
    return revisionPlans.find((plan) => plan.id === planId) ?? null;
  }

  async saveRevisionPlan(studentId: string, plan: RevisionPlan) {
    await this.#change(studentId, (data) => {
      const index = data.revisionPlans.findIndex((item) => item.id === plan.id);
      if (index === -1) data.revisionPlans.push(plan);
      else data.revisionPlans[index] = plan;
    });
  }

  async deleteRevisionPlan(studentId: string, planId: string) {
    return this.#change(studentId, (data) => remove(data.revisionPlans, planId));
  }

  async deleteStudentData(studentId: string) {
    await this.#exclusive(async () => {
      const students = new Map(await this.#load());
      if (students.delete(studentId)) await this.#save(students);
    });
  }

  /** A private copy, so callers cannot change stored records by accident. */
  async #read(studentId: string): Promise<StudentData> {
    return structuredClone((await this.#load()).get(studentId) ?? EMPTY);
  }

  /** Applies a change to a copy and keeps it only if saving succeeds. */
  #change<T>(studentId: string, change: (data: StudentData) => T): Promise<T> {
    return this.#exclusive(async () => {
      const students = new Map(await this.#load());
      const data = structuredClone(students.get(studentId) ?? EMPTY);
      const result = change(data);
      students.set(studentId, structuredClone(data));
      await this.#save(students);
      return result;
    });
  }

  /** Runs writes one at a time so that none is lost. */
  #exclusive<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#lastWrite.then(work);
    this.#lastWrite = result.catch(() => undefined);
    return result;
  }

  #load(): Promise<Map<string, StudentData>> {
    if (!this.#students) {
      this.#students = this.#readStore();
      // Allow another attempt after a failed read.
      this.#students.catch(() => (this.#students = null));
    }
    return this.#students;
  }

  async #readStore(): Promise<Map<string, StudentData>> {
    const text = await this.store?.read();
    if (text === null || text === undefined || text.trim() === '') return new Map();
    try {
      const snapshot = JSON.parse(text) as { version?: unknown; students?: unknown };
      if (snapshot.version !== 1 || typeof snapshot.students !== 'object' || !snapshot.students) {
        throw new Error('Not an OpenStudy version 1 snapshot.');
      }
      return new Map(
        Object.entries(snapshot.students).map(([id, data]) => [id, studentDataSchema.parse(data)]),
      );
    } catch (cause) {
      // The cause stays attached for debugging; the message repeats no student data.
      throw new OpenStudyError(
        'storage_failed',
        'The saved OpenStudy data could not be read. It is damaged or was not written by OpenStudy.',
        { cause },
      );
    }
  }

  async #save(students: Map<string, StudentData>): Promise<void> {
    await this.store?.write(
      JSON.stringify({ version: 1, students: Object.fromEntries(students) }),
    );
    this.#students = Promise.resolve(students);
  }
}

function remove(items: { id: string }[], id: string): boolean {
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return false;
  items.splice(index, 1);
  return true;
}

/** Keeps everything in memory. Data is lost when the process ends. */
export class MemoryStorage extends SnapshotStorage {
  constructor() {
    super(null);
  }
}

/** Saves to `localStorage`, `sessionStorage` or anything with the same methods. */
export class WebStorage extends SnapshotStorage {
  constructor(
    storage: { getItem(key: string): string | null; setItem(key: string, value: string): void },
    key = 'openstudy',
  ) {
    super({
      read: () => storage.getItem(key),
      write: (text) => storage.setItem(key, text),
    });
  }
}
