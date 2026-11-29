import { useMemo } from 'react';
import { MONTH_NAMES, daysInMonth, eachDay, makeISO, planYearMonths } from '../domain/date';
import type { ISODate } from '../domain/types';
import { usePlanner } from '../state/PlannerProvider';

interface Row {
  id: string;
  name: string;
  color: string;
  away: Set<ISODate>;
}

export function TeamView() {
  const { team, yearEntries, range, calendar, typeById } = usePlanner();
  const months = useMemo(() => planYearMonths(range.start), [range.start]);

  const rows = useMemo<Row[]>(() => {
    const mine = new Set<ISODate>();
    for (const entry of yearEntries) {
      if (!typeById.get(entry.typeId)?.away) continue;
      for (const day of eachDay(entry.start, entry.end)) mine.add(day);
    }

    const others = team.map<Row>((member) => {
      const away = new Set<ISODate>();
      for (const entry of member.plan.entries) {
        for (const day of eachDay(entry.start, entry.end)) {
          if (day >= range.start && day <= range.end) away.add(day);
        }
      }
      return { id: member.id, name: member.name, color: member.color, away };
    });

    return [{ id: 'me', name: 'Me', color: '#3b82f6', away: mine }, ...others];
  }, [team, yearEntries, typeById, range.start, range.end]);

  const clashDays = useMemo(() => {
    const counts = new Map<ISODate, number>();
    for (const row of rows) {
      for (const day of row.away) counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([day]) => day));
  }, [rows]);

  return (
    <div className="team-view">
      <p className="team-view__legend">
        Coloured blocks are days away · a red underline marks days when more than one person is away.
      </p>
      <div className="team-view__scroll">
        <table className="team-grid">
          <caption className="sr-only">Team availability for {range.label}</caption>
          <thead>
            <tr>
              <th scope="col" className="team-grid__name-col">
                Member
              </th>
              {months.map((month) => (
                <th scope="col" key={month} colSpan={1}>
                  {MONTH_NAMES[Number(month.slice(5, 7)) - 1].slice(0, 3)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row" className="team-grid__name-col">
                  <span className="swatch" style={{ background: row.color }} aria-hidden="true" />
                  {row.name}
                </th>
                {months.map((month) => {
                  const year = Number(month.slice(0, 4));
                  const monthNumber = Number(month.slice(5, 7));
                  const length = daysInMonth(year, monthNumber);
                  return (
                    <td key={`${row.id}-${month}`}>
                      <div className="team-grid__month">
                        {Array.from({ length }, (_, index) => {
                          const iso = makeISO(year, monthNumber, index + 1);
                          const away = row.away.has(iso);
                          const classes = [
                            'team-grid__day',
                            away && 'is-away',
                            clashDays.has(iso) && away && 'is-clash',
                            !calendar.isWorkingDay(iso) && 'is-nonworking',
                          ]
                            .filter(Boolean)
                            .join(' ');
                          return (
                            <span
                              key={iso}
                              className={classes}
                              style={away ? { background: row.color } : undefined}
                              title={`${row.name} · ${iso}${away ? ' · away' : ''}`}
                            />
                          );
                        })}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
