import { addDays } from '../domain/date';
import type { DayType, Entry } from '../domain/types';

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** RFC 5545 asks for lines of at most 75 octets. */
function fold(line: string): string {
  if (line.length <= 73) return line;
  const parts: string[] = [];
  let rest = line;
  parts.push(rest.slice(0, 73));
  rest = rest.slice(73);
  while (rest.length > 72) {
    parts.push(` ${rest.slice(0, 72)}`);
    rest = rest.slice(72);
  }
  if (rest.length) parts.push(` ${rest}`);
  return parts.join('\r\n');
}

const compact = (iso: string) => iso.replace(/-/g, '');

export function buildICS(entries: Entry[], types: DayType[], calendarName: string, websiteUrl?: string): string {
  const typeById = new Map(types.map((type) => [type.id, type]));
  const stamp = `${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//My Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ];
  if (websiteUrl) lines.push(fold(`URL:${websiteUrl}`));

  for (const entry of entries) {
    const type = typeById.get(entry.typeId);
    const title = type?.name ?? 'Time off';
    const halves = [entry.halfDayStart ? 'half start' : '', entry.halfDayEnd ? 'half end' : '']
      .filter(Boolean)
      .join(', ');
    const description = [entry.note, entry.destination, halves].filter(Boolean).join(' · ');

    lines.push(
      'BEGIN:VEVENT',
      // Preserve event identity across the rename to avoid duplicate calendar imports.
      `UID:${entry.id}@annual-planner`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(entry.start)}`,
      // DTEND is exclusive for all-day events.
      `DTEND;VALUE=DATE:${compact(addDays(entry.end, 1))}`,
      fold(`SUMMARY:${escapeText(entry.destination ? `${title} – ${entry.destination}` : title)}`),
      `STATUS:${entry.status === 'tentative' ? 'TENTATIVE' : 'CONFIRMED'}`,
      'TRANSP:TRANSPARENT',
    );
    if (description) lines.push(fold(`DESCRIPTION:${escapeText(description)}`));
    if (websiteUrl) lines.push(fold(`URL:${websiteUrl}`));
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
