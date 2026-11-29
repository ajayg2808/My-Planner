/** Date-only string, `YYYY-MM-DD`, timezone independent (NFR-5). */
export type ISODate = string;

export type EntryStatus = 'tentative' | 'confirmed';

export type BridgeRule = 'strict' | 'flexible' | 'ignore';

/** Category of absence (FR-2). Built-in types cannot be deleted, only recoloured. */
export interface DayType {
  id: string;
  name: string;
  color: string;
  leaveLabel?: string;
  leaveLabelColors?: Record<string, string>;
  festivalOnly?: boolean;
  bridgeRule?: BridgeRule;
  /** Consumes leave balance when the day is a working day. */
  countsAgainstBalance: boolean;
  /** Marks the person as away for sharing / team view. */
  away: boolean;
  builtIn: boolean;
  order: number;
}

export interface Entry {
  id: string;
  typeId: string;
  festivalHolidayId?: string;
  start: ISODate;
  end: ISODate;
  halfDayStart: boolean;
  halfDayEnd: boolean;
  status: EntryStatus;
  note: string;
  destination: string;
  createdAt: number;
  updatedAt: number;
}

export interface Holiday {
  id: string;
  date: ISODate;
  name: string;
  /** `region` holidays come from the bundled region profile, `custom` are user added. */
  source: 'region' | 'custom';
  regionCode: string;
  /** Hidden region holidays stay on record so they can be restored. */
  hidden: boolean;
  /** Festival options are non-working days only after the user selects them. */
  optional?: boolean;
  selected?: boolean;
}

export interface BalanceConfig {
  /** `${year}:${typeId}` */
  id: string;
  year: number;
  typeId: string;
  entitlement: number;
  carryOver: number;
  entitlementOverride?: boolean;
}

export interface Settings {
  id: 'settings';
  displayName?: string;
  regionCode: string;
  /** Working weekdays, 0 = Sunday … 6 = Saturday. */
  workingWeek: number[];
  firstDayOfWeek: number;
  dateFormat: 'iso' | 'dmy' | 'mdy' | 'long';
  /** 1 = January. A fiscal year starting in April is `4`. */
  planYearStartMonth: number;
  countTentativeAgainstBalance: boolean;
  theme: 'light' | 'dark' | 'system';
  leaveLabelColors?: Record<string, string>;
  deletedDefaultTypeIds?: string[];
  maxLeaveDaysPerSuggestion: number;
  balanceCarryStartYear?: number;
  onboarded: boolean;
}

export interface SharedDay {
  date: ISODate;
  typeId: string;
  status: EntryStatus;
  half: boolean;
}

/** Payload behind a read-only share link (FR-7). */
export interface SharedPlan {
  v: 1;
  name: string;
  year: number;
  /** When false the payload only carries availability, never the type or note. */
  detailed: boolean;
  types: Pick<DayType, 'id' | 'name' | 'color'>[];
  entries: Pick<Entry, 'typeId' | 'start' | 'end' | 'status' | 'note'>[];
}

export interface TeamMember {
  id: string;
  name: string;
  color: string;
  plan: SharedPlan;
  importedAt: number;
}

export interface PlanYearRange {
  year: number;
  start: ISODate;
  end: ISODate;
  label: string;
}
