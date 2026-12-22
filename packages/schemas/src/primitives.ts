import { z } from 'zod';

/** Longest accepted subject, topic, title or label. */
const MAX_NAME_LENGTH = 200;

export const nameSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(MAX_NAME_LENGTH, `must be at most ${MAX_NAME_LENGTH} characters`);

export const idSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(128, 'must be at most 128 characters');

/** A calendar day: `2026-06-22`. */
export const calendarDaySchema = z.iso.date('must be an ISO 8601 date such as 2026-06-22');

/**
 * An ISO 8601 date (`2026-06-22`) or a date-time with an explicit offset
 * (`2026-06-22T09:30:00Z`, `2026-06-22T09:30:00+01:00`).
 *
 * Date-times without an offset are rejected because they mean different
 * instants on different machines.
 */
export const isoDateSchema = z.union(
  [z.iso.date(), z.iso.datetime({ offset: true })],
  'must be an ISO 8601 date (2026-06-22) or a date-time with an offset (2026-06-22T09:30:00Z)',
);

/**
 * The calendar day of an ISO 8601 date or date-time, exactly as written.
 *
 * The day is read in the value's own offset rather than converted to UTC, so an
 * exam sat on 22 June is always treated as 22 June wherever the code runs.
 */
export function toCalendarDay(isoDate: string): string {
  return isoDate.slice(0, 10);
}

const MS_PER_DAY = 86_400_000;

function dayNumber(day: string): number {
  return Math.round(Date.parse(`${toCalendarDay(day)}T00:00:00Z`) / MS_PER_DAY);
}

/** Whole calendar days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/** Adds whole calendar days to a day. */
export function addDays(day: string, days: number): string {
  return new Date((dayNumber(day) + days) * MS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * Canonical comparison key for a subject or topic name. Case and repeated
 * whitespace are ignored, so "Organic  chemistry" and "organic Chemistry" are the
 * same topic.
 */
export function nameKey(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Locale-independent string ordering, so output order never depends on the host. */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A random RFC 9562 version 4 UUID. Works in Node.js, browsers and edge runtimes. */
export function createId(): string {
  const { crypto } = globalThis as unknown as {
    crypto: { randomUUID?: () => string; getRandomValues: (bytes: Uint8Array) => Uint8Array };
  };
  // randomUUID is missing in browsers on non-HTTPS origins; getRandomValues is not.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}
