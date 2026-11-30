import { isValidISO, makeISO } from '../domain/date';
import type { Holiday, HolidayCopyRule, ISODate } from '../domain/types';

export type HolidayRule =
  | { kind: 'fixed'; month: number; day: number; name: string }
  /** Offset in days from Easter Sunday: -2 Good Friday, +1 Easter Monday, +39 Ascension. */
  | { kind: 'easter'; offset: number; name: string }
  /** `nth` 1-5 from the start of the month, or -1 for the last. */
  | { kind: 'nthWeekday'; month: number; weekday: number; nth: number; name: string };

export interface RegionProfile {
  code: string;
  name: string;
  /** Default working week, 0 = Sunday. */
  workingWeek: number[];
  note?: string;
  rules: HolidayRule[];
}

/** Anonymous Gregorian algorithm. */
export function easterSunday(year: number): ISODate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return makeISO(year, month, day);
}

const MON = 1;
const THU = 4;

export const REGION_PROFILES: RegionProfile[] = [
  {
    code: 'NONE',
    name: 'Weekends only (no public holidays)',
    workingWeek: [1, 2, 3, 4, 5],
    note: 'Saturdays and Sundays are non-working days. Choose a region to load public holidays.',
    rules: [],
  },
  {
    code: 'DE',
    name: 'Germany (nationwide)',
    workingWeek: [1, 2, 3, 4, 5],
    note: 'State-specific days such as Corpus Christi or Reformation Day must be added manually.',
    rules: [
      { kind: 'fixed', month: 1, day: 1, name: "New Year's Day (Neujahr)" },
      { kind: 'easter', offset: -2, name: 'Good Friday (Karfreitag)' },
      { kind: 'easter', offset: 1, name: 'Easter Monday (Ostermontag)' },
      { kind: 'fixed', month: 5, day: 1, name: 'Labour Day (Tag der Arbeit / Maifeiertag)' },
      { kind: 'easter', offset: 39, name: 'Ascension Day (Christi Himmelfahrt)' },
      { kind: 'easter', offset: 50, name: 'Whit Monday (Pfingstmontag)' },
      { kind: 'fixed', month: 10, day: 3, name: 'Day of German Unity (Tag der Deutschen Einheit)' },
      { kind: 'fixed', month: 12, day: 25, name: 'Christmas Day (1. Weihnachtstag)' },
      { kind: 'fixed', month: 12, day: 26, name: 'Second Day of Christmas (2. Weihnachtstag)' },
    ],
  },
  {
    code: 'GB',
    name: 'United Kingdom (England & Wales)',
    workingWeek: [1, 2, 3, 4, 5],
    note: 'Substitute bank holidays for weekend dates are not generated automatically.',
    rules: [
      { kind: 'fixed', month: 1, day: 1, name: "New Year's Day" },
      { kind: 'easter', offset: -2, name: 'Good Friday' },
      { kind: 'easter', offset: 1, name: 'Easter Monday' },
      { kind: 'nthWeekday', month: 5, weekday: MON, nth: 1, name: 'Early May bank holiday' },
      { kind: 'nthWeekday', month: 5, weekday: MON, nth: -1, name: 'Spring bank holiday' },
      { kind: 'nthWeekday', month: 8, weekday: MON, nth: -1, name: 'Summer bank holiday' },
      { kind: 'fixed', month: 12, day: 25, name: 'Christmas Day' },
      { kind: 'fixed', month: 12, day: 26, name: 'Boxing Day' },
    ],
  },
  {
    code: 'US',
    name: 'United States (federal)',
    workingWeek: [1, 2, 3, 4, 5],
    note: 'Observed dates for holidays falling on a weekend are not generated automatically.',
    rules: [
      { kind: 'fixed', month: 1, day: 1, name: "New Year's Day" },
      { kind: 'nthWeekday', month: 1, weekday: MON, nth: 3, name: 'Martin Luther King Jr. Day' },
      { kind: 'nthWeekday', month: 2, weekday: MON, nth: 3, name: "Washington's Birthday" },
      { kind: 'nthWeekday', month: 5, weekday: MON, nth: -1, name: 'Memorial Day' },
      { kind: 'fixed', month: 6, day: 19, name: 'Juneteenth' },
      { kind: 'fixed', month: 7, day: 4, name: 'Independence Day' },
      { kind: 'nthWeekday', month: 9, weekday: MON, nth: 1, name: 'Labor Day' },
      { kind: 'nthWeekday', month: 10, weekday: MON, nth: 2, name: 'Columbus Day' },
      { kind: 'fixed', month: 11, day: 11, name: 'Veterans Day' },
      { kind: 'nthWeekday', month: 11, weekday: THU, nth: 4, name: 'Thanksgiving Day' },
      { kind: 'fixed', month: 12, day: 25, name: 'Christmas Day' },
    ],
  },
  {
    code: 'IN',
    name: 'India (national)',
    workingWeek: [1, 2, 3, 4, 5],
    note: 'Lunar and regional festivals (Diwali, Holi, Eid, Pongal) change yearly — add them manually.',
    rules: [
      { kind: 'fixed', month: 1, day: 26, name: 'Republic Day' },
      { kind: 'fixed', month: 8, day: 15, name: 'Independence Day' },
      { kind: 'fixed', month: 10, day: 2, name: 'Gandhi Jayanti' },
    ],
  },
  {
    code: 'NL',
    name: 'Netherlands',
    workingWeek: [1, 2, 3, 4, 5],
    rules: [
      { kind: 'fixed', month: 1, day: 1, name: 'Nieuwjaarsdag' },
      { kind: 'easter', offset: -2, name: 'Goede Vrijdag' },
      { kind: 'easter', offset: 1, name: 'Tweede Paasdag' },
      { kind: 'fixed', month: 4, day: 27, name: 'Koningsdag' },
      { kind: 'fixed', month: 5, day: 5, name: 'Bevrijdingsdag' },
      { kind: 'easter', offset: 39, name: 'Hemelvaartsdag' },
      { kind: 'easter', offset: 50, name: 'Tweede Pinksterdag' },
      { kind: 'fixed', month: 12, day: 25, name: 'Eerste Kerstdag' },
      { kind: 'fixed', month: 12, day: 26, name: 'Tweede Kerstdag' },
    ],
  },
  {
    code: 'ES',
    name: 'Spain (national)',
    workingWeek: [1, 2, 3, 4, 5],
    rules: [
      { kind: 'fixed', month: 1, day: 1, name: 'Año Nuevo' },
      { kind: 'fixed', month: 1, day: 6, name: 'Epifanía del Señor' },
      { kind: 'easter', offset: -2, name: 'Viernes Santo' },
      { kind: 'fixed', month: 5, day: 1, name: 'Fiesta del Trabajo' },
      { kind: 'fixed', month: 8, day: 15, name: 'Asunción de la Virgen' },
      { kind: 'fixed', month: 10, day: 12, name: 'Fiesta Nacional de España' },
      { kind: 'fixed', month: 11, day: 1, name: 'Todos los Santos' },
      { kind: 'fixed', month: 12, day: 6, name: 'Día de la Constitución' },
      { kind: 'fixed', month: 12, day: 8, name: 'Inmaculada Concepción' },
      { kind: 'fixed', month: 12, day: 25, name: 'Navidad' },
    ],
  },
  {
    code: 'IT',
    name: 'Italy',
    workingWeek: [1, 2, 3, 4, 5],
    rules: [
      { kind: 'fixed', month: 1, day: 1, name: "New Year's Day (Capodanno)" },
      { kind: 'fixed', month: 1, day: 6, name: 'Epiphany (Epifania)' },
      { kind: 'easter', offset: 0, name: 'Easter Sunday (Pasqua)' },
      { kind: 'easter', offset: 1, name: 'Easter Monday (Pasquetta)' },
      { kind: 'fixed', month: 4, day: 25, name: 'Liberation Day (Festa della Liberazione)' },
      { kind: 'fixed', month: 5, day: 1, name: 'Labour Day (Festa dei Lavoratori)' },
      { kind: 'fixed', month: 6, day: 2, name: 'Republic Day (Festa della Repubblica)' },
      { kind: 'fixed', month: 8, day: 15, name: 'Assumption Day (Assunzione / Ferragosto)' },
      { kind: 'fixed', month: 10, day: 4, name: 'Feast of St. Francis of Assisi' },
      { kind: 'fixed', month: 11, day: 1, name: "All Saints' Day (Ognissanti)" },
      { kind: 'fixed', month: 12, day: 8, name: 'Feast of the Immaculate Conception (Immacolata Concezione)' },
      { kind: 'fixed', month: 12, day: 25, name: 'Christmas Day (Natale)' },
      { kind: 'fixed', month: 12, day: 26, name: "St. Stephen's Day (Santo Stefano)" },
    ],
  },
  {
    code: 'AE',
    name: 'United Arab Emirates (fixed days)',
    workingWeek: [1, 2, 3, 4],
    note: 'Islamic calendar holidays move every year — add Eid and Islamic New Year manually.',
    rules: [
      { kind: 'fixed', month: 1, day: 1, name: "New Year's Day" },
      { kind: 'fixed', month: 12, day: 2, name: 'National Day' },
      { kind: 'fixed', month: 12, day: 3, name: 'National Day Holiday' },
    ],
  },
];

export function getProfile(code: string): RegionProfile {
  return REGION_PROFILES.find((profile) => profile.code === code) ?? REGION_PROFILES[0];
}

function nthWeekdayOf(year: number, month: number, weekday: number, nth: number): ISODate {
  if (nth > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1));
    const shift = (weekday - first.getUTCDay() + 7) % 7;
    return makeISO(year, month, 1 + shift + (nth - 1) * 7);
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = new Date(Date.UTC(year, month - 1, lastDay));
  const shift = (last.getUTCDay() - weekday + 7) % 7;
  return makeISO(year, month, lastDay - shift);
}

export interface GeneratedHoliday {
  date: ISODate;
  name: string;
}

export function withRegionHolidayDefaults(regionCode: string, startYear: number, endYear: number, holidays: Holiday[]): Holiday[] {
  if (regionCode === 'NONE') return holidays;
  const result = [...holidays];
  const known = new Set(holidays.map((holiday) => holiday.id));
  for (let year = startYear; year <= endYear; year++) {
    for (const holiday of holidaysForYear(regionCode, year)) {
      const id = `region:${regionCode}:${holiday.date}`;
      if (!known.has(id)) {
        result.push({ ...holiday, id, source: 'region', regionCode, hidden: false });
        known.add(id);
      }
    }
  }
  return result;
}

export function withRecurringHolidayDefaults(regionCode: string, startYear: number, endYear: number, holidays: Holiday[], rules: HolidayCopyRule[]): Holiday[] {
  const result = [...holidays];
  const knownIds = new Set(holidays.map((holiday) => holiday.id));
  const knownOccurrences = new Set(holidays.filter((holiday) => holiday.recurrenceId && holiday.recurrenceYear !== undefined)
    .map((holiday) => JSON.stringify([holiday.recurrenceId, holiday.recurrenceYear])));
  const knownDates = new Set(holidays.map((holiday) => JSON.stringify([holiday.regionCode, holiday.date, holiday.name])));
  for (const rule of rules) {
    if (rule.regionCode && rule.regionCode !== regionCode) continue;
    for (let year = Math.max(startYear, rule.startYear); year <= endYear; year++) {
      const date = `${String(year).padStart(4, '0')}-${rule.monthDay}`;
      const id = `recurring:${encodeURIComponent(rule.id)}:${year}`;
      const key = JSON.stringify([rule.regionCode, date, rule.name]);
      const occurrence = JSON.stringify([rule.id, year]);
      if (!isValidISO(date) || rule.excludedYears.includes(year) || knownIds.has(id) || knownOccurrences.has(occurrence) || knownDates.has(key)) continue;
      result.push({ id, date, name: rule.name, source: 'custom', regionCode: rule.regionCode, hidden: false, optional: rule.optional, selected: false, recurrenceId: rule.id, recurrenceYear: year });
      knownIds.add(id);
      knownOccurrences.add(occurrence);
      knownDates.add(key);
    }
  }
  return result;
}

/** Resolve a region profile into concrete dates for one calendar year. */
export function holidaysForYear(code: string, year: number): GeneratedHoliday[] {
  const profile = getProfile(code);
  const easter = easterSunday(year);
  const easterTime = Date.UTC(
    Number(easter.slice(0, 4)),
    Number(easter.slice(5, 7)) - 1,
    Number(easter.slice(8, 10)),
  );

  return profile.rules
    .map((rule) => {
      switch (rule.kind) {
        case 'fixed':
          return { date: makeISO(year, rule.month, rule.day), name: rule.name };
        case 'easter': {
          const date = new Date(easterTime + rule.offset * 86_400_000);
          return {
            date: makeISO(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()),
            name: rule.name,
          };
        }
        case 'nthWeekday':
          return { date: nthWeekdayOf(year, rule.month, rule.weekday, rule.nth), name: rule.name };
      }
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
