import type { ISODate, Settings } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** All date maths happens in UTC so that a date never shifts across timezones. */
export function fromISO(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISO(date: Date): ISODate {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function makeISO(year: number, month1: number, day: number): ISODate {
  return toISO(new Date(Date.UTC(year, month1 - 1, day)));
}

export function todayISO(): ISODate {
  const now = new Date();
  return makeISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDays(iso: ISODate, days: number): ISODate {
  const date = fromISO(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toISO(date);
}

export function addMonths(iso: ISODate, months: number): ISODate {
  const date = fromISO(iso);
  date.setUTCMonth(date.getUTCMonth() + months);
  return toISO(date);
}

/** Inclusive-exclusive difference in whole days: `diffDays('2026-01-01','2026-01-03') === 2`. */
export function diffDays(from: ISODate, to: ISODate): number {
  return Math.round((fromISO(to).getTime() - fromISO(from).getTime()) / 86_400_000);
}

export function lengthInDays(start: ISODate, end: ISODate): number {
  return diffDays(start, end) + 1;
}

export function weekday(iso: ISODate): number {
  return fromISO(iso).getUTCDay();
}

export function yearOf(iso: ISODate): number {
  return Number(iso.slice(0, 4));
}

export function monthOf(iso: ISODate): number {
  return Number(iso.slice(5, 7));
}

export function dayOf(iso: ISODate): number {
  return Number(iso.slice(8, 10));
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function isValidISO(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const date = fromISO(iso);
  return !Number.isNaN(date.getTime()) && toISO(date) === iso;
}

export function minISO(a: ISODate, b: ISODate): ISODate {
  return a <= b ? a : b;
}

export function maxISO(a: ISODate, b: ISODate): ISODate {
  return a >= b ? a : b;
}

export function clampISO(iso: ISODate, start: ISODate, end: ISODate): ISODate {
  return minISO(maxISO(iso, start), end);
}

export function eachDay(start: ISODate, end: ISODate): ISODate[] {
  const days: ISODate[] = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) days.push(cursor);
  return days;
}

export function rangesOverlap(aStart: ISODate, aEnd: ISODate, bStart: ISODate, bEnd: ISODate): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/** Quarter 1-4 relative to the plan year start, not the calendar year. */
export function quarterOfPlanYear(iso: ISODate, planYearStart: ISODate): number {
  const months =
    (yearOf(iso) - yearOf(planYearStart)) * 12 + (monthOf(iso) - monthOf(planYearStart));
  return Math.floor(months / 3) + 1;
}

/** The 12 month starts of a plan year, honouring a fiscal start month. */
export function planYearMonths(planYearStart: ISODate): ISODate[] {
  return Array.from({ length: 12 }, (_, i) => addMonths(planYearStart, i));
}

export function formatDate(iso: ISODate, format: Settings['dateFormat'] = 'iso'): string {
  const [y, m, d] = iso.split('-');
  switch (format) {
    case 'dmy':
      return `${d}.${m}.${y}`;
    case 'mdy':
      return `${m}/${d}/${y}`;
    case 'long':
      return `${Number(d)} ${MONTH_NAMES[Number(m) - 1].slice(0, 3)} ${y}`;
    default:
      return iso;
  }
}

export function formatDayMonth(iso: ISODate): string {
  return `${pad(dayOf(iso))}-${MONTH_NAMES[monthOf(iso) - 1].slice(0, 3)}`;
}

export function formatRange(start: ISODate, end: ISODate, format: Settings['dateFormat'] = 'iso'): string {
  return start === end ? formatDate(start, format) : `${formatDate(start, format)} – ${formatDate(end, format)}`;
}

/** Days formatted with a half-day decimal only when needed: 3, 3.5. */
export function formatDays(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
