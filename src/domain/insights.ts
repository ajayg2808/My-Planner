import { festivalLeaveDates, type PlannerCalendar } from './calendar';
import { addDays, diffDays, eachDay, maxISO, minISO, planYearMonths, quarterOfPlanYear, rangesOverlap } from './date';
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

export function summariseByType(entries: Entry[], calendar: PlannerCalendar, range: Pick<PlanYearRange, 'start' | 'end'>, types: DayType[]): YearInsights['byType'] {
  const festivalType = types.find(type => type.festivalOnly);
  const buckets = new Map<string, { typeId: string; days: number; entries: number }>();
  if (festivalType) {
    const days = [...festivalLeaveDates(calendar, range)].length;
    if (days) buckets.set(festivalType.id, { typeId: festivalType.id, days, entries: 0 });
  }
  for (const entry of entries) {
    if (!rangesOverlap(entry.start, entry.end, range.start, range.end)) continue;
    const bucket = buckets.get(entry.typeId) ?? { typeId: entry.typeId, days: 0, entries: 0 };
    if (entry.typeId !== festivalType?.id) bucket.days += countEntryDays(entry, calendar, range);
    bucket.entries += 1;
    buckets.set(entry.typeId, bucket);
  }
  return [...buckets.values()].sort((a, b) => b.days - a.days);
}

export function computeInsights(input: {
  range: PlanYearRange;
  entries: Entry[];
  types: DayType[];
  calendar: PlannerCalendar;
  deductionsByMonth: ReadonlyMap<string, number>;
  today: ISODate;
}): YearInsights {
  const { range, entries, types, calendar, today } = input;
  const typeById = new Map(types.map((t) => [t.id, t]));
  const inYear = entries.filter((e) => e.start <= range.end && e.end >= range.start);

  const byType = summariseByType(inYear, calendar, range, types);
  let calendarDaysOff = 0;

  const monthStarts = planYearMonths(range.start);
  const quarterDays = [0, 0, 0, 0];

  for (const entry of inYear) {
    const start = maxISO(entry.start, range.start);
    const end = minISO(entry.end, range.end);
    calendarDaysOff += diffDays(start, end) + 1;

    if (typeById.get(entry.typeId)?.festivalOnly) continue;
    for (const day of eachDay(start, end)) {
      if (!calendar.isWorkingDay(day)) continue;
      const quarter = quarterOfPlanYear(day, range.start);
      if (quarter >= 1 && quarter <= 4) quarterDays[quarter - 1] += 1;
    }
  }

  if (types.some(type => type.festivalOnly)) {
    for (const day of festivalLeaveDates(calendar, range)) {
      quarterDays[quarterOfPlanYear(day, range.start) - 1] += 1;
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
    totalDaysOff: byType.reduce((sum, bucket) => sum + bucket.days, 0),
    calendarDaysOff,
    byType,
    byMonth: monthStarts.map((month) => ({
      month,
      label: MONTH_LABELS[Number(month.slice(5, 7)) - 1],
      days: input.deductionsByMonth.get(month.slice(0, 7)) ?? 0,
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
