import { z } from 'zod';
import { isValidISO } from '../domain/date';
import type { BackupFile } from './repository';

const date = z.string().refine(isValidISO, 'Expected a valid YYYY-MM-DD date');
const id = z.string().min(1);
const colors = z.record(z.string(), z.string());
const dayType = z.object({
  id, name: z.string(), color: z.string(),
  leaveLabel: z.string().optional(),
  leaveLabelColors: colors.optional(),
  festivalOnly: z.boolean().optional(),
  bridgeRule: z.enum(['strict', 'flexible', 'ignore']).optional(),
  countsAgainstBalance: z.boolean(),
  away: z.boolean(), builtIn: z.boolean(), order: z.number(),
}).passthrough();
const entry = z.object({
  id, typeId: id, festivalHolidayId: id.optional(),
  start: date, end: date,
  halfDayStart: z.boolean(), halfDayEnd: z.boolean(),
  status: z.enum(['tentative', 'confirmed']),
  note: z.string(), destination: z.string(),
  createdAt: z.number(), updatedAt: z.number(),
}).passthrough().refine((value) => value.start <= value.end, 'Entry end precedes its start');
const holiday = z.object({
  id, date, name: z.string(), source: z.enum(['region', 'custom']),
  regionCode: z.string(), hidden: z.boolean(),
  optional: z.boolean().optional(), selected: z.boolean().optional(),
  edited: z.boolean().optional(),
  recurrenceId: id.optional(), recurrenceYear: z.number().int().min(1).max(9999).optional(),
}).passthrough();
const balance = z.object({
  id, year: z.number().int(), typeId: id, entitlement: z.number(), carryOver: z.number(),
  entitlementOverride: z.boolean().optional(),
}).passthrough();
const settings = z.object({
  id: z.literal('settings'), regionCode: z.string(),
  displayName: z.string().max(80).optional(),
  workingWeek: z.array(z.number().int().min(0).max(6)),
  weekOffRules: z.array(z.object({
    weekday: z.number().int().min(0).max(6),
    weeks: z.array(z.number().int().min(1).max(5)).min(1),
  }).passthrough()).optional(),
  firstDayOfWeek: z.number().int().min(0).max(6),
  dateFormat: z.enum(['iso', 'dmy', 'mdy', 'long']),
  planYearStartMonth: z.number().int().min(1).max(12),
  countTentativeAgainstBalance: z.boolean(),
  theme: z.enum(['light', 'dark', 'system']),
  leaveLabelColors: colors.optional(),
  deletedDefaultTypeIds: z.array(z.string()).optional(),
  holidayCopyRules: z.array(z.object({
    id, name: z.string().min(1), regionCode: z.string(), monthDay: z.string().refine((value) => isValidISO(`2000-${value}`), 'Expected a valid month and day'),
    optional: z.boolean(), startYear: z.number().int().min(1).max(9999), excludedYears: z.array(z.number().int().min(1).max(9999)),
  }).passthrough()).optional(),
  maxLeaveDaysPerSuggestion: z.number().min(0).default(4),
  balanceCarryStartYear: z.number().int().min(1).max(9998).optional(),
  onboarded: z.boolean(),
}).passthrough();
const schema = z.object({
  app: z.enum(['my-planner', 'annual-planner']),
  version: z.literal(1), exportedAt: z.string(),
  settings, dayTypes: z.array(dayType), entries: z.array(entry),
  holidays: z.array(holiday), balances: z.array(balance),
}).passthrough();

export function validateBackup(value: unknown): BackupFile {
  if (!value || typeof value !== 'object' || !('app' in value) ||
      (value.app !== 'my-planner' && value.app !== 'annual-planner')) {
    throw new Error('Not a My Planner backup file.');
  }
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`Invalid backup at ${issue.path.join('.') || 'root'}: ${issue.message}`);
  }
  const backup = result.data;
  for (const rows of [backup.dayTypes, backup.entries, backup.holidays, backup.balances]) {
    if (new Set(rows.map((row) => row.id)).size !== rows.length) {
      throw new Error('Invalid backup: duplicate record IDs.');
    }
  }
  const typeIds = new Set(backup.dayTypes.map((type) => type.id));
  if ([...backup.entries, ...backup.balances].some((row) => !typeIds.has(row.typeId))) {
    throw new Error('Invalid backup: an entry or balance references a missing category.');
  }
  return backup;
}
