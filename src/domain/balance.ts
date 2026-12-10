import { festivalLeaveDates, planYearOf, planYearRange, type PlannerCalendar } from './calendar';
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
  deductionsByMonth: Map<string, number>;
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
  const deductionsByMonth = new Map<string, number>();

  function recordDays(type: DayType, day: ISODate, status: Entry['status'], days: number) {
    const tally = tallies.get(type.id) ?? { taken: 0, planned: 0, tentative: 0 };
    if (status === 'tentative') tally.tentative += days;
    else if (day < today) tally.taken += days;
    else tally.planned += days;
    tallies.set(type.id, tally);

    if (type.countsAgainstBalance && (status === 'confirmed' || settings.countTentativeAgainstBalance)) {
      const month = day.slice(0, 7);
      deductionsByMonth.set(month, (deductionsByMonth.get(month) ?? 0) + days);
    }
  }

  for (const entry of entries) {
    const type = typeById.get(entry.typeId);
    if (!type || type.festivalOnly) continue;
    for (const day of eachDay(maxISO(entry.start, range.start), minISO(entry.end, range.end))) {
      if (!calendar.isWorkingDay(day)) continue;
      let days = 1;
      if (entry.halfDayStart && day === entry.start) days -= 0.5;
      if (entry.halfDayEnd && day === entry.end) days -= 0.5;
      if (days > 0) recordDays(type, day, entry.status, days);
    }
  }

  const festivalType = types.find((type) => type.festivalOnly);
  if (festivalType) {
    for (const day of festivalLeaveDates(calendar, range)) {
      recordDays(festivalType, day, 'confirmed', 1);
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
    deductionsByMonth,
    totalEntitlement: tracked.reduce((sum, b) => sum + b.total, 0),
    totalUsed: tracked.reduce((sum, b) => sum + b.taken + b.planned, 0),
    totalRemaining: tracked.reduce((sum, b) => sum + b.remaining, 0),
    anyOverBooked: tracked.some((b) => b.overBooked),
  };
}

export function computeProjectedBalances(input: {
  range: PlanYearRange;
  types: DayType[];
  entries: Entry[];
  configs: BalanceConfig[];
  calendar: PlannerCalendar;
  settings: Settings;
  today: ISODate;
  startYear: number;
  defaultEntitlements?: Record<string, number>;
}): BalanceSummary {
  const { range, types, configs, settings, today, startYear, defaultEntitlements = {} } = input;
  const currentYear = planYearOf(today, settings.planYearStartMonth);
  if (range.year < startYear && range.year < currentYear) {
    const current = computeProjectedBalances({ ...input, range: planYearRange(currentYear, settings.planYearStartMonth) });
    const currentByType = new Map(current.byType.map((balance) => [balance.typeId, balance]));
    const adjustedConfigs = configs.map((config) => {
      const defaultEntitlement = defaultEntitlements[config.typeId];
      const hasEntries = input.entries.some((entry) => entry.typeId === config.typeId && entry.start <= range.end && entry.end >= range.start);
      const type = types.find((candidate) => candidate.id === config.typeId);
      const hasSelectedFestival = type?.festivalOnly && [...input.calendar.holidays.values()].some((holiday) =>
        holiday.optional && holiday.selected && holiday.date >= range.start && holiday.date <= range.end);
      if (config.year === range.year && defaultEntitlement > 0 && config.entitlement === defaultEntitlement &&
        !config.entitlementOverride && config.carryOver === 0 && !hasEntries && !hasSelectedFestival &&
        currentByType.get(config.typeId)?.entitlement !== config.entitlement) {
        return { ...config, entitlement: 0 };
      }
      return config;
    });
    return computeBalances({ ...input, configs: adjustedConfigs });
  }
  if (range.year <= startYear) return computeBalances(input);

  let summary = computeBalances({ ...input, range: planYearRange(startYear, settings.planYearStartMonth) });
  for (let year = startYear + 1; year <= range.year; year++) {
    const previousByType = new Map(summary.byType.map((balance) => [balance.typeId, balance]));
    const overrides = new Map(configs.filter((config) => config.year === year && config.entitlementOverride)
      .map((config) => [config.typeId, config]));
    const projectedConfigs = types.map((type) => {
      const previous = previousByType.get(type.id);
      const override = overrides.get(type.id);
      return {
        id: `${year}:${type.id}`,
        year,
        typeId: type.id,
        entitlement: override?.entitlement ?? previous?.entitlement ?? 0,
        carryOver: previous?.tracked ? Math.max(0, previous.remaining) : 0,
      };
    });
    summary = computeBalances({ ...input, range: planYearRange(year, settings.planYearStartMonth), configs: projectedConfigs });
  }
  return summary;
}

/** Balance left for a type if `extraDays` were booked — used for the booking warning. */
export function remainingAfter(balance: TypeBalance | undefined, extraDays: number): number {
  if (!balance) return 0;
  return balance.remaining - extraDays;
}
