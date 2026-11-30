import type { DayType, Entry, SharedPlan, WeekOffRule } from '../domain/types';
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
  workingWeek?: number[];
  weekOffRules?: WeekOffRule[];
}): SharedPlan {
  const { name, year, detailed, entries, types, workingWeek, weekOffRules } = input;
  const awayTypeIds = new Set(types.filter((type) => type.away).map((type) => type.id));
  const visible = entries.filter((entry) => awayTypeIds.has(entry.typeId));

  return {
    v: 1,
    name,
    year,
    detailed,
    ...(workingWeek ? { workingWeek: [...workingWeek] } : {}),
    ...(workingWeek && weekOffRules?.length
      ? { weekOffRules: weekOffRules.map((rule) => ({ weekday: rule.weekday, weeks: [...rule.weeks] })) }
      : {}),
    types: detailed
      ? types.map((type) => ({ id: type.id, name: type.name, color: type.color }))
      : [{ id: 'away', name: 'Away', color: '#64748b' }],
    entries: visible.map((entry) => ({
      typeId: detailed ? entry.typeId : 'away',
      start: entry.start,
      end: entry.end,
      status: entry.status,
      note: detailed ? entry.note : '',
    })),
  };
}

export function encodeSharedPlan(plan: SharedPlan): string {
  return toBase64Url(JSON.stringify(plan));
}

export function decodeSharedPlan(token: string): SharedPlan {
  const plan = JSON.parse(fromBase64Url(token)) as SharedPlan;
  if (plan?.v !== 1 || !Array.isArray(plan.entries)) throw new Error('This share link is not a valid plan.');
  return plan;
}

export function buildShareUrl(plan: SharedPlan): string {
  return `${getWebsiteUrl()}#share=${encodeSharedPlan(plan)}`;
}

/** Reads and clears a `#share=` token so a reload returns to the user's own plan. */
export function readShareTokenFromUrl(): SharedPlan | null {
  const match = window.location.hash.match(/share=([A-Za-z0-9\-_]+)/);
  if (!match) return null;
  try {
    return decodeSharedPlan(match[1]);
  } catch {
    return null;
  }
}

export function clearShareTokenFromUrl(): void {
  history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
}
