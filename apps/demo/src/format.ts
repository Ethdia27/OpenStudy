import { addDays, daysBetween, toCalendarDay } from '@openstudy/core';

const dayAndMonth = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const fullDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekdayDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

const utc = (date: string) => new Date(`${toCalendarDay(date)}T00:00:00Z`);

export const shortDate = (date: string) => dayAndMonth.format(utc(date));
export const longDate = (date: string) => fullDate.format(utc(date));
export const dayHeading = (date: string) => weekdayDate.format(utc(date));

export function relativeDay(date: string, today: string): string {
  const days = daysBetween(today, date);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

/** Whole numbers only: the data does not support finer distinctions. */
export const percent = (value: number | null) => (value === null ? '–' : `${Math.round(value)}%`);

export function signed(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : rounded < 0 ? `−${-rounded}` : '0';
}

export function minutes(total: number): string {
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export const typeName = (type: string) => {
  const words = type.replaceAll('_', ' ');
  return words[0]!.toUpperCase() + words.slice(1);
};

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** The first day of each month within a range. */
export function monthStarts(from: string, to: string): string[] {
  const starts: string[] = [];
  let day = `${from.slice(0, 7)}-01`;
  while (day <= to) {
    if (day >= from) starts.push(day);
    day = `${addDays(day, 32).slice(0, 7)}-01`;
  }
  return starts;
}
