import { dayOf, weekday } from './date';
import type { ISODate, WeekOffRule } from './types';

export const WEEK_OF_MONTH_LABELS = ['1st', '2nd', '3rd', '4th', '5th'];

/** Default for a newly partial week-off, e.g. the 2nd and 4th Saturday. */
export const DEFAULT_PARTIAL_WEEKS = [2, 4];

/** The nth occurrence of this weekday in its month: days 1–7 → 1, 8–14 → 2, … 29–31 → 5. */
export function weekOfMonth(iso: ISODate): number {
  return Math.ceil(dayOf(iso) / 7);
}

const isInt = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** Keeps only well-formed rules (one per weekday), e.g. from a share link. */
export function parseWeekOffRules(value: unknown): WeekOffRule[] {
  if (!Array.isArray(value)) return [];
  const byDay = new Map<number, WeekOffRule>();
  for (const item of value) {
    const rule = item as Partial<WeekOffRule> | null;
    if (!rule || !isInt(rule.weekday, 0, 6) || !Array.isArray(rule.weeks)) continue;
    if (!rule.weeks.every((week) => isInt(week, 1, 5))) continue;
    byDay.set(rule.weekday, { weekday: rule.weekday, weeks: [...new Set(rule.weeks)].sort((a, b) => a - b) });
  }
  return [...byDay.values()].sort((a, b) => a.weekday - b.weekday);
}

/** Returns a predicate for non-working weekdays, honouring partial week-off rules. */
export function createWeekOffCheck(workingWeek: Iterable<number>, rules: WeekOffRule[] = []): (iso: ISODate) => boolean {
  const working = new Set(workingWeek);
  const partial = new Map(rules.map((rule) => [rule.weekday, new Set(rule.weeks)]));
  return (iso) => {
    const day = weekday(iso);
    if (working.has(day)) return false;
    const weeks = partial.get(day);
    return !weeks || weeks.has(weekOfMonth(iso));
  };
}
