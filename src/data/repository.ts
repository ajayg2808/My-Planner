import { addDays, isValidISO, todayISO } from '../domain/date';
import { planYearOf } from '../domain/calendar';
import { MAX_DISPLAY_NAME_LENGTH } from '../domain/displayName';
import { createId, normaliseEntry, splitEntry } from '../domain/entries';
import type {
  BalanceConfig,
  DayType,
  Entry,
  EntryStatus,
  Holiday,
  HolidayCopyRule,
  ISODate,
  Settings,
  SharedPlan,
  TeamMember,
  WeekOffRule,
} from '../domain/types';
import { assignLeaveLabelColors, exceedsLeaveLabelLimit, updateLeaveLabels } from '../domain/leaveLabels';
import { DEFAULT_ENTITLEMENTS, DEFAULT_SETTINGS, DEFAULT_TYPES, db, ensureBaseData } from './db';
import { holidaysForYear, withRecurringHolidayDefaults, withRegionHolidayDefaults } from './holidayProfiles';
import { validateBackup } from './backupValidation';

const regionHolidayId = (code: string, date: ISODate) => `region:${code}:${date}`;

export async function getSettings(): Promise<Settings> {
  await ensureBaseData();
  return (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  if (patch.displayName !== undefined && patch.displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new Error(`Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`);
  }
  const current = await getSettings();
  const updated: Settings = { ...current, ...patch, id: 'settings' };
  if (patch.planYearStartMonth !== undefined && patch.planYearStartMonth !== current.planYearStartMonth && patch.balanceCarryStartYear === undefined) {
    updated.balanceCarryStartYear = planYearOf(todayISO(), patch.planYearStartMonth);
  }
  await db.settings.put(updated);
}

/** Calendar years a plan year touches. */
function calendarYears(year: number, startMonth: number): number[] {
  return startMonth === 1 ? [year] : [year, year + 1];
}

/**
 * Materialise the region holiday set for every calendar year the plan year touches.
 * Existing rows keep their `hidden` flag so user overrides survive a reload.
 */
export async function ensureRegionHolidays(regionCode: string, years: number[]): Promise<void> {
  if (regionCode === 'NONE') return;
  const yearSet = new Set(years);
  const existing = (await db.holidays.where('source').equals('region').toArray()).filter(
    (holiday) => holiday.regionCode === regionCode && yearSet.has(Number(
      holiday.id.startsWith(`region:${regionCode}:`) ? holiday.id.slice(`region:${regionCode}:`.length, `region:${regionCode}:`.length + 4) : holiday.date.slice(0, 4),
    )),
  );
  const existingById = new Map(existing.map((holiday) => [holiday.id, holiday]));
  const rows: Holiday[] = [];
  for (const year of years) {
    for (const holiday of holidaysForYear(regionCode, year)) {
      const id = regionHolidayId(regionCode, holiday.date);
      const previous = existingById.get(id);
      rows.push({
        id,
        date: previous?.edited ? previous.date : holiday.date,
        name: previous?.edited ? previous.name : holiday.name,
        source: 'region',
        regionCode,
        hidden: previous?.hidden ?? false,
        ...(previous?.edited ? { edited: true, optional: previous.optional, selected: previous.selected } : {}),
      });
    }
  }
  const desiredIds = new Set(rows.map((holiday) => holiday.id));
  const obsoleteIds = existing.filter((holiday) => !desiredIds.has(holiday.id)).map((holiday) => holiday.id);
  if (obsoleteIds.length) await db.holidays.bulkDelete(obsoleteIds);
  if (rows.length) await db.holidays.bulkPut(rows);
}

export async function ensureYearData(year: number): Promise<void> {
  let settings = await getSettings();
  if (settings.balanceCarryStartYear === undefined) {
    await updateSettings({ balanceCarryStartYear: planYearOf(todayISO(), settings.planYearStartMonth) });
    settings = await getSettings();
  }
  const years = calendarYears(year, settings.planYearStartMonth);
  await ensureRegionHolidays(settings.regionCode, years);
  await ensureRecurringHolidays(settings.regionCode, years);
  await ensureBalanceDefaults(year);
}

async function ensureRecurringHolidays(regionCode: string, years: number[]): Promise<void> {
  await db.transaction('rw', [db.holidays, db.settings], async () => {
    const settings = await db.settings.get('settings');
    const rules = settings?.holidayCopyRules ?? [];
    if (!rules.length) return;
    const existing = await db.holidays.toArray();
    const defaults = withRegionHolidayDefaults(regionCode, Math.min(...years), Math.max(...years), existing);
    const generated = withRecurringHolidayDefaults(regionCode, Math.min(...years), Math.max(...years), defaults, rules);
    const existingIds = new Set(defaults.map((holiday) => holiday.id));
    const fresh = generated.filter((holiday) => !existingIds.has(holiday.id));
    if (fresh.length) await db.holidays.bulkPut(fresh);
  });
}

export async function ensureBalanceDefaults(year: number): Promise<void> {
  const types = await db.dayTypes.toArray();
  const settings = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
  const currentYear = planYearOf(todayISO(), settings.planYearStartMonth);
  const existing = await db.balances.where('year').equals(year).toArray();
  const known = new Set(existing.map((b) => b.typeId));
  const rows = types
    .filter((type) => type.countsAgainstBalance && !known.has(type.id))
    .map<BalanceConfig>((type) => ({
      id: `${year}:${type.id}`,
      year,
      typeId: type.id,
      entitlement: year < currentYear ? 0 : DEFAULT_ENTITLEMENTS[type.id] ?? 0,
      carryOver: 0,
    }));
  if (rows.length) await db.balances.bulkPut(rows);
}

/** Keep generated rows so hidden overrides survive switching away and back. */
export async function changeRegion(regionCode: string, year: number): Promise<void> {
  const settings = await getSettings();
  await updateSettings({ regionCode });
  await ensureRegionHolidays(regionCode, calendarYears(year, settings.planYearStartMonth));
}

export interface EntryDraft {
  id?: string;
  typeId: string;
  start: ISODate;
  end: ISODate;
  halfDayStart?: boolean;
  halfDayEnd?: boolean;
  status?: EntryStatus;
  note?: string;
  destination?: string;
}

export function draftToEntry(draft: EntryDraft): Entry {
  const now = Date.now();
  return normaliseEntry({
    id: draft.id ?? createId(),
    typeId: draft.typeId,
    start: draft.start,
    end: draft.end,
    halfDayStart: draft.halfDayStart ?? false,
    halfDayEnd: draft.halfDayEnd ?? false,
    status: draft.status ?? 'confirmed',
    note: draft.note ?? '',
    destination: draft.destination ?? '',
    createdAt: now,
    updatedAt: now,
  });
}

async function optionalFestivalForDate(
  date: ISODate,
  regionCode: string,
  selectedOnly = false,
): Promise<Holiday | undefined> {
  return db.holidays
    .where('date')
    .equals(date)
    .filter(
      (holiday) =>
        holiday.regionCode === regionCode &&
        holiday.optional === true &&
        !holiday.hidden &&
        (!selectedOnly || holiday.selected === true),
    )
    .first();
}

async function syncFestivalEntry(holiday: Holiday, selected: boolean): Promise<void> {
  const festivalType = await db.dayTypes.filter((type) => type.festivalOnly === true).first();
  if (!festivalType) return;
  const existing = await db.entries
    .where('typeId')
    .equals(festivalType.id)
    .filter(
      (entry) =>
        entry.festivalHolidayId === holiday.id ||
        (!entry.festivalHolidayId && entry.start === holiday.date && entry.end === holiday.date),
    )
    .first();

  if (selected && existing) {
    if (existing.festivalHolidayId !== holiday.id) {
      await db.entries.put({ ...existing, festivalHolidayId: holiday.id, note: holiday.name });
    }
  } else if (selected) {
    const now = Date.now();
    await db.entries.put(
      normaliseEntry({
        id: createId(),
        typeId: festivalType.id,
        festivalHolidayId: holiday.id,
        start: holiday.date,
        end: holiday.date,
        halfDayStart: false,
        halfDayEnd: false,
        status: 'confirmed',
        note: holiday.name,
        destination: '',
        createdAt: now,
        updatedAt: now,
      }),
    );
  } else if (!selected && existing) {
    await db.entries.delete(existing.id);
  }
}

export async function saveEntry(draft: EntryDraft): Promise<Entry> {
  const entry = draftToEntry(draft);
  const [previous, types] = await Promise.all([
    draft.id ? db.entries.get(draft.id) : undefined,
    db.dayTypes.toArray(),
  ]);
  if (previous) entry.createdAt = previous.createdAt;

  const typeById = new Map(types.map((type) => [type.id, type]));
  const previousFestivalOnly = previous ? typeById.get(previous.typeId)?.festivalOnly === true : false;
  const nextFestivalOnly = typeById.get(entry.typeId)?.festivalOnly === true;
  const settings = previousFestivalOnly || nextFestivalOnly ? await getSettings() : undefined;
  const targetFestival = nextFestivalOnly
    ? await optionalFestivalForDate(entry.start, settings?.regionCode ?? '')
    : undefined;

  if (nextFestivalOnly && (entry.start !== entry.end || !targetFestival)) {
    throw new Error('Festival Holiday can only be booked on a listed optional festival date.');
  }
  entry.festivalHolidayId = targetFestival?.id;

  await db.transaction('rw', [db.entries, db.holidays, db.dayTypes], async () => {
    await db.entries.put(entry);
    if (previous && previousFestivalOnly && settings && (entry.typeId !== previous.typeId || entry.start !== previous.start)) {
      const previousHoliday = previous.festivalHolidayId
        ? await db.holidays.get(previous.festivalHolidayId)
        : await optionalFestivalForDate(previous.start, settings.regionCode);
      if (previousHoliday) {
        await db.holidays.put({ ...previousHoliday, selected: false });
        await syncFestivalEntry(previousHoliday, false);
      }
    }
    if (nextFestivalOnly && settings && targetFestival) {
      await db.holidays.put({ ...targetFestival, selected: true });
      await syncFestivalEntry(targetFestival, true);
    }
  });
  return entry;
}

export async function deleteEntry(id: string): Promise<void> {
  const entry = await db.entries.get(id);
  if (!entry) return;
  const type = await db.dayTypes.get(entry.typeId);
  const settings = type?.festivalOnly ? await getSettings() : undefined;
  await db.transaction('rw', [db.entries, db.holidays, db.dayTypes], async () => {
    await db.entries.delete(id);
    if (type?.festivalOnly && settings) {
      const holiday = entry.festivalHolidayId
        ? await db.holidays.get(entry.festivalHolidayId)
        : await optionalFestivalForDate(entry.start, settings.regionCode);
      if (holiday) {
        await db.holidays.put({ ...holiday, selected: false });
        await syncFestivalEntry(holiday, false);
      }
    }
  });
}

export async function deleteEntries(ids: string[]): Promise<void> {
  const entries = await db.entries.bulkGet(ids);
  const types = await db.dayTypes.toArray();
  const festivalTypeIds = new Set(types.filter((type) => type.festivalOnly).map((type) => type.id));
  const settings = entries.some((entry) => entry && festivalTypeIds.has(entry.typeId)) ? await getSettings() : undefined;
  await db.transaction('rw', [db.entries, db.holidays, db.dayTypes], async () => {
    await db.entries.bulkDelete(ids);
    if (!settings) return;
    for (const entry of entries) {
      if (!entry || !festivalTypeIds.has(entry.typeId)) continue;
      const holiday = entry.festivalHolidayId
        ? await db.holidays.get(entry.festivalHolidayId)
        : await optionalFestivalForDate(entry.start, settings.regionCode);
      if (holiday) {
        await db.holidays.put({ ...holiday, selected: false });
        await syncFestivalEntry(holiday, false);
      }
    }
  });
}

export async function splitEntryAt(id: string, splitAt: ISODate): Promise<boolean> {
  const entry = await db.entries.get(id);
  if (!entry) return false;
  const parts = splitEntry(entry, splitAt);
  if (!parts) return false;
  await db.entries.bulkPut(parts);
  return true;
}

export async function shiftEntry(id: string, byDays: number): Promise<void> {
  const entry = await db.entries.get(id);
  if (!entry) return;
  await db.entries.put({
    ...entry,
    start: addDays(entry.start, byDays),
    end: addDays(entry.end, byDays),
    updatedAt: Date.now(),
  });
}

export async function setBalance(
  year: number,
  typeId: string,
  values: { entitlement?: number; carryOver?: number },
): Promise<void> {
  const id = `${year}:${typeId}`;
  const existing = await db.balances.get(id);
  await db.balances.put({
    ...existing,
    id,
    year,
    typeId,
    entitlement: values.entitlement ?? existing?.entitlement ?? 0,
    carryOver: values.carryOver ?? existing?.carryOver ?? 0,
    ...(values.entitlement !== undefined ? { entitlementOverride: true } : {}),
  });
}

/** Pull unused days from the previous plan year into this one (FR-3 carry-over). */
export async function carryOverFromPreviousYear(year: number, typeId: string, days: number): Promise<void> {
  await setBalance(year, typeId, { carryOver: days });
}

export async function addCustomHoliday(
  date: ISODate,
  name: string,
  regionCode: string,
  optional = false,
): Promise<void> {
  await db.holidays.put({
    id: createId(),
    date,
    name,
    source: 'custom',
    regionCode,
    hidden: false,
    optional,
    selected: false,
  });
}

export async function copyHolidays(ids: string[], mode: 'next' | 'future'): Promise<{ copied: number; skipped: number }> {
  return db.transaction('rw', [db.holidays, db.settings], async () => {
    const settings = await db.settings.get('settings');
    if (!settings) throw new Error('Planner settings are not available.');
    const existing = await db.holidays.toArray();
    const selected = existing.filter((holiday) => ids.includes(holiday.id) && !holiday.hidden);
    const rules = [...(settings.holidayCopyRules ?? [])];
    const fresh: Holiday[] = [];
    const linked: Holiday[] = [];
    let skipped = ids.length - selected.length;
    let copied = 0;
    for (const holiday of selected) {
      const year = Number(holiday.date.slice(0, 4)) + 1;
      const date = `${String(year).padStart(4, '0')}${holiday.date.slice(4)}`;
      if (year > 9999 || !holiday.name.trim()) { skipped++; continue; }
      if (mode === 'future') {
        const id = holiday.recurrenceId ?? holiday.id;
        if (rules.some((rule) => rule.id === id || (rule.regionCode === holiday.regionCode && rule.name === holiday.name && rule.monthDay === holiday.date.slice(5) && rule.startYear <= year))) { skipped++; continue; }
        const rule: HolidayCopyRule = { id, name: holiday.name, regionCode: holiday.regionCode, monthDay: holiday.date.slice(5), optional: Boolean(holiday.optional), startYear: year, excludedYears: [] };
        rules.push(rule);
        for (const candidate of existing) {
          const candidateYear = Number(candidate.date.slice(0, 4));
          if (candidate.source === 'custom' && !candidate.recurrenceId && candidate.regionCode === rule.regionCode && candidate.name === rule.name && candidate.date.slice(5) === rule.monthDay && candidateYear >= rule.startYear) {
            linked.push({ ...candidate, recurrenceId: rule.id, recurrenceYear: candidateYear });
          }
        }
        copied++;
      } else {
        if (!isValidISO(date)) { skipped++; continue; }
        const defaults = withRegionHolidayDefaults(holiday.regionCode, year, year, [...existing, ...fresh]);
        const known = withRecurringHolidayDefaults(holiday.regionCode, year, year, defaults, rules);
        if (known.some((item) => item.regionCode === holiday.regionCode && item.date === date && item.name === holiday.name)) { skipped++; continue; }
        fresh.push({ id: createId(), date, name: holiday.name, source: 'custom', regionCode: holiday.regionCode, hidden: false, optional: Boolean(holiday.optional), selected: false });
        copied++;
      }
    }
    if (fresh.length || linked.length) await db.holidays.bulkPut([...fresh, ...linked]);
    if (mode === 'future' && copied) await db.settings.put({ ...settings, holidayCopyRules: rules });
    return { copied, skipped };
  });
}

export async function stopHolidayCopy(id: string): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const settings = await db.settings.get('settings');
    if (!settings) return;
    await db.settings.put({ ...settings, holidayCopyRules: (settings.holidayCopyRules ?? []).filter((rule) => rule.id !== id) });
  });
}

export async function updateHoliday(id: string, values: { date: ISODate; name: string; optional: boolean }): Promise<boolean> {
  const name = values.name.trim();
  if (!name || !isValidISO(values.date)) return false;
  return db.transaction('rw', [db.holidays, db.entries, db.dayTypes], async () => {
    const holiday = await db.holidays.get(id);
    if (!holiday) return false;
    const selected = Boolean(values.optional && holiday.optional && holiday.selected && !holiday.hidden);
    const updated: Holiday = { ...holiday, date: values.date, name, optional: values.optional, selected, ...(holiday.source === 'region' ? { edited: true } : {}) };
    const festivalType = holiday.optional && holiday.selected
      ? await db.dayTypes.filter((type) => type.festivalOnly === true).first()
      : undefined;
    const linked = festivalType
      ? await db.entries.where('typeId').equals(festivalType.id).filter((entry) =>
        entry.festivalHolidayId === holiday.id ||
        (!entry.festivalHolidayId && entry.start === holiday.date && entry.end === holiday.date),
      ).first()
      : undefined;
    await db.holidays.put(updated);
    const targetEntry = selected && festivalType && (!linked || holiday.date !== updated.date)
      ? await db.entries.where('typeId').equals(festivalType.id).filter((entry) =>
        entry.start === updated.date && entry.end === updated.date && entry.id !== linked?.id,
      ).first()
      : undefined;
    if (linked) {
      if (selected && !targetEntry) {
        await db.entries.put({ ...linked, festivalHolidayId: holiday.id, start: updated.date, end: updated.date, note: updated.name, updatedAt: Date.now() });
      } else {
        await db.entries.delete(linked.id);
      }
    } else if (selected && !targetEntry) {
      await syncFestivalEntry(updated, true);
    }
    if (holiday.optional && holiday.selected && (holiday.date !== updated.date || !selected)) {
      const previousSelection = await optionalFestivalForDate(holiday.date, holiday.regionCode, true);
      if (previousSelection) await syncFestivalEntry(previousSelection, true);
    }
    return true;
  });
}

export async function setHolidaySelected(id: string, selected: boolean): Promise<void> {
  await db.transaction('rw', [db.holidays, db.entries, db.dayTypes], async () => {
    const holiday = await db.holidays.get(id);
    if (!holiday?.optional) return;
    if (selected && holiday.hidden) return;
    await db.holidays.put({ ...holiday, selected });
    const matchingSelection = await optionalFestivalForDate(holiday.date, holiday.regionCode, true);
    await syncFestivalEntry(matchingSelection ?? holiday, Boolean(matchingSelection));
  });
}

export async function setHolidayHidden(id: string, hidden: boolean): Promise<void> {
  await db.transaction('rw', [db.holidays, db.entries, db.dayTypes], async () => {
    const holiday = await db.holidays.get(id);
    if (!holiday) return;
    const updated = holiday.optional && hidden ? { ...holiday, hidden, selected: false } : { ...holiday, hidden };
    await db.holidays.put(updated);
    if (holiday.optional && hidden) {
      const anotherSelected = await optionalFestivalForDate(holiday.date, holiday.regionCode, true);
      await syncFestivalEntry(anotherSelected ?? holiday, Boolean(anotherSelected));
    }
  });
}

export async function renameHoliday(id: string, name: string): Promise<void> {
  const holiday = await db.holidays.get(id);
  if (!holiday) return;
  await db.holidays.put({ ...holiday, name });
  if (holiday.optional && holiday.selected) {
    const festivalType = await db.dayTypes.filter((type) => type.festivalOnly === true).first();
    if (festivalType) {
      const entry = await db.entries
        .where('typeId')
        .equals(festivalType.id)
        .filter((item) => item.festivalHolidayId === holiday.id)
        .first();
      if (entry) await db.entries.put({ ...entry, note: name });
    }
  }
}

export async function deleteHoliday(id: string): Promise<void> {
  await db.transaction('rw', [db.holidays, db.entries, db.dayTypes, db.settings], async () => {
    const holiday = await db.holidays.get(id);
    if (!holiday) return;
    const anotherSelected = holiday.optional
      ? await db.holidays
          .where('date')
          .equals(holiday.date)
          .filter(
            (item) =>
              item.id !== holiday.id &&
              item.regionCode === holiday.regionCode &&
              item.optional === true &&
              item.selected === true &&
              !item.hidden,
          )
          .first()
      : undefined;
    if (holiday.recurrenceId && holiday.recurrenceYear !== undefined) {
      const settings = await db.settings.get('settings');
      if (settings?.holidayCopyRules) {
        const recurrenceYear = holiday.recurrenceYear;
        const rules = settings.holidayCopyRules.map((rule) => rule.id === holiday.recurrenceId
          ? { ...rule, excludedYears: [...new Set([...rule.excludedYears, recurrenceYear])] }
          : rule);
        await db.settings.put({ ...settings, holidayCopyRules: rules });
      }
    }
    if (holiday.source === 'region') {
      await db.holidays.put({
        ...holiday,
        hidden: true,
        ...(holiday.optional ? { selected: false } : {}),
      });
    } else {
      await db.holidays.delete(id);
    }
    if (holiday.optional && holiday.selected) {
      await syncFestivalEntry(anotherSelected ?? holiday, Boolean(anotherSelected));
    }
  });
}

export async function importHolidays(
  rows: { date: ISODate; name: string; optional?: boolean; selected?: boolean }[],
  regionCode: string,
): Promise<number> {
  const existing = await db.holidays.toArray();
  const taken = new Set(existing.map((h) => `${h.date}|${h.name}|${h.regionCode}`));
  const fresh = rows
    .filter((row) => !taken.has(`${row.date}|${row.name}|${regionCode}`))
    .map<Holiday>((row) => ({
      id: createId(),
      date: row.date,
      name: row.name,
      source: 'custom',
      regionCode,
      hidden: false,
      optional: row.optional ?? false,
      selected: row.selected ?? false,
    }));
  if (fresh.length) await db.holidays.bulkPut(fresh);
  return fresh.length;
}

export async function saveType(type: DayType): Promise<void> {
  await db.dayTypes.put(type);
}

export async function renameType(id: string, name: string): Promise<boolean> {
  const trimmed = name.trim();
  if (!trimmed) return false;
  return (await db.dayTypes.update(id, { name: trimmed })) > 0;
}

export async function saveTypeLeaveLabels(id: string, value: string): Promise<boolean> {
  const [type, types, settings] = await Promise.all([db.dayTypes.get(id), db.dayTypes.toArray(), getSettings()]);
  if (!type || exceedsLeaveLabelLimit(types, id, value)) return false;
  const candidateType = updateLeaveLabels(type, value);
  const candidateTypes = types.map((item) => (item.id === id ? candidateType : item));
  const leaveLabelColors = assignLeaveLabelColors(candidateTypes, settings.leaveLabelColors);
  const updatedType = updateLeaveLabels(type, value, leaveLabelColors);
  await db.transaction('rw', [db.settings, db.dayTypes], async () => {
    await db.dayTypes.put(updatedType);
    await db.settings.put({ ...settings, leaveLabelColors });
  });
  return true;
}

export async function createType(
  name: string,
  color: string,
  countsAgainstBalance: boolean,
  leaveLabel: DayType['leaveLabel'],
  id = createId(),
): Promise<boolean> {
  const [types, settings] = await Promise.all([db.dayTypes.toArray(), getSettings()]);
  const type: DayType = {
    id,
    name,
    color,
    countsAgainstBalance,
    away: true,
    builtIn: false,
    order: types.length,
    leaveLabel,
    bridgeRule: 'strict',
  };
  if (exceedsLeaveLabelLimit(types, undefined, leaveLabel ?? '')) return false;
  const candidateType = updateLeaveLabels(type, leaveLabel ?? '');
  const leaveLabelColors = assignLeaveLabelColors([...types, candidateType], settings.leaveLabelColors);
  const typeWithLabels = updateLeaveLabels(type, leaveLabel ?? '', leaveLabelColors);
  await db.transaction('rw', [db.settings, db.dayTypes], async () => {
    await db.dayTypes.add(typeWithLabels);
    await db.settings.put({ ...settings, leaveLabelColors });
  });
  return true;
}

/** Deleting a category removes its entries and allowance records. */
export async function deleteType(id: string): Promise<void> {
  const type = await db.dayTypes.get(id);
  if (!type) return;
  const settings = type.builtIn ? await getSettings() : undefined;
  const deletedDefaultTypeIds = type.builtIn
    ? [...new Set([...(settings?.deletedDefaultTypeIds ?? []), id])]
    : undefined;
  await db.transaction('rw', [db.settings, db.entries, db.balances, db.dayTypes], async () => {
    if (settings && deletedDefaultTypeIds) {
      await db.settings.put({ ...settings, deletedDefaultTypeIds });
    }
    await db.entries.where('typeId').equals(id).delete();
    await db.balances.where('typeId').equals(id).delete();
    await db.dayTypes.delete(id);
  });
}

export async function addTeamMember(name: string, color: string, plan: SharedPlan): Promise<string> {
  const member: TeamMember = { id: createId(), name, color, plan, importedAt: Date.now() };
  return db.team.put(member);
}

export async function removeTeamMember(id: string): Promise<void> {
  await db.team.delete(id);
}

export interface BackupFile {
  app: 'my-planner' | 'annual-planner';
  version: 1;
  exportedAt: string;
  settings: Settings;
  dayTypes: DayType[];
  entries: Entry[];
  holidays: Holiday[];
  balances: BalanceConfig[];
}

export async function exportBackup(): Promise<BackupFile> {
  const [settings, dayTypes, entries, holidays, balances] = await Promise.all([
    getSettings(),
    db.dayTypes.toArray(),
    db.entries.toArray(),
    db.holidays.toArray(),
    db.balances.toArray(),
  ]);
  return {
    app: 'my-planner',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    dayTypes,
    entries,
    holidays,
    balances,
  };
}

export async function importBackup(value: unknown, mode: 'replace' | 'merge'): Promise<void> {
  const backup = validateBackup(value);
  await db.transaction('rw', [db.settings, db.dayTypes, db.entries, db.holidays, db.balances], async () => {
    if (mode === 'replace') {
      await Promise.all([db.entries.clear(), db.holidays.clear(), db.balances.clear(), db.dayTypes.clear()]);
    }
    await db.dayTypes.bulkPut(backup.dayTypes?.length ? backup.dayTypes : DEFAULT_TYPES);
    if (backup.entries?.length) await db.entries.bulkPut(backup.entries);
    if (backup.holidays?.length) await db.holidays.bulkPut(backup.holidays);
    if (backup.balances?.length) await db.balances.bulkPut(backup.balances);
    if (backup.settings) await db.settings.put({ ...backup.settings, id: 'settings' });
  });
}

export async function importEntries(drafts: EntryDraft[]): Promise<void> {
  await db.transaction('rw', [db.settings, db.dayTypes, db.entries, db.holidays, db.balances], async () => {
    for (const draft of drafts) await saveEntry(draft);
  });
}

export async function resetEverything(): Promise<void> {
  await db.transaction('rw', [db.settings, db.dayTypes, db.entries, db.holidays, db.balances, db.team], async () => {
    await Promise.all([
      db.entries.clear(),
      db.holidays.clear(),
      db.balances.clear(),
      db.dayTypes.clear(),
      db.settings.clear(),
      db.team.clear(),
    ]);
  });
  await ensureBaseData();
}

/** First-run convenience so a usable plan exists within seconds (NFR-7). */
export async function completeOnboarding(options: {
  displayName: string;
  regionCode: string;
  workingWeek: number[];
  weekOffRules?: WeekOffRule[];
  planYearStartMonth: number;
  year: number;
}): Promise<void> {
  await updateSettings({
    displayName: options.displayName.trim(),
    regionCode: options.regionCode,
    workingWeek: options.workingWeek,
    weekOffRules: options.weekOffRules ?? [],
    planYearStartMonth: options.planYearStartMonth,
    onboarded: true,
  });
  await ensureRegionHolidays(options.regionCode, calendarYears(options.year, options.planYearStartMonth));
  await ensureBalanceDefaults(options.year);
}
