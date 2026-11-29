import type { PlannerCalendar } from './calendar';
import { addDays, diffDays, eachDay, maxISO, minISO, planYearMonths, quarterOfPlanYear } from './date';
import { countEntryDays } from './entries';
import type { DayType, Entry, ISODate, PlanYearRange } from './types';

export interface MonthBucket {
  month: ISODate;
  label: string;
  days: number;
}

export interface LongestBreak {
  start: ISODate;
  end: ISODate;
  days: number;
}

export interface YearInsights {
  totalDaysOff: number;
  calendarDaysOff: number;
  byType: { typeId: string; days: number; entries: number }[];
  byMonth: MonthBucket[];
  byQuarter: { quarter: number; days: number }[];
  longestBreak: LongestBreak | null;
  nextTimeOff: { entry: Entry; inDays: number } | null;
  publicHolidays: number;
  entriesInYear: Entry[];
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function computeInsights(input: {
  range: PlanYearRange;
  entries: Entry[];
  types: DayType[];
  calendar: PlannerCalendar;
  today: ISODate;
}): YearInsights {
  const { range, entries, types, calendar, today } = input;
  const typeById = new Map(types.map((t) => [t.id, t]));
  const inYear = entries.filter((e) => e.start <= range.end && e.end >= range.start);

  const byTypeMap = new Map<string, { days: number; entries: number }>();
  let totalDaysOff = 0;
  let calendarDaysOff = 0;

  const monthStarts = planYearMonths(range.start);
  const monthDays = new Array(12).fill(0);
  const quarterDays = [0, 0, 0, 0];

  for (const entry of inYear) {
    const days = countEntryDays(entry, calendar, range);
    const bucket = byTypeMap.get(entry.typeId) ?? { days: 0, entries: 0 };
    bucket.days += days;
    bucket.entries += 1;
    byTypeMap.set(entry.typeId, bucket);
    totalDaysOff += days;

    const start = maxISO(entry.start, range.start);
    const end = minISO(entry.end, range.end);
    calendarDaysOff += diffDays(start, end) + 1;

    for (const day of eachDay(start, end)) {
      if (!calendar.isWorkingDay(day)) continue;
      const index = monthStarts.findIndex((m, i) => day >= m && (i === 11 || day < monthStarts[i + 1]));
      if (index >= 0) monthDays[index] += 1;
      const quarter = quarterOfPlanYear(day, range.start);
      if (quarter >= 1 && quarter <= 4) quarterDays[quarter - 1] += 1;
    }
  }

  const awayDates = new Set<ISODate>();
  for (const entry of inYear) {
    const type = typeById.get(entry.typeId);
    if (type && !type.away) continue;
    for (const day of eachDay(maxISO(entry.start, range.start), minISO(entry.end, range.end))) {
      awayDates.add(day);
    }
  }

  return {
    totalDaysOff,
    calendarDaysOff,
    byType: [...byTypeMap.entries()].map(([typeId, value]) => ({ typeId, ...value })),
    byMonth: monthStarts.map((month, index) => ({
      month,
      label: MONTH_LABELS[Number(month.slice(5, 7)) - 1],
      days: monthDays[index],
    })),
    byQuarter: quarterDays.map((days, index) => ({ quarter: index + 1, days })),
    longestBreak: findLongestBreak(range, calendar, awayDates),
    nextTimeOff: findNextTimeOff(inYear, today),
    publicHolidays: [...calendar.holidays.entries()].filter(
      ([date, holiday]) => date >= range.start && date <= range.end && !holiday.optional,
    ).length,
    entriesInYear: inYear.sort((a, b) => a.start.localeCompare(b.start)),
  };
}

function findLongestBreak(
  range: PlanYearRange,
  calendar: PlannerCalendar,
  awayDates: Set<ISODate>,
): LongestBreak | null {
  if (awayDates.size === 0) return null;
  const days = eachDay(addDays(range.start, -10), addDays(range.end, 10));
  let best: LongestBreak | null = null;
  let runStart: ISODate | null = null;
  let hasAway = false;

  const flush = (endIndex: number) => {
    if (runStart && hasAway) {
      const end = days[endIndex];
      const length = diffDays(runStart, end) + 1;
      if (!best || length > best.days) best = { start: runStart, end, days: length };
    }
    runStart = null;
    hasAway = false;
  };

  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    const off = awayDates.has(day) || !calendar.isWorkingDay(day);
    if (off) {
      if (!runStart) runStart = day;
      if (awayDates.has(day)) hasAway = true;
    } else {
      flush(i - 1);
    }
  }
  flush(days.length - 1);
  return best;
}

function findNextTimeOff(entries: Entry[], today: ISODate): { entry: Entry; inDays: number } | null {
  const upcoming = entries
    .filter((entry) => entry.end >= today)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!upcoming) return null;
  return { entry: upcoming, inDays: Math.max(diffDays(today, upcoming.start), 0) };
}
