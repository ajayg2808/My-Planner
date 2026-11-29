import type { PlannerCalendar } from './calendar';
import { eachDay, maxISO, minISO } from './date';
import type { BalanceConfig, DayType, Entry, ISODate, PlanYearRange, Settings } from './types';

export interface TypeBalance {
  typeId: string;
  entitlement: number;
  carryOver: number;
  total: number;
  /** Working days already in the past. */
  taken: number;
  /** Confirmed working days from today onwards. */
  planned: number;
  /** Tentative working days, counted towards `remaining` only when the setting says so. */
  tentative: number;
  remaining: number;
  tracked: boolean;
  overBooked: boolean;
}

export interface BalanceSummary {
  byType: TypeBalance[];
  totalEntitlement: number;
  totalUsed: number;
  totalRemaining: number;
  anyOverBooked: boolean;
}

interface DayTally {
  taken: number;
  planned: number;
  tentative: number;
}

function tallyEntry(entry: Entry, calendar: PlannerCalendar, range: PlanYearRange, today: ISODate): DayTally {
  const tally: DayTally = { taken: 0, planned: 0, tentative: 0 };
  const start = maxISO(entry.start, range.start);
  const end = minISO(entry.end, range.end);
  if (start > end) return tally;

  for (const day of eachDay(start, end)) {
    if (!calendar.isWorkingDay(day)) continue;
    let value = 1;
    if (entry.halfDayStart && day === entry.start) value -= 0.5;
    if (entry.halfDayEnd && day === entry.end) value -= 0.5;
    if (value <= 0) continue;

    if (entry.status === 'tentative') tally.tentative += value;
    else if (day < today) tally.taken += value;
    else tally.planned += value;
  }
  return tally;
}

export function computeBalances(input: {
  range: PlanYearRange;
  types: DayType[];
  entries: Entry[];
  configs: BalanceConfig[];
  calendar: PlannerCalendar;
  settings: Settings;
  today: ISODate;
}): BalanceSummary {
  const { range, types, entries, configs, calendar, settings, today } = input;
  const configByType = new Map(configs.filter((c) => c.year === range.year).map((c) => [c.typeId, c]));
  const tallies = new Map<string, DayTally>();
  const typeById = new Map(types.map((type) => [type.id, type]));

  for (const entry of entries) {
    if (typeById.get(entry.typeId)?.festivalOnly) continue;
    const tally = tallyEntry(entry, calendar, range, today);
    if (!tally.taken && !tally.planned && !tally.tentative) continue;
    const current = tallies.get(entry.typeId) ?? { taken: 0, planned: 0, tentative: 0 };
    current.taken += tally.taken;
    current.planned += tally.planned;
    current.tentative += tally.tentative;
    tallies.set(entry.typeId, current);
  }

  const festivalType = types.find((type) => type.festivalOnly);
  if (festivalType) {
    for (const holiday of calendar.holidays.values()) {
      if (
        holiday.source !== 'custom' ||
        !holiday.optional ||
        !holiday.selected ||
        holiday.date < range.start ||
        holiday.date > range.end ||
        calendar.isWeekend(holiday.date)
      ) {
        continue;
      }
      const current = tallies.get(festivalType.id) ?? { taken: 0, planned: 0, tentative: 0 };
      if (holiday.date < today) current.taken += 1;
      else current.planned += 1;
      tallies.set(festivalType.id, current);
    }
  }

  const byType: TypeBalance[] = types.map((type) => {
    const config = configByType.get(type.id);
    const tally = tallies.get(type.id) ?? { taken: 0, planned: 0, tentative: 0 };
    const entitlement = config?.entitlement ?? 0;
    const carryOver = config?.carryOver ?? 0;
    const total = entitlement + carryOver;
    const counted =
      tally.taken + tally.planned + (settings.countTentativeAgainstBalance ? tally.tentative : 0);
    const tracked = type.countsAgainstBalance;
    const remaining = total - counted;
    return {
      typeId: type.id,
      entitlement,
      carryOver,
      total,
      taken: tally.taken,
      planned: tally.planned,
      tentative: tally.tentative,
      remaining,
      tracked,
      overBooked: tracked && total > 0 && remaining < 0,
    };
  });

  const tracked = byType.filter((b) => b.tracked);
  return {
    byType,
    totalEntitlement: tracked.reduce((sum, b) => sum + b.total, 0),
    totalUsed: tracked.reduce((sum, b) => sum + b.taken + b.planned, 0),
    totalRemaining: tracked.reduce((sum, b) => sum + b.remaining, 0),
    anyOverBooked: tracked.some((b) => b.overBooked),
  };
}

/** Balance left for a type if `extraDays` were booked — used for the booking warning. */
export function remainingAfter(balance: TypeBalance | undefined, extraDays: number): number {
  if (!balance) return 0;
  return balance.remaining - extraDays;
}
