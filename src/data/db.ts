import Dexie, { type Table } from 'dexie';
import type { BalanceConfig, DayType, Entry, Holiday, Settings, TeamMember } from '../domain/types';

export const DEFAULT_TYPES: DayType[] = [
  { id: 'vacation', name: 'General Leave', color: '#f4a261', leaveLabel: 'paid', countsAgainstBalance: true, away: true, builtIn: true, order: 0 },
  { id: 'festival-holiday', name: 'Festival Holiday', color: '#ac8d15', leaveLabel: 'paid', festivalOnly: true, countsAgainstBalance: true, away: true, builtIn: true, order: 1 },
  { id: 'premium-leave', name: 'Premium leave', color: '#d68fbd', leaveLabel: 'paid', countsAgainstBalance: true, away: true, builtIn: true, order: 2 },
  { id: 'earned-leave', name: 'Earned Leave', color: '#78c2a0', leaveLabel: 'paid', countsAgainstBalance: true, away: true, builtIn: true, order: 3 },
  { id: 'earned-leave-lapsable', name: 'Earned Leave (Lapsable)', color: '#7fb5dc', leaveLabel: 'paid', countsAgainstBalance: true, away: true, builtIn: true, order: 4 },
  { id: 'wfa', name: 'Work from anywhere', color: '#b9ad9f', countsAgainstBalance: false, away: false, builtIn: true, order: 5 },
];

/** Earlier built-in colours; a type still holding one of these is moved to the current default. */
const SUPERSEDED_DEFAULT_COLORS: Record<string, string> = {
  vacation: '#3b82f6',
  'festival-holiday': '#f2cf4a',
  'premium-leave': '#a855f7',
  'earned-leave': '#14b8a6',
  'earned-leave-lapsable': '#f59e0b',
  wfa: '#64748b',
};

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  displayName: '',
  regionCode: 'NONE',
  workingWeek: [1, 2, 3, 4, 5],
  firstDayOfWeek: 1,
  dateFormat: 'iso',
  planYearStartMonth: 1,
  countTentativeAgainstBalance: true,
  theme: 'system',
  leaveLabelColors: {},
  deletedDefaultTypeIds: [],
  maxLeaveDaysPerSuggestion: 4,
  onboarded: false,
};

export const DEFAULT_ENTITLEMENTS: Record<string, number> = {
  vacation: 30,
  'festival-holiday': 0,
  'premium-leave': 0,
  'earned-leave': 0,
  'earned-leave-lapsable': 0,
};

export class PlannerDatabase extends Dexie {
  entries!: Table<Entry, string>;
  holidays!: Table<Holiday, string>;
  balances!: Table<BalanceConfig, string>;
  dayTypes!: Table<DayType, string>;
  settings!: Table<Settings, string>;
  team!: Table<TeamMember, string>;

  constructor() {
    // Keep the storage name stable so existing plans survive the product rename.
    super('annual-planner');
    this.version(1).stores({
      entries: 'id, start, end, typeId, status',
      holidays: 'id, date, source, regionCode',
      balances: 'id, year, typeId',
      dayTypes: 'id, order',
      settings: 'id',
      team: 'id, name',
    });

    this.on('populate', async () => {
      await this.dayTypes.bulkAdd(DEFAULT_TYPES);
      await this.settings.add(DEFAULT_SETTINGS);
    });
  }
}

export const db = new PlannerDatabase();

/** Dexie only fires `populate` on creation; repair a database emptied by hand. */
export async function ensureBaseData(): Promise<void> {
  const settings = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
  const deletedDefaultTypeIds = new Set(settings.deletedDefaultTypeIds ?? []);
  const existingTypes = await db.dayTypes.toArray();
  const defaultTypesToSeed = DEFAULT_TYPES.filter((type) => !deletedDefaultTypeIds.has(type.id));
  if (existingTypes.length === 0) {
    if (defaultTypesToSeed.length) await db.dayTypes.bulkPut(defaultTypesToSeed);
  } else {
    const existingIds = new Set(existingTypes.map((type) => type.id));
    const missingTypes = defaultTypesToSeed.filter((type) => !existingIds.has(type.id));
    if (missingTypes.length) await db.dayTypes.bulkAdd(missingTypes);

    const legacyVacation = existingTypes.find((type) => type.id === 'vacation' && type.name === 'Vacation');
    if (legacyVacation) await db.dayTypes.put({ ...legacyVacation, name: 'General Leave', leaveLabel: 'paid' });

    for (const type of existingTypes) {
      const superseded = SUPERSEDED_DEFAULT_COLORS[type.id];
      const current = DEFAULT_TYPES.find((candidate) => candidate.id === type.id);
      if (type.builtIn && superseded && current && type.color.toLowerCase() === superseded) {
        await db.dayTypes.update(type.id, { color: current.color });
      }
    }
    const defaultIds = new Set(DEFAULT_TYPES.map((type) => type.id));
    const removedIds = existingTypes
      .filter((type) => type.builtIn && (!defaultIds.has(type.id) || deletedDefaultTypeIds.has(type.id)))
      .map((type) => type.id);
    if (removedIds.length > 0) {
      await db.transaction('rw', [db.dayTypes, db.entries, db.balances], async () => {
        await db.entries.where('typeId').anyOf(removedIds).delete();
        await db.balances.where('typeId').anyOf(removedIds).delete();
        await db.dayTypes.bulkDelete(removedIds);
      });
    }
  }
  if (!(await db.settings.get('settings'))) await db.settings.put(DEFAULT_SETTINGS);
}
