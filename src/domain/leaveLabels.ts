import type { DayType } from './types';

export const MAX_LEAVE_LABELS = 16;

const LABEL_COLORS = [
  '#d9743f', '#c2527f', '#8e6bbf', '#3f9a8a', '#c99a2e', '#5b8fb9', '#a3652f', '#6f9a4b',
  '#d0605a', '#7a7fc4', '#b0709a', '#4f9aa8', '#b88a3e', '#9b8a5a', '#c47a5a', '#7d9f6b',
];

export function parseLeaveLabels(value: string | undefined): string[] {
  const seen = new Set<string>();
  return (value ?? '')
    .split(',')
    .map((label) => label.trim())
    .filter((label) => {
      const key = label.toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function labelsForType(type: DayType): string[] {
  return parseLeaveLabels(type.leaveLabel ?? (type.countsAgainstBalance ? 'paid' : undefined));
}

export function exceedsLeaveLabelLimit(types: DayType[], changedTypeId: string | undefined, value: string): boolean {
  const labels = new Set<string>();
  const currentLabels = new Set<string>();
  for (const type of types) {
    const typeLabels = labelsForType(type).map((label) => label.toLowerCase());
    if (type.id === changedTypeId) {
      typeLabels.forEach((label) => currentLabels.add(label));
      continue;
    }
    typeLabels.forEach((label) => labels.add(label));
  }
  const proposedLabels = parseLeaveLabels(value).map((label) => label.toLowerCase());
  const introducesLabel = proposedLabels.some((label) => !labels.has(label) && !currentLabels.has(label));
  proposedLabels.forEach((label) => labels.add(label));
  return introducesLabel && labels.size > MAX_LEAVE_LABELS;
}

function randomUnusedColor(usedColors: Set<string>): string {
  const available = LABEL_COLORS.filter((color) => !usedColors.has(color.toLowerCase()));
  if (available.length) return available[Math.floor(Math.random() * available.length)];

  let color = '';
  do {
    color = `hsl(${Math.floor(Math.random() * 360)} 68% 38%)`;
  } while (usedColors.has(color.toLowerCase()));
  return color;
}

export function assignLeaveLabelColors(types: DayType[], existing: Record<string, string> = {}): Record<string, string> {
  const labels = new Map<string, { name: string; localColors: string[] }>();
  for (const type of types) {
    for (const label of labelsForType(type)) {
      const key = label.toLowerCase();
      if (key === 'paid' || key === 'unpaid') continue;
      const localColor = Object.entries(type.leaveLabelColors ?? {}).find(([name]) => name.toLowerCase() === key)?.[1];
      const item = labels.get(key) ?? { name: label, localColors: [] };
      if (localColor) item.localColors.push(localColor);
      labels.set(key, item);
    }
  }

  const result: Record<string, string> = {};
  const usedColors = new Set<string>();
  for (const [key, item] of labels) {
    const sharedColor = Object.entries(existing).find(([name]) => name.toLowerCase() === key)?.[1];
    const candidates = [sharedColor, ...item.localColors].filter((color): color is string => Boolean(color));
    const color = candidates.find((candidate) => !usedColors.has(candidate.toLowerCase())) ?? randomUnusedColor(usedColors);
    result[key] = color;
    usedColors.add(color.toLowerCase());
  }
  return result;
}

export function updateLeaveLabels(
  type: DayType,
  value: string,
  sharedColors: Record<string, string> = {},
): DayType {
  const labels = parseLeaveLabels(value);
  const colors: Record<string, string> = {};
  for (const label of labels) {
    const key = label.toLowerCase();
    if (key === 'paid' || key === 'unpaid') continue;
    const color = sharedColors[key] ?? Object.entries(sharedColors).find(([name]) => name.toLowerCase() === key)?.[1];
    if (color) colors[label] = color;
  }
  return {
    ...type,
    leaveLabel: labels.join(', ') || undefined,
    leaveLabelColors: colors,
  };
}

export function leaveLabelColor(
  type: DayType,
  label: string,
  sharedColors: Record<string, string> = {},
): string | undefined {
  const key = label.toLowerCase();
  if (key === 'paid' || key === 'unpaid') return undefined;
  const sharedMatch = Object.entries(sharedColors).find(([name]) => name.toLowerCase() === key);
  if (sharedMatch) return sharedMatch[1];
  const match = Object.entries(type.leaveLabelColors ?? {}).find(([name]) => name.toLowerCase() === key);
  return match?.[1];
}