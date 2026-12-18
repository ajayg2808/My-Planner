import { z } from 'zod';
import { planYearRange } from '../domain/calendar';
import { isValidISO, maxISO, minISO } from '../domain/date';
import { leaveLabelColor, parseLeaveLabels } from '../domain/leaveLabels';
import type { DayType, Entry, Holiday, Settings, SharedPlan, WeekOffRule } from '../domain/types';
import { parseWeekOffRules } from '../domain/workingWeek';
import { getWebsiteUrl } from './files';

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** `detailed === false` strips type and note so only availability is shared (FR-7). */
export function buildSharedPlan(input: {
  name: string;
  year: number;
  detailed: boolean;
  entries: Entry[];
  types: DayType[];
  owner?: string;
  planYearStartMonth?: number;
  firstDayOfWeek?: number;
  theme?: Settings['theme'];
  holidays?: Iterable<Holiday>;
  bridgeDays?: Iterable<string>;
  leaveLabelColors?: Record<string, string>;
  workingWeek?: number[];
  weekOffRules?: WeekOffRule[];
}): SharedPlan {
  const { name, year, detailed, entries, types, workingWeek, weekOffRules } = input;
  const awayTypeIds = new Set(types.filter((type) => type.away).map((type) => type.id));
  const range = planYearRange(year, input.planYearStartMonth ?? 1);
  const visible = entries.filter((entry) => (detailed || awayTypeIds.has(entry.typeId)) && entry.start <= range.end && entry.end >= range.start);

  return {
    v: 1,
    name,
    year,
    detailed,
    owner: input.owner?.trim() || 'Planner user',
    planYearStartMonth: input.planYearStartMonth,
    firstDayOfWeek: input.firstDayOfWeek,
    theme: input.theme,
    ...(workingWeek ? { workingWeek: [...workingWeek] } : {}),
    ...(workingWeek && weekOffRules?.length
      ? { weekOffRules: weekOffRules.map((rule) => ({ weekday: rule.weekday, weeks: [...rule.weeks] })) }
      : {}),
    types: detailed
      ? types.map(type => {
          const leaveLabel = type.leaveLabel ?? (type.countsAgainstBalance ? 'paid' : undefined);
          const colors = parseLeaveLabels(leaveLabel).flatMap(label => {
            const color = leaveLabelColor(type, label, input.leaveLabelColors);
            return color ? [[label, color]] : [];
          });
          return { id: type.id, name: type.name, color: type.color, festivalOnly: type.festivalOnly, leaveLabel,
            leaveLabelColors: colors.length ? Object.fromEntries(colors) : undefined };
        })
      : [{ id: 'away', name: 'Away', color: '#64748b' }],
    holidays: detailed && input.holidays ? [...input.holidays]
      .filter(h => !h.hidden && h.date >= range.start && h.date <= range.end)
      .map(({ date, name, source, optional, selected }) => ({ date, name, source, optional, selected })) : undefined,
    bridgeDays: detailed && input.bridgeDays ? [...input.bridgeDays].filter(day => day >= range.start && day <= range.end) : undefined,
    entries: visible.map((entry) => ({
      typeId: detailed ? entry.typeId : 'away',
      start: maxISO(entry.start, range.start),
      end: minISO(entry.end, range.end),
      status: entry.status,
      note: detailed ? entry.note : '',
      ...(detailed && {
        halfDayStart: entry.start >= range.start && entry.halfDayStart,
        halfDayEnd: entry.end <= range.end && entry.halfDayEnd,
        destination: entry.destination,
      }),
    })),
  };
}

export const sharedPlanName = (plan: SharedPlan) => plan.owner ? `${plan.owner}'s ${plan.name}` : plan.name;

const date = z.string().refine(isValidISO);
const color = z.string().regex(/^(?:#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8}|[a-z]+|(?:rgb|hsl)a?\([\d.,% /+-]+\))$/i);
const shareSchema = z.object({
  v: z.literal(1), name: z.string().min(1), year: z.number().int().min(100).max(9998), detailed: z.boolean(),
  owner: z.string().optional(), planYearStartMonth: z.number().int().min(1).max(12).optional(),
  firstDayOfWeek: z.number().int().min(0).max(6).optional(), theme: z.enum(['system', 'dark', 'light']).optional(),
  workingWeek: z.array(z.number().int().min(0).max(6)).optional(),
  weekOffRules: z.unknown().optional().transform(value => value === undefined ? undefined : parseWeekOffRules(value)),
  holidays: z.array(z.object({ date, name: z.string(), source: z.enum(['region', 'custom']), optional: z.boolean().optional(), selected: z.boolean().optional() })).optional(),
  bridgeDays: z.array(date).optional(),
  types: z.array(z.object({
    id: z.string(), name: z.string(), color, festivalOnly: z.boolean().optional(),
    leaveLabel: z.string().optional(), leaveLabelColors: z.record(z.string(), color).optional(),
  })),
  entries: z.array(z.object({
    typeId: z.string(), start: date, end: date, status: z.enum(['confirmed', 'tentative']), note: z.string(),
    halfDayStart: z.boolean().optional(), halfDayEnd: z.boolean().optional(), destination: z.string().optional(),
  }).refine(e => e.start <= e.end)),
});

export function encodeSharedPlan(plan: SharedPlan): string {
  return toBase64Url(JSON.stringify(shareSchema.parse(plan)));
}

export function decodeSharedPlan(token: string): SharedPlan {
  return shareSchema.parse(JSON.parse(fromBase64Url(token)));
}

export function buildShareUrl(plan: SharedPlan): string {
  return `${getWebsiteUrl()}#share=${encodeSharedPlan(plan)}`;
}
