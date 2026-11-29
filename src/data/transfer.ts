import { z } from 'zod';
import { validateBackup } from './backupValidation';
import {
  ENTRY_CSV_HEADER, HOLIDAY_CSV_HEADER, entriesToCsv, holidaysToCsv,
  normaliseCsvColumn, parseCsv, parseEntriesCsv, parseHolidaysCsv, toCsv,
} from './csv';
import type { BackupFile } from './repository';
import type { DayType, Entry, Holiday } from '../domain/types';

export type TransferKind = 'backup' | 'holidays' | 'entries';
export type DataFormat = 'yaml' | 'json' | 'csv' | 'xml';
type Row = Record<string, string | number | boolean>;
export type TransferDocument = BackupFile | { entries: Row[] } | { holidays: Row[] };
export interface ReportSection { title: string; rows: string[] }

export const DATA_FORMATS: DataFormat[] = ['csv', 'json', 'yaml', 'xml'];
export const FORMAT_MIME: Record<DataFormat, string> = {
  yaml: 'application/yaml', json: 'application/json', csv: 'text/csv', xml: 'application/xml',
};
export const FORMAT_ACCEPT: Record<DataFormat, string> = {
  yaml: '.yaml,.yml', json: '.json', csv: '.csv', xml: '.xml',
};
const backupLists = ['dayTypes', 'entries', 'holidays', 'balances'] as const;
const rowSchema = z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])));

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a data object.');
  return value as Record<string, unknown>;
}

function rowsFromCsv(text: string): Row[] {
  const table = parseCsv(text.replace(/^\uFEFF/, ''));
  if (table[0]?.[0] === '# website' && table[0].length === 2) table.shift();
  const [header, ...rows] = table;
  if (!header) throw new Error('The file is empty.');
  const websiteIndex = header.findIndex((name) => normaliseCsvColumn(name) === 'website');
  return rows
    .filter((row) => websiteIndex < 0 || !row[websiteIndex] || row.some((value, index) => index !== websiteIndex && value.trim()))
    .map((row) => Object.fromEntries(header.flatMap((name, index) =>
      index === websiteIndex ? [] : [[normaliseCsvColumn(name), row[index] ?? '']],
    )));
}

export function entriesDocument(entries: Entry[], types: DayType[], daysOf: (entry: Entry) => number): TransferDocument {
  return { entries: rowsFromCsv(entriesToCsv(entries, types, daysOf)) };
}

export function holidaysDocument(holidays: Holiday[]): TransferDocument {
  return { holidays: rowsFromCsv(holidaysToCsv(holidays)) };
}

function dataRows(value: unknown, kind: 'entries' | 'holidays'): Row[] {
  const result = rowSchema.safeParse(object(value)[kind]);
  if (!result.success) throw new Error(`Expected a "${kind}" array of records with text, number or boolean fields.`);
  return result.data;
}

function rowsToCsv(rows: Row[], kind: 'entries' | 'holidays', websiteUrl?: string): string {
  const header = kind === 'entries' ? ENTRY_CSV_HEADER : HOLIDAY_CSV_HEADER;
  const data = rows.map((row) => header.map((name) => String(row[name] ?? '')));
  if (!websiteUrl) return toCsv([header, ...data]);
  return toCsv([
    [...header, 'website'],
    ...(data.length ? data : [header.map(() => '')]).map((row) => [...row, websiteUrl]),
  ]);
}

const backupCsvHeader = ['section', 'record', 'path', 'type', 'value'];
const backupSections = ['metadata', 'settings', ...backupLists];

function pointerSegment(value: string): string {
  return value.replace(/~/g, '~0').replace(/\//g, '~1');
}

function writeBackupCsvValue(rows: string[][], section: string, record: string, path: string, value: unknown): void {
  if (value === null) {
    rows.push([section, record, path, 'null', '']);
  } else if (Array.isArray(value)) {
    rows.push([section, record, path, 'array', '']);
    value.forEach((item, index) => writeBackupCsvValue(rows, section, record, `${path}/${index}`, item));
  } else if (typeof value === 'object') {
    rows.push([section, record, path, 'object', '']);
    for (const [key, item] of Object.entries(object(value))) {
      if (item !== undefined) writeBackupCsvValue(rows, section, record, `${path}/${pointerSegment(key)}`, item);
    }
  } else if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
    rows.push([section, record, path, typeof value, String(value)]);
  } else {
    throw new Error('The backup contains an unsupported value.');
  }
}

function backupToCsv(value: unknown): string {
  const { settings, dayTypes, entries, holidays, balances, ...metadata } = validateBackup(value);
  const lists = { dayTypes, entries, holidays, balances };
  const rows: string[][] = [backupCsvHeader];
  writeBackupCsvValue(rows, 'metadata', '', '', metadata);
  writeBackupCsvValue(rows, 'settings', '', '', settings);
  for (const section of backupLists) {
    rows.push([section, '', '', 'array', '']);
    lists[section].forEach((item, index) => writeBackupCsvValue(rows, section, String(index), '', item));
  }
  return toCsv(rows);
}

function legacyBackupFromCsv(rows: string[][]): BackupFile {
  const sections = new Map<string, unknown>();
  for (const [section, data, ...extra] of rows) {
    if (!backupSections.includes(section) || sections.has(section) || extra.length) {
      throw new Error(`Invalid or duplicate backup CSV section: ${section}`);
    }
    sections.set(section, JSON.parse(data));
  }
  if (backupSections.some((section) => !sections.has(section))) throw new Error('Backup CSV is missing a section.');
  return validateBackup({
    ...object(sections.get('metadata')),
    ...Object.fromEntries(backupSections.slice(1).map((section) => [section, sections.get(section)])),
  });
}

type BackupCsvRow = { path: string; type: string; value: string };

function readBackupCsvValue(rows: BackupCsvRow[]): unknown {
  const nodes = new Map<string, unknown>();
  const arrays: unknown[][] = [];
  for (const row of [...rows].sort((first, second) => first.path.split('/').length - second.path.split('/').length)) {
    if ((row.path && !row.path.startsWith('/')) || /~(?![01])/.test(row.path) || nodes.has(row.path)) {
      throw new Error('Invalid or duplicate backup CSV path.');
    }
    let value: unknown;
    switch (row.type) {
      case 'object':
        if (row.value) throw new Error('Invalid backup CSV object.');
        value = {};
        break;
      case 'array':
        if (row.value) throw new Error('Invalid backup CSV array.');
        value = [];
        arrays.push(value as unknown[]);
        break;
      case 'null':
        if (row.value) throw new Error('Invalid backup CSV null.');
        value = null;
        break;
      case 'string':
        value = row.value;
        break;
      case 'boolean':
        if (row.value !== 'true' && row.value !== 'false') throw new Error('Invalid backup CSV boolean.');
        value = row.value === 'true';
        break;
      case 'number':
        if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(row.value) || !Number.isFinite(Number(row.value))) {
          throw new Error('Invalid backup CSV number.');
        }
        value = Number(row.value);
        break;
      default:
        throw new Error('Invalid backup CSV value type.');
    }
    if (row.path) {
      const separator = row.path.lastIndexOf('/');
      const parent = nodes.get(row.path.slice(0, separator));
      const key = row.path.slice(separator + 1).replace(/~1/g, '/').replace(/~0/g, '~');
      if (!parent || typeof parent !== 'object') throw new Error('Invalid backup CSV parent path.');
      if (Array.isArray(parent) && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) > 100000)) {
        throw new Error('Invalid backup CSV array index.');
      }
      Object.defineProperty(parent, key, { value, writable: true, enumerable: true, configurable: true });
    }
    nodes.set(row.path, value);
  }
  if (!nodes.has('')) throw new Error('Backup CSV is missing a record root.');
  for (const array of arrays) {
    for (let index = 0; index < array.length; index++) {
      if (!Object.prototype.hasOwnProperty.call(array, index)) throw new Error('Backup CSV array has missing items.');
    }
  }
  return nodes.get('');
}

function backupFromCsv(text: string): BackupFile {
  const [header, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  if (header?.join(',') === 'section,data') return legacyBackupFromCsv(rows);
  if (header?.join(',') !== backupCsvHeader.join(',')) throw new Error('Invalid backup CSV columns.');
  const sections = new Map<string, Map<string, BackupCsvRow[]>>();
  for (const row of rows) {
    if (row.length !== backupCsvHeader.length) throw new Error('Invalid backup CSV row.');
    const [section, record, path, type, value] = row;
    if (!backupSections.includes(section)) throw new Error(`Invalid backup CSV section: ${section}`);
    if ((section === 'metadata' || section === 'settings') && record) throw new Error('Invalid backup CSV record.');
    if (record && (!/^(0|[1-9]\d*)$/.test(record) || Number(record) > 100000)) throw new Error('Invalid backup CSV record.');
    const records = sections.get(section) ?? new Map<string, BackupCsvRow[]>();
    const values = records.get(record) ?? [];
    values.push({ path, type, value });
    records.set(record, values);
    sections.set(section, records);
  }
  if (backupSections.some((section) => !sections.has(section))) throw new Error('Backup CSV is missing a section.');
  const metadata = object(readBackupCsvValue(sections.get('metadata')?.get('') ?? []));
  const settings = readBackupCsvValue(sections.get('settings')?.get('') ?? []);
  const lists = Object.fromEntries(backupLists.map((section) => {
    const records = sections.get(section) as Map<string, BackupCsvRow[]>;
    const root = readBackupCsvValue(records.get('') ?? []);
    if (!Array.isArray(root) || root.length) throw new Error('Invalid backup CSV section root.');
    const indexes = [...records.keys()].filter(Boolean).map(Number).sort((first, second) => first - second);
    if (indexes.some((index, position) => index !== position)) throw new Error('Backup CSV is missing a record.');
    return [section, indexes.map((index) => readBackupCsvValue(records.get(String(index)) as BackupCsvRow[]))];
  }));
  return validateBackup({ ...metadata, settings, ...lists });
}

// Explicit XML types preserve single-item arrays, empty strings, numeric-looking IDs and label names.
function xmlNode(value: unknown): Record<string, unknown> {
  if (value === null) return { '@_type': 'null' };
  if (Array.isArray(value)) return { '@_type': 'array', item: value.map(xmlNode) };
  if (typeof value === 'object') {
    return {
      '@_type': 'object',
      field: Object.entries(object(value))
        .filter(([, item]) => item !== undefined)
        .map(([name, item]) => ({ '@_name': name, ...xmlNode(item) })),
    };
  }
  if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
    return { '@_type': typeof value, '#text': String(value) };
  }
  throw new Error('The export contains an unsupported value.');
}

function fromXmlNode(value: unknown): unknown {
  const node = object(value);
  const text = node['#text'] ?? '';
  switch (node['@_type']) {
    case 'null': return null;
    case 'string':
      if (typeof text === 'string') return text;
      break;
    case 'boolean':
      if (text === 'true' || text === 'false') return text === 'true';
      break;
    case 'number':
      if (typeof text === 'string' && text.trim() && Number.isFinite(Number(text))) return Number(text);
      break;
    case 'array': {
      const items = node.item ?? [];
      if (Array.isArray(items)) return items.map(fromXmlNode);
      break;
    }
    case 'object': {
      const fields = node.field ?? [];
      if (!Array.isArray(fields)) break;
      const pairs = fields.map((field) => {
        const name = object(field)['@_name'];
        if (typeof name !== 'string') throw new Error('XML field is missing its name.');
        return [name, fromXmlNode(field)] as const;
      });
      if (new Set(pairs.map(([name]) => name)).size !== pairs.length) throw new Error('Duplicate XML field name.');
      return Object.fromEntries(pairs);
    }
  }
  throw new Error('Invalid typed XML value.');
}

export async function encodeTransfer(
  kind: TransferKind, format: DataFormat, value: TransferDocument, websiteUrl?: string,
): Promise<string> {
  const document = websiteUrl ? { ...value, website: websiteUrl } : value;
  if (format === 'csv') {
    if (kind === 'backup') return backupToCsv(document);
    return rowsToCsv(dataRows(document, kind), kind, websiteUrl);
  }
  if (format === 'yaml') {
    const { stringify } = await import('yaml');
    return stringify(document, { lineWidth: 0 });
  }
  if (format === 'xml') {
    const { XMLBuilder } = await import('fast-xml-parser');
    // XML normalizes literal carriage returns; character references retain the original text.
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      new XMLBuilder({ ignoreAttributes: false, format: true }).build({ planner: xmlNode(document) }).replace(/\r/g, '&#13;');
  }
  return JSON.stringify(document, null, 2);
}

export async function decodeTransfer(kind: TransferKind, format: DataFormat, text: string): Promise<TransferDocument> {
  text = text.replace(/^\uFEFF/, '');
  let value: unknown;
  if (format === 'csv') {
    // Retain the established CSV headers and optional-column behavior.
    if (kind === 'backup') return backupFromCsv(text);
    return kind === 'entries' ? { entries: rowsFromCsv(text) } : { holidays: rowsFromCsv(text) };
  } else if (format === 'yaml') {
    const { parseDocument } = await import('yaml');
    const document = parseDocument(text, { schema: 'core', uniqueKeys: true });
    if (document.errors.length || document.warnings.length) {
      throw new Error(`Invalid YAML: ${(document.errors[0] ?? document.warnings[0]).message}`);
    }
    value = document.toJS({ maxAliasCount: 100 });
  } else if (format === 'xml') {
    const { XMLParser, XMLValidator } = await import('fast-xml-parser');
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('XML document types and entity declarations are not supported.');
    const valid = XMLValidator.validate(text);
    if (valid !== true) throw new Error(`Invalid XML: ${valid.err.msg}`);
    const parsed: unknown = new XMLParser({
      ignoreAttributes: false, parseTagValue: false, parseAttributeValue: false, trimValues: false,
      htmlEntities: true,
      isArray: (name) => name === 'field' || name === 'item',
    }).parse(text);
    value = fromXmlNode(object(parsed).planner);
  } else {
    value = JSON.parse(text);
  }
  if (kind === 'backup') return validateBackup(value);
  const rows = dataRows(value, kind);
  return kind === 'entries' ? { entries: rows } : { holidays: rows };
}

export function entryDrafts(value: TransferDocument, types: DayType[]) {
  return parseEntriesCsv(rowsToCsv(dataRows(value, 'entries'), 'entries'), types);
}

export function holidayDrafts(value: TransferDocument) {
  return parseHolidaysCsv(rowsToCsv(dataRows(value, 'holidays'), 'holidays'));
}

export type ImportReview = (
  | { kind: 'backup'; data: BackupFile }
  | { kind: 'entries'; data: ReturnType<typeof entryDrafts>['rows'] }
  | { kind: 'holidays'; data: ReturnType<typeof holidayDrafts>['rows'] }
) & {
  summary: { label: string; count: number }[];
  skipped: number;
  issues: string[];
};

/** Parse and validate for review without writing to the planner. */
export async function prepareImport(
  kind: TransferKind, format: DataFormat, text: string, types: DayType[],
): Promise<ImportReview> {
  const document = await decodeTransfer(kind, format, text);
  if (kind === 'backup') {
    if (!('app' in document)) throw new Error('Select a full backup file.');
    return {
      kind, data: document, skipped: 0, issues: [],
      summary: [
        { label: 'Settings', count: 1 },
        { label: 'Categories', count: document.dayTypes.length },
        { label: 'Balances', count: document.balances.length },
        { label: 'Holidays', count: document.holidays.length },
        { label: 'Entries', count: document.entries.length },
      ],
    };
  }
  if (kind === 'entries') {
    const result = entryDrafts(document, types);
    if (!result.rows.length) throw new Error(result.errors[0] ?? 'No entries found in this file.');
    return {
      kind, data: result.rows, skipped: result.skipped, issues: result.errors,
      summary: [{ label: 'Entries', count: result.rows.length }],
    };
  }
  const result = holidayDrafts(document);
  if (!result.rows.length) throw new Error(result.errors[0] ?? 'No holidays found in this file.');
  return {
    kind, data: result.rows, skipped: result.skipped, issues: result.errors,
    summary: [{ label: 'Holidays', count: result.rows.length }],
  };
}

function describeRecord(value: object): string {
  return Object.entries(value).map(([key, item]) => {
    const label = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
    const text = typeof item === 'object' ? JSON.stringify(item) : String(item);
    return `${label}: ${text}`;
  }).join('\n');
}

export function transferReport(kind: TransferKind, value: TransferDocument): ReportSection[] {
  if (kind !== 'backup') {
    return [{ title: kind === 'entries' ? 'Entries' : 'Holidays', rows: dataRows(value, kind).map(describeRecord) }];
  }
  const backup = validateBackup(value);
  return [
    { title: 'Settings', rows: [describeRecord(backup.settings)] },
    { title: 'Categories', rows: backup.dayTypes.map(describeRecord) },
    { title: 'Balances', rows: backup.balances.map(describeRecord) },
    { title: 'Holidays', rows: backup.holidays.map(describeRecord) },
    { title: 'Entries', rows: backup.entries.map(describeRecord) },
  ];
}
