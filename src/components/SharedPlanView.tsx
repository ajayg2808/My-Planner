import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { sharedPlanName } from '../data/share';
import { buildCalendar, planYearRange } from '../domain/calendar';
import { todayISO } from '../domain/date';
import { entryDayMap } from '../domain/entries';
import { parseLeaveLabels } from '../domain/leaveLabels';
import type { SharedPlan } from '../domain/types';
import { parseWeekOffRules } from '../domain/workingWeek';
import { Footer } from './Footer';
import { Legend } from './Legend';
import { TopBarBrand } from './TopBar';
import { MonthCalendar } from './YearGrid';

export function SharedPlanView({ plan, controls }: { plan: SharedPlan; controls?: ReactNode }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const range = useMemo(() => planYearRange(plan.year, plan.planYearStartMonth ?? 1), [plan]);
  const workingWeek = Array.isArray(plan.workingWeek) && plan.workingWeek.every(day => Number.isInteger(day) && day >= 0 && day <= 6)
    ? plan.workingWeek : undefined;
  const calendar = useMemo(() => buildCalendar({
    workingWeek: workingWeek ?? [1, 2, 3, 4, 5],
    weekOffRules: parseWeekOffRules(plan.weekOffRules),
  }, (plan.holidays ?? []).map(h => ({ ...h, id: h.date, regionCode: '', hidden: false }))), [plan, workingWeek]);
  const entryDays = useMemo(() => entryDayMap(plan.entries, range.start, range.end), [plan, range]);
  const typeById = useMemo(() => new Map(plan.types.map(type => [type.id, type])), [plan]);
  const bridgeDays = useMemo(() => new Set(plan.bridgeDays), [plan]);
  const today = todayISO();
  useEffect(() => {
    const root = document.documentElement;
    if (plan.theme && plan.theme !== 'system') root.dataset.theme = plan.theme;
    else delete root.dataset.theme;
    return () => { delete root.dataset.theme; };
  }, [plan.theme]);

  return (
    <div className="app app--shared">
      <header className="shared-header">
        <TopBarBrand range={range} today={today} />
        <div>
          <h2>{sharedPlanName(plan)}</h2>
          <p>{range.label} · {plan.detailed ? 'Detailed calendar' : 'Availability only'} · Read-only snapshot</p>
        </div>
        {controls}
      </header>
      <main className="layout">
        <section className="layout__main" aria-label="Shared calendar">
          <Legend />
          <MonthCalendar range={range} today={today} calendar={calendar} typeById={typeById} entryDays={entryDays}
            gridRef={gridRef} firstDayOfWeek={plan.firstDayOfWeek ?? 1} bridgeDays={bridgeDays} legacyWeekendEntries={!workingWeek} />
        </section>
        <aside className="panel" aria-label="Shared calendar details">
          <h3>{plan.detailed ? 'Leave categories' : 'Availability'}</h3>
          <ul className="type-breakdown">
            {plan.types.map(type => <li key={type.id}>
              <span className="swatch" style={{ backgroundColor: type.color }} aria-hidden="true" />
              <span>{type.name}</span>
              {parseLeaveLabels(type.leaveLabel).map(label =>
                <span key={label} className={`tag balance__label balance__label--${label.toLowerCase() === 'paid' ? 'paid' : label.toLowerCase() === 'unpaid' ? 'unpaid' : 'custom'}`}
                  style={{ color: type.leaveLabelColors?.[label] }}>{label}</span>)}
            </li>)}
          </ul>
          <h3>Entries</h3>
          {plan.entries.length === 0 ? <p>No entries shared.</p> : <ul className="entry-list">
            {plan.entries.map((entry, index) => <li key={index}>
              <strong>{typeById.get(entry.typeId)?.name ?? 'Away'}</strong> · {entry.start}{entry.end !== entry.start && ` – ${entry.end}`}
              <div>{entry.status}{(entry.halfDayStart || entry.halfDayEnd) && ' · half day'}</div>
              {entry.destination && <div>{entry.destination}</div>}
              {entry.note && <div>{entry.note}</div>}
            </li>)}
          </ul>}
        </aside>
      </main>
      <Footer />
    </div>
  );
}
