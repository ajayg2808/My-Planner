import { addDays, addMonths, makeISO } from './date';
import type { Holiday, ISODate, PlanYearRange, Settings } from './types';
import { createWeekOffCheck } from './workingWeek';

export interface PlannerCalendar {
  workingWeek: Set<number>;
  holidays: Map<ISODate, Holiday>;
  isWeekend(iso: ISODate): boolean;
  isHoliday(iso: ISODate): boolean;
  holidayName(iso: ISODate): string | undefined;
  /** A day that would consume balance if booked off (FR-3). */
  isWorkingDay(iso: ISODate): boolean;
}

export function buildCalendar(settings: Pick<Settings, 'workingWeek' | 'weekOffRules'>, holidays: Holiday[]): PlannerCalendar {
  const workingWeek = new Set(settings.workingWeek);
  const map = new Map<ISODate, Holiday>();
  for (const holiday of holidays) {
    if (holiday.hidden) continue;
    // A custom holiday on the same date wins over the region profile.
    const existing = map.get(holiday.date);
    const unselectedFestival = holiday.optional && !holiday.selected;
    const existingIsUnselectedFestival = existing?.optional && !existing.selected;
    if (
      !existing ||
      (existingIsUnselectedFestival && !unselectedFestival) ||
      (holiday.source === 'custom' && !unselectedFestival)
    ) {
      map.set(holiday.date, holiday);
    }
  }

  const isWeekend = createWeekOffCheck(workingWeek, settings.weekOffRules);
  const isHoliday = (iso: ISODate) => {
    const holiday = map.get(iso);
    return Boolean(holiday && (!holiday.optional || holiday.selected));
  };

  return {
    workingWeek,
    holidays: map,
    isWeekend,
    isHoliday,
    holidayName: (iso) => map.get(iso)?.name,
    isWorkingDay: (iso) => !isWeekend(iso) && !isHoliday(iso),
  };
}

export function* festivalLeaveDates(calendar: PlannerCalendar, range: Pick<PlanYearRange, 'start' | 'end'>) {
  for (const holiday of calendar.holidays.values()) {
    if (holiday.optional && holiday.selected && holiday.date >= range.start && holiday.date <= range.end && !calendar.isWeekend(holiday.date)) {
      yield holiday.date;
    }
  }
}

/** Plan year `year` runs from its start month for 12 months (FR-9 fiscal start). */
export function planYearRange(year: number, startMonth: number): PlanYearRange {
  const start = makeISO(year, startMonth, 1);
  const end = addDays(addMonths(start, 12), -1);
  return {
    year,
    start,
    end,
    label: startMonth === 1 ? String(year) : `${year}/${String((year + 1) % 100).padStart(2, '0')}`,
  };
}

/** The plan year a given date belongs to. */
export function planYearOf(iso: ISODate, startMonth: number): number {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  return month >= startMonth ? year : year - 1;
}
