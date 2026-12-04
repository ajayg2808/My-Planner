import { useMemo, useRef } from 'react';
import { clearShareTokenFromUrl } from '../data/share';
import { entryTextStyle, tentativeEntryStyle } from '../domain/color';
import { MONTH_NAMES, WEEKDAY_SHORT, daysInMonth, eachDay, makeISO, planYearMonths, weekday } from '../domain/date';
import { planYearRange } from '../domain/calendar';
import type { ISODate, SharedPlan } from '../domain/types';
import { createWeekOffCheck, parseWeekOffRules } from '../domain/workingWeek';
import { Footer } from './Footer';
import { useTentativeStripes } from './useTentativeStripes';

export function SharedPlanView({ plan }: { plan: SharedPlan }) {
  const rootRef = useRef<HTMLDivElement>(null);
  useTentativeStripes(rootRef);
  const range = useMemo(() => planYearRange(plan.year, 1), [plan.year]);
  const months = useMemo(() => planYearMonths(range.start), [range.start]);
  const workingWeek = Array.isArray(plan.workingWeek) && plan.workingWeek.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    ? plan.workingWeek : undefined;
  const isWeekOff = useMemo(
    () => createWeekOffCheck(workingWeek ?? [1, 2, 3, 4, 5], workingWeek ? parseWeekOffRules(plan.weekOffRules) : []),
    [workingWeek, plan.weekOffRules],
  );
  const colorByType = useMemo(
    () => new Map(plan.types.map((type) => [type.id, type.color])),
    [plan.types],
  );

  const dayInfo = useMemo(() => {
    const map = new Map<ISODate, { color: string; label: string; tentative: boolean }>();
    for (const entry of plan.entries) {
      const typeName = plan.types.find((type) => type.id === entry.typeId)?.name ?? 'Away';
      for (const day of eachDay(entry.start, entry.end)) {
        map.set(day, {
          color: colorByType.get(entry.typeId) ?? '#64748b',
          label: [typeName, entry.note].filter(Boolean).join(' · '),
          tentative: entry.status === 'tentative',
        });
      }
    }
    return map;
  }, [plan, colorByType]);

  return (
    <div className="app app--shared" ref={rootRef}>
      <header className="shared-header">
        <div>
          <h1>{plan.name}</h1>
          <p>
            Shared plan for {plan.year} · {plan.detailed ? 'types and notes included' : 'availability only'} · read-only
          </p>
        </div>
        <div className="button-row">
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              clearShareTokenFromUrl();
              window.location.reload();
            }}
          >
            Open my own plan
          </button>
        </div>
      </header>

      <div className="year-grid-wrapper">
        <div className="year-grid" role="grid" aria-label={`Shared plan ${plan.year}`} style={{ '--month-count': 12 } as React.CSSProperties}>
          <div className="year-grid__row year-grid__row--head" role="row">
            <div className="year-grid__corner" role="columnheader">
              Day
            </div>
            {months.map((month) => (
              <div className="year-grid__month" role="columnheader" key={month}>
                <span className="year-grid__month-name">{MONTH_NAMES[Number(month.slice(5, 7)) - 1].slice(0, 3)}</span>
              </div>
            ))}
          </div>
          {Array.from({ length: 31 }, (_, index) => index + 1).map((dayNumber) => (
            <div className="year-grid__row" role="row" key={dayNumber}>
              <div className="year-grid__daynum" role="rowheader">
                {dayNumber}
              </div>
              {months.map((month) => {
                const year = Number(month.slice(0, 4));
                const monthNumber = Number(month.slice(5, 7));
                if (dayNumber > daysInMonth(year, monthNumber)) {
                  return <div key={`${month}-${dayNumber}`} role="gridcell" className="year-grid__cell year-grid__cell--empty" />;
                }
                const iso = makeISO(year, monthNumber, dayNumber);
                const info = dayInfo.get(iso);
                const isWeekend = isWeekOff(iso);
                const showEntry = Boolean(info && (!workingWeek || !isWeekend));
                return (
                  <div
                    key={iso}
                    role="gridcell"
                    data-stripe-color={showEntry && info?.tentative ? info.color : undefined}
                    className={`year-grid__cell${isWeekend ? ' is-weekend' : ''}${showEntry ? ' is-entry' : ''}${
                      info?.tentative && showEntry ? ' is-tentative' : ''
                    }`}
                    style={info && showEntry ? info.tentative ? tentativeEntryStyle(info.color) : { background: info.color, ...entryTextStyle(info.color) } : undefined}
                    aria-label={`${WEEKDAY_SHORT[weekday(iso)]} ${iso}${info ? `, ${info.label}` : ''}`}
                    title={`${iso}${info ? ` · ${info.label}` : ''}`}
                  >
                    <span className="year-grid__weekday" aria-hidden="true">
                      {WEEKDAY_SHORT[weekday(iso)][0]}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <Footer />
    </div>
  );
}
