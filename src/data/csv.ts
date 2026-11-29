import { isValidISO } from '../domain/date';
import type { DayType, Entry, Holiday, ISODate } from '../domain/types';
import type { EntryDraft } from './repository';

function escapeCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((row) => row.map((cell) => escapeCell(String(cell))).join(',')).join('\r\n');
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (quoted) throw new Error('Invalid CSV: an unclosed quoted field was found.');
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows.filter((entry) => entry.some((value) => value.trim() !== ''));
}

export const ENTRY_CSV_HEADER = [
  'start',
  'end',
  'type',
  'status',
  'half_day_start',
  'half_day_end',
  'working_days',
  'destination',
  'note',
];

export function entriesToCsv(
  entries: Entry[],
  types: DayType[],
  daysOf: (entry: Entry) => number,
): string {
  const typeById = new Map(types.map((type) => [type.id, type]));
  return toCsv([
    ENTRY_CSV_HEADER,
    ...entries.map((entry) => [
      entry.start,
      entry.end,
      typeById.get(entry.typeId)?.name ?? entry.typeId,
      entry.status,
      entry.halfDayStart ? 'yes' : 'no',
      entry.halfDayEnd ? 'yes' : 'no',
      daysOf(entry),
      entry.destination,
      entry.note,
    ]),
  ]);
}

export function holidaysToCsv(holidays: Holiday[]): string {
  return toCsv([
    HOLIDAY_CSV_HEADER,
    ...holidays.map((holiday) => [
      holiday.date,
      holiday.name,
      holiday.source,
      holiday.hidden ? 'yes' : 'no',
      holiday.optional ? 'yes' : 'no',
      holiday.selected ? 'yes' : 'no',
    ]),
  ]);
}

export const HOLIDAY_CSV_HEADER = ['date', 'name', 'source', 'hidden', 'optional', 'selected'];

interface ColumnIndex {
  [key: string]: number;
}

export function normaliseCsvColumn(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '_');
}

function headerIndex(header: string[]): ColumnIndex {
  const index: ColumnIndex = {};
  header.forEach((name, position) => {
    index[normaliseCsvColumn(name)] = position;
  });
  return index;
}

export interface ImportResult<T> {
  rows: T[];
  skipped: number;
  errors: string[];
}

export function parseEntriesCsv(text: string, types: DayType[]): ImportResult<EntryDraft> {
  const table = parseCsv(text);
  const result: ImportResult<EntryDraft> = { rows: [], skipped: 0, errors: [] };
  if (table.length < 2) {
    result.errors.push('The file has no data rows.');
    return result;
  }

  const index = headerIndex(table[0]);
  if (index.start === undefined || index.end === undefined) {
    result.errors.push('A `start` and an `end` column are required.');
    return result;
  }
  const typeByName = new Map(types.map((type) => [type.name.toLowerCase(), type]));
  const typeById = new Map(types.map((type) => [type.id.toLowerCase(), type]));

  for (const row of table.slice(1)) {
    const start = (row[index.start] ?? '').trim();
    const end = (row[index.end] ?? '').trim() || start;
    if (!isValidISO(start) || !isValidISO(end) || end < start) {
      result.skipped++;
      result.errors.push(`Skipped row with invalid dates: ${start || '(empty)'} – ${end || '(empty)'}`);
      continue;
    }
    const rawType = (row[index.type ?? -1] ?? '').trim().toLowerCase();
    const type = rawType ? typeByName.get(rawType) ?? typeById.get(rawType) : types[0];
    const rawStatus = (row[index.status ?? -1] ?? '').trim().toLowerCase();
    if (!type || (rawStatus && rawStatus !== 'tentative' && rawStatus !== 'confirmed')) {
      result.skipped++;
      result.errors.push(`Skipped row with an unknown category or status: ${rawType || '(empty)'}, ${rawStatus || '(empty)'}`);
      continue;
    }
    const status = rawStatus === 'tentative' ? 'tentative' : 'confirmed';
    result.rows.push({
      typeId: type.id,
      start,
      end,
      status,
      halfDayStart: isYes(row[index.half_day_start ?? -1]),
      halfDayEnd: isYes(row[index.half_day_end ?? -1]),
      destination: (row[index.destination ?? -1] ?? '').trim(),
      note: (row[index.note ?? -1] ?? '').trim(),
    });
  }
  return result;
}

export function parseHolidaysCsv(
  text: string,
): ImportResult<{ date: ISODate; name: string; optional: boolean; selected: boolean }> {
  const table = parseCsv(text);
  const result: ImportResult<{ date: ISODate; name: string; optional: boolean; selected: boolean }> = {
    rows: [],
    skipped: 0,
    errors: [],
  };
  if (table.length < 2) {
    result.errors.push('The file has no data rows.');
    return result;
  }
  const index = headerIndex(table[0]);
  if (index.date === undefined) {
    result.errors.push('A `date` column is required.');
    return result;
  }
  for (const row of table.slice(1)) {
    const date = (row[index.date] ?? '').trim();
    const name = (row[index.name ?? -1] ?? '').trim() || 'Public holiday';
    if (!isValidISO(date)) {
      result.skipped++;
      result.errors.push(`Skipped row with an invalid date: ${date || '(empty)'}`);
      continue;
    }
    result.rows.push({
      date,
      name,
      optional: isYes(row[index.optional ?? -1]),
      selected: isYes(row[index.selected ?? -1]),
    });
  }
  return result;
}

function isYes(value: string | undefined): boolean {
  const normalised = (value ?? '').trim().toLowerCase();
  return normalised === 'yes' || normalised === 'true' || normalised === '1';
}
