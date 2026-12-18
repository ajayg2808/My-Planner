import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { db, DEFAULT_ENTITLEMENTS, DEFAULT_SETTINGS, DEFAULT_TYPES } from '../data/db';
import { withRecurringHolidayDefaults, withRegionHolidayDefaults } from '../data/holidayProfiles';
import { ensureYearData } from '../data/repository';
import { computeProjectedBalances, type BalanceSummary, type TypeBalance } from '../domain/balance';
import { buildCalendar, planYearOf, planYearRange, type PlannerCalendar } from '../domain/calendar';
import { addDays, eachDay, maxISO, minISO, todayISO } from '../domain/date';
import { entryDayMap, type EntryDayInfo } from '../domain/entries';
import { computeInsights, type YearInsights } from '../domain/insights';
import { bridgeDates, findOpportunities, PADDING_DAYS, summariseByQuarter, type Opportunity, type QuarterSummary } from '../domain/opportunities';
import type {
  BalanceConfig,
  DayType,
  Entry,
  Holiday,
  ISODate,
  PlanYearRange,
  Settings,
  TeamMember,
} from '../domain/types';

export interface PlannerState {
  ready: boolean;
  today: ISODate;
  year: number;
  setYear: (year: number) => void;
  range: PlanYearRange;
  settings: Settings;
  types: DayType[];
  typeById: Map<string, DayType>;
  entries: Entry[];
  yearEntries: Entry[];
  holidays: Holiday[];
  balanceConfigs: BalanceConfig[];
  team: TeamMember[];
  calendar: PlannerCalendar;
  balances: BalanceSummary;
  balanceByType: Map<string, TypeBalance>;
  entryDays: Map<ISODate, EntryDayInfo[]>;
  opportunities: Opportunity[];
  opportunityTypeId: string;
  setOpportunityTypeId: (id: string) => void;
  quarterSummary: QuarterSummary[];
  bridgeDays: Set<ISODate>;
  insights: YearInsights;
}

const PlannerContext = createContext<PlannerState | null>(null);

export function PlannerProvider({ children }: { children: ReactNode }) {
  const today = useMemo(todayISO, []);
  const settings = useLiveQuery(() => db.settings.get('settings'), [], undefined);
  const types = useLiveQuery(() => db.dayTypes.orderBy('order').toArray(), [], undefined);
  const entries = useLiveQuery(() => db.entries.toArray(), [], undefined);
  const holidays = useLiveQuery(() => db.holidays.toArray(), [], undefined);
  const balanceConfigs = useLiveQuery(() => db.balances.toArray(), [], undefined);
  const team = useLiveQuery(() => db.team.toArray(), [], undefined);

  const effectiveSettings = settings ?? DEFAULT_SETTINGS;
  const startMonth = effectiveSettings.planYearStartMonth;
  const [year, setYear] = useState(() => planYearOf(todayISO(), DEFAULT_SETTINGS.planYearStartMonth));
  const [selectedOpportunityTypeId, setOpportunityTypeId] = useState('');
  const alignedToSettings = useRef(false);

  // Jump to the current plan year once the fiscal start month is known.
  useEffect(() => {
    if (!settings || alignedToSettings.current) return;
    alignedToSettings.current = true;
    setYear(planYearOf(today, settings.planYearStartMonth));
  }, [settings, today]);

  useEffect(() => {
    if (!settings) return;
    void ensureYearData(year);
  }, [settings?.regionCode, settings?.planYearStartMonth, year, settings]);

  const value = useMemo<PlannerState>(() => {
    const safeTypes = types ?? DEFAULT_TYPES;
    const safeEntries = entries ?? [];
    const safeHolidays = (holidays ?? []).filter(
      (holiday) => !holiday.regionCode || holiday.regionCode === effectiveSettings.regionCode,
    );
    const range = planYearRange(year, startMonth);
    const carryStartYear = effectiveSettings.balanceCarryStartYear ?? planYearOf(today, startMonth);
    const regionalHolidays = withRegionHolidayDefaults(
      effectiveSettings.regionCode, Math.min(year, carryStartYear), year + (startMonth === 1 ? 0 : 1), safeHolidays,
    );
    const calendarHolidays = withRecurringHolidayDefaults(
      effectiveSettings.regionCode, Math.min(year, carryStartYear), year + (startMonth === 1 ? 0 : 1), regionalHolidays, effectiveSettings.holidayCopyRules ?? [],
    );
    const calendar = buildCalendar(effectiveSettings, calendarHolidays);
    const yearEntries = safeEntries
      .filter((entry) => entry.start <= range.end && entry.end >= range.start)
      .sort((a, b) => a.start.localeCompare(b.start));

    const balances = computeProjectedBalances({
      range,
      types: safeTypes,
      entries: safeEntries,
      configs: balanceConfigs ?? [],
      calendar,
      settings: effectiveSettings,
      today,
      startYear: carryStartYear,
      defaultEntitlements: DEFAULT_ENTITLEMENTS,
    });

    const bookedDates = new Set<ISODate>();
    const paddedStart = addDays(range.start, -PADDING_DAYS);
    const paddedEnd = addDays(range.end, PADDING_DAYS);
    for (const entry of safeEntries) {
      if (entry.start > paddedEnd || entry.end < paddedStart) continue;
      for (const day of eachDay(maxISO(entry.start, paddedStart), minISO(entry.end, paddedEnd))) {
        bookedDates.add(day);
      }
    }

    const bookingTypes = safeTypes.filter((type) => !type.festivalOnly);
    const opportunityTypeId = bookingTypes.some((type) => type.id === selectedOpportunityTypeId)
      ? selectedOpportunityTypeId : bookingTypes[0]?.id ?? '';
    const opportunities = findOpportunities({
      range,
      calendar,
      bookedDates,
      entries: safeEntries,
      types: safeTypes,
      bookingTypeId: opportunityTypeId,
      maxLeaveDays: effectiveSettings.maxLeaveDaysPerSuggestion,
      from: today > range.start ? today : range.start,
      limit: Infinity,
    });

    return {
      ready: Boolean(settings && types && entries && holidays && balanceConfigs),
      today,
      year,
      setYear,
      range,
      settings: effectiveSettings,
      types: safeTypes,
      typeById: new Map(safeTypes.map((type) => [type.id, type])),
      entries: safeEntries,
      yearEntries,
      holidays: safeHolidays,
      balanceConfigs: balanceConfigs ?? [],
      team: team ?? [],
      calendar,
      balances,
      balanceByType: new Map(balances.byType.map((balance) => [balance.typeId, balance])),
      entryDays: entryDayMap(safeEntries, range.start, range.end),
      opportunities,
      opportunityTypeId,
      setOpportunityTypeId,
      quarterSummary: summariseByQuarter(opportunities),
      bridgeDays: bridgeDates(opportunities),
      insights: computeInsights({ range, entries: safeEntries, types: safeTypes, calendar, today, deductionsByMonth: balances.deductionsByMonth }),
    };
  }, [settings, effectiveSettings, types, entries, holidays, balanceConfigs, team, year, startMonth, today, selectedOpportunityTypeId]);

  return <PlannerContext.Provider value={value}>{children}</PlannerContext.Provider>;
}

export function usePlanner(): PlannerState {
  const context = useContext(PlannerContext);
  if (!context) throw new Error('usePlanner must be used inside <PlannerProvider>.');
  return context;
}
