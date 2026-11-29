import type { PlannerCalendar } from './calendar';
import { addDays, eachDay, maxISO, minISO, quarterOfPlanYear } from './date';
import type { BridgeRule, DayType, Entry, ISODate, PlanYearRange } from './types';

export interface Opportunity {
  id: string;
  /** Working days that have to be booked off. */
  leaveDates: ISODate[];
  festivalHolidays: { id: string; date: ISODate }[];
  leaveCost: number;
  breakStart: ISODate;
  breakEnd: ISODate;
  /** Total consecutive days off produced, including weekends and holidays. */
  totalDays: number;
  /** Days off gained per leave day spent. */
  ratio: number;
  quarter: number;
  /** A single ordinary leave day in the proposed break. */
  isBridge: boolean;
}

export interface QuarterSummary {
  quarter: number;
  label: string;
  count: number;
  bestRatio: number;
  bestTotalDays: number;
  leaveDaysNeeded: number;
}

export const PADDING_DAYS = 18;

export function bridgeRuleForType(type: DayType): BridgeRule {
  if (type.bridgeRule) return type.bridgeRule;
  if (type.festivalOnly) return 'flexible';
  return ['vacation', 'earned-leave', 'earned-leave-lapsable'].includes(type.id) ? 'strict' : 'ignore';
}

export function opportunityLeaveRanges(dates: ISODate[]): { start: ISODate; end: ISODate }[] {
  const ranges: { start: ISODate; end: ISODate }[] = [];
  for (const date of dates) {
    const previous = ranges[ranges.length - 1];
    if (previous && addDays(previous.end, 1) === date) previous.end = date;
    else ranges.push({ start: date, end: date });
  }
  return ranges;
}

export function findOpportunities(input: {
  range: PlanYearRange;
  calendar: PlannerCalendar;
  bookedDates: Set<ISODate>;
  entries: Entry[];
  types: DayType[];
  bookingTypeId: string;
  maxLeaveDays: number;
  from?: ISODate;
  limit?: number;
}): Opportunity[] {
  const { range, calendar, bookedDates, entries, types, bookingTypeId, maxLeaveDays } = input;
  const limit = input.limit ?? 60;
  const from = input.from && input.from > range.start ? input.from : range.start;

  const days = eachDay(addDays(range.start, -PADDING_DAYS), addDays(range.end, PADDING_DAYS));
  const free = days.map((day) => !calendar.isWorkingDay(day) || bookedDates.has(day));
  const typeById = new Map(types.map((type) => [type.id, type]));
  const bookingType = typeById.get(bookingTypeId);
  if (!bookingType || bookingType.festivalOnly) return [];
  const bookingRule = bridgeRuleForType(bookingType);
  const festivalType = types.find((type) => type.festivalOnly);
  const festivalRule = festivalType ? bridgeRuleForType(festivalType) : 'ignore';
  const bookedLeaveDays = new Map<ISODate, { strict: number; flexible: number }>();
  for (const entry of entries) {
    const type = typeById.get(entry.typeId);
    if (!type || type.festivalOnly || entry.start > days[days.length - 1] || entry.end < days[0]) continue;
    const rule = bridgeRuleForType(type);
    if (rule === 'ignore') continue;
    for (const day of eachDay(maxISO(entry.start, days[0]), minISO(entry.end, days[days.length - 1]))) {
      let value = 1;
      if (entry.halfDayStart && day === entry.start) value -= 0.5;
      if (entry.halfDayEnd && day === entry.end) value -= 0.5;
      const current = bookedLeaveDays.get(day) ?? { strict: 0, flexible: 0 };
      current[rule] = Math.max(current[rule], value);
      bookedLeaveDays.set(day, current);
    }
  }

  const mandatoryPrefix = [0];
  const strictPrefix = [0];
  const flexiblePrefix = [0];
  const holidayPrefix = [0];
  for (const day of days) {
    const holiday = calendar.holidays.get(day);
    const weekend = calendar.isWeekend(day);
    const activeHoliday = Boolean(holiday && calendar.isHoliday(day));
    const booked = calendar.isWorkingDay(day) ? bookedLeaveDays.get(day) : undefined;
    const selectedFestival = !weekend && activeHoliday && holiday?.optional;
    mandatoryPrefix.push(mandatoryPrefix[mandatoryPrefix.length - 1] +
      (weekend || (activeHoliday && !holiday?.optional) ? 1 : 0));
    strictPrefix.push(strictPrefix[strictPrefix.length - 1] + (booked?.strict ?? 0) +
      (selectedFestival && festivalRule === 'strict' ? 1 : 0));
    flexiblePrefix.push(flexiblePrefix[flexiblePrefix.length - 1] +
      (booked ? Math.min(booked.flexible, 1 - booked.strict) : 0) +
      (selectedFestival && festivalRule === 'flexible' ? 1 : 0));
    holidayPrefix.push(holidayPrefix[holidayPrefix.length - 1] + (!weekend && activeHoliday ? 1 : 0));
  }

  const best = new Map<string, Opportunity>();

  for (let i = 0; i < days.length; i++) {
    if (free[i]) continue;
    if (days[i] < from || days[i] > range.end) continue;

    const leaveDates: ISODate[] = [];
    const festivalHolidays: { id: string; date: ISODate }[] = [];
    for (let j = i; j < days.length; j++) {
      if (free[j]) continue;
      leaveDates.push(days[j]);
      const candidateHoliday = calendar.holidays.get(days[j]);
      if (festivalType && candidateHoliday?.optional && !candidateHoliday.selected) {
        festivalHolidays.push({ id: candidateHoliday.id, date: days[j] });
      }
      if (leaveDates.length > maxLeaveDays) break;

      let left = i - 1;
      while (left >= 0 && free[left]) left--;
      let right = j + 1;
      while (right < days.length && free[right]) right++;

      const leaveCost = leaveDates.length;
      const regularLeaveCost = leaveCost - festivalHolidays.length;
      if (regularLeaveCost === 0) continue;
      const proposedStrict = (bookingRule === 'strict' ? regularLeaveCost : 0) +
        (festivalRule === 'strict' ? festivalHolidays.length : 0);
      const proposedFlexible = (bookingRule === 'flexible' ? regularLeaveCost : 0) +
        (festivalRule === 'flexible' ? festivalHolidays.length : 0);
      let bestStart = -1;
      let bestEnd = -1;
      for (let start = left + 1; start <= i; start++) {
        for (let end = j; end < right; end++) {
          const totalDays = end - start + 1;
          if (totalDays < 4 || totalDays <= leaveCost || totalDays <= bestEnd - bestStart + 1) continue;
          if (festivalHolidays.length === 0 && holidayPrefix[end + 1] === holidayPrefix[start]) continue;
          const mandatoryHolidays = mandatoryPrefix[end + 1] - mandatoryPrefix[start];
          const strictLeave = proposedStrict + strictPrefix[end + 1] - strictPrefix[start];
          const flexibleLeave = proposedFlexible + flexiblePrefix[end + 1] - flexiblePrefix[start];
          const totalLeave = strictLeave + flexibleLeave;
          if (strictLeave >= mandatoryHolidays || totalLeave > mandatoryHolidays) continue;
          if (totalLeave === mandatoryHolidays && flexibleLeave === 0) continue;
          bestStart = start;
          bestEnd = end;
        }
      }
      if (bestStart < 0) continue;
      const breakStart = days[bestStart];
      const breakEnd = days[bestEnd];
      const totalDays = bestEnd - bestStart + 1;

      const key = `${breakStart}|${breakEnd}`;
      const existing = best.get(key);
      if (existing && existing.leaveCost <= leaveCost) continue;

      best.set(key, {
        id: key,
        leaveDates: [...leaveDates],
        festivalHolidays: [...festivalHolidays],
        leaveCost,
        breakStart,
        breakEnd,
        totalDays,
        ratio: totalDays / leaveCost,
        quarter: quarterOfPlanYear(leaveDates[0], range.start),
        isBridge: regularLeaveCost === 1,
      });
    }
  }

  return [...best.values()]
    .sort((a, b) => b.ratio - a.ratio || b.totalDays - a.totalDays || a.breakStart.localeCompare(b.breakStart))
    .slice(0, limit);
}

export function summariseByQuarter(opportunities: Opportunity[]): QuarterSummary[] {
  return [1, 2, 3, 4].map((quarter) => {
    const items = opportunities.filter((o) => o.quarter === quarter);
    const bestRatio = items.reduce((max, o) => Math.max(max, o.ratio), 0);
    const bestTotalDays = items.reduce((max, o) => Math.max(max, o.totalDays), 0);
    return {
      quarter,
      label: `Q${quarter}`,
      count: items.length,
      bestRatio,
      bestTotalDays,
      leaveDaysNeeded: items.reduce((sum, o) => sum + o.leaveCost, 0),
    };
  });
}

/** Dates highlighted on the grid as bridge days (FR-5). */
export function bridgeDates(opportunities: Opportunity[]): Set<ISODate> {
  const set = new Set<ISODate>();
  for (const opportunity of opportunities) {
    if (!opportunity.isBridge) continue;
    const festivalDates = new Set(opportunity.festivalHolidays.map((holiday) => holiday.date));
    const date = opportunity.leaveDates.find((leaveDate) => !festivalDates.has(leaveDate));
    if (date) set.add(date);
  }
  return set;
}
