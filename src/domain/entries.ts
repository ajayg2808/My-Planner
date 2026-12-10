import type { PlannerCalendar } from './calendar';
import { addDays, eachDay, lengthInDays, maxISO, minISO, rangesOverlap } from './date';
import type { Entry, ISODate } from './types';

type DatedEntry = Pick<Entry, 'start' | 'end'> & Partial<Pick<Entry, 'halfDayStart' | 'halfDayEnd'>>;

export interface EntryDayInfo<T = Entry> {
  entry: T;
  isStart: boolean;
  isEnd: boolean;
  half: boolean;
}

/** Working days consumed by an entry, optionally clipped to a date window. */
export function countEntryDays(
  entry: Entry,
  calendar: PlannerCalendar,
  window?: { start: ISODate; end: ISODate },
): number {
  const start = window ? maxISO(entry.start, window.start) : entry.start;
  const end = window ? minISO(entry.end, window.end) : entry.end;
  if (start > end) return 0;

  let total = 0;
  for (const day of eachDay(start, end)) {
    if (!calendar.isWorkingDay(day)) continue;
    let value = 1;
    if (entry.halfDayStart && day === entry.start) value -= 0.5;
    if (entry.halfDayEnd && day === entry.end) value -= 0.5;
    total += Math.max(value, 0);
  }
  return total;
}

/** Calendar days covered, used for "length of break" style figures. */
export function entryCalendarDays(entry: Entry): number {
  return lengthInDays(entry.start, entry.end);
}

export function entryDayMap<T extends DatedEntry>(entries: T[], start: ISODate, end: ISODate): Map<ISODate, EntryDayInfo<T>[]> {
  const map = new Map<ISODate, EntryDayInfo<T>[]>();
  for (const entry of entries) {
    if (!rangesOverlap(entry.start, entry.end, start, end)) continue;
    const from = maxISO(entry.start, start);
    const to = minISO(entry.end, end);
    for (const day of eachDay(from, to)) {
      const isStart = day === entry.start;
      const isEnd = day === entry.end;
      const info: EntryDayInfo<T> = {
        entry,
        isStart,
        isEnd,
        half: Boolean((isStart && entry.halfDayStart) || (isEnd && entry.halfDayEnd)),
      };
      const list = map.get(day);
      if (list) list.push(info);
      else map.set(day, [info]);
    }
  }
  return map;
}

export interface OverlapReport {
  sameType: Entry[];
  otherType: Entry[];
}

/** FR-2: same-type overlaps are rejected, cross-type overlaps are only warned about. */
export function findOverlaps(candidate: Entry, entries: Entry[]): OverlapReport {
  const sameType: Entry[] = [];
  const otherType: Entry[] = [];
  for (const other of entries) {
    if (other.id === candidate.id) continue;
    if (!rangesOverlap(candidate.start, candidate.end, other.start, other.end)) continue;
    if (other.typeId === candidate.typeId) sameType.push(other);
    else otherType.push(other);
  }
  return { sameType, otherType };
}

/** Split an entry so that `splitAt` starts the second part. */
export function splitEntry(entry: Entry, splitAt: ISODate): [Entry, Entry] | null {
  if (splitAt <= entry.start || splitAt > entry.end) return null;
  const now = Date.now();
  const first: Entry = {
    ...entry,
    end: addDays(splitAt, -1),
    halfDayEnd: false,
    updatedAt: now,
  };
  const second: Entry = {
    ...entry,
    id: createId(),
    start: splitAt,
    halfDayStart: false,
    createdAt: now,
    updatedAt: now,
  };
  return [first, second];
}

export function moveEntry(entry: Entry, byDays: number): Entry {
  return {
    ...entry,
    start: addDays(entry.start, byDays),
    end: addDays(entry.end, byDays),
    updatedAt: Date.now(),
  };
}

export function createId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && 'randomUUID' in cryptoApi) return cryptoApi.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normaliseEntry(entry: Entry): Entry {
  const start = minISO(entry.start, entry.end);
  const end = maxISO(entry.start, entry.end);
  const single = start === end;
  return {
    ...entry,
    start,
    end,
    halfDayEnd: single ? false : entry.halfDayEnd,
  };
}
