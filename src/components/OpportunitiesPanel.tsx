import { useState } from 'react';
import { saveEntry, setHolidaySelected } from '../data/repository';
import { eachDay, formatDayMonth, formatRange } from '../domain/date';
import { opportunityLeaveRanges, type Opportunity } from '../domain/opportunities';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';

interface OpportunitiesPanelProps {
  onPreview: (dates: string[] | null) => void;
}

export function OpportunitiesPanel({ onPreview }: OpportunitiesPanelProps) {
  const { opportunities, quarterSummary, types, settings, range, balanceByType, opportunityTypeId, setOpportunityTypeId } = usePlanner();
  const { notify } = useToast();
  const [quarter, setQuarter] = useState<number | 'all'>('all');
  const [visibleCount, setVisibleCount] = useState(25);
  const bookingTypes = types.filter((type) => !type.festivalOnly);
  const bookingTypeName = bookingTypes.find((type) => type.id === opportunityTypeId)?.name ?? 'Leave';
  const festivalTypeName = types.find((type) => type.festivalOnly)?.name ?? 'Festival leave';

  const filtered = opportunities.filter((item) => quarter === 'all' || item.quarter === quarter);
  const visible = filtered.slice(0, visibleCount);

  const insufficientBalances = (opportunity: Opportunity): string[] => {
    const festivalDates = new Set(opportunity.festivalHolidays.map((holiday) => holiday.date));
    const inYear = (date: string) => date >= range.start && date <= range.end;
    const regularDays = opportunity.leaveDates.filter((date) => inYear(date) && !festivalDates.has(date)).length;
    const festivalDays = opportunity.festivalHolidays.filter((holiday) => inYear(holiday.date)).length;
    const regularBalance = balanceByType.get(opportunityTypeId);
    const festivalType = types.find((type) => type.festivalOnly);
    const festivalBalance = festivalType ? balanceByType.get(festivalType.id) : undefined;
    const shortages: string[] = [];
    if (regularDays > 0 && regularBalance?.tracked && regularDays > regularBalance.remaining) shortages.push(bookingTypeName);
    if (festivalDays > 0 && festivalBalance?.tracked && festivalDays > festivalBalance.remaining) shortages.push(festivalTypeName);
    return shortages;
  };

  const accept = async (opportunity: Opportunity) => {
    const festivalDates = new Set(opportunity.festivalHolidays.map((holiday) => holiday.date));
    for (const range of opportunityLeaveRanges(opportunity.leaveDates.filter((date) => !festivalDates.has(date)))) {
      await saveEntry({
        typeId: opportunityTypeId,
        start: range.start,
        end: range.end,
        status: 'tentative',
        note: `${opportunity.totalDays} days off for ${opportunity.leaveCost} leave day(s)`,
      });
    }
    for (const holiday of opportunity.festivalHolidays) {
      await setHolidaySelected(holiday.id, true);
    }
    onPreview(null);
    notify(
      opportunity.festivalHolidays.length ? 'Suggestion added and festival holidays selected.' : 'Suggestion added as a tentative entry.',
      'success',
    );
  };

  return (
    <section className="panel" aria-label="Opportunities">
      <header className="panel__header">
        <h3>Opportunities</h3>
        <select value={quarter} onChange={(event) => {
          setQuarter(event.target.value === 'all' ? 'all' : Number(event.target.value));
          setVisibleCount(25);
        }}>
          <option value="all">All quarters</option>
          {quarterSummary.map((summary) => (
            <option key={summary.quarter} value={summary.quarter}>
              {summary.label} ({summary.count})
            </option>
          ))}
        </select>
      </header>

      <ul className="quarter-strip">
        {quarterSummary.map((summary) => (
          <li key={summary.quarter} className="quarter-strip__item">
            <span className="quarter-strip__label">{summary.label}</span>
            <strong>{summary.count}</strong>
            <span className="quarter-strip__meta">
              {summary.bestTotalDays ? `best ${summary.bestTotalDays}d break` : 'none left'}
            </span>
          </li>
        ))}
      </ul>

      <label className="field field--inline">
        <span>Book suggestions as</span>
        <select value={opportunityTypeId} onChange={(event) => {
          setOpportunityTypeId(event.target.value);
          setVisibleCount(25);
          onPreview(null);
        }} disabled={!bookingTypes.length}>
          {bookingTypes.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </select>
      </label>

      {visible.length === 0 ? (
        <p className="panel__summary">
          No matching opportunities in {range.label} for this category and the current bridge-day rules.
        </p>
      ) : (
        <>
        <ol className="opportunity-list">
          {visible.map((opportunity) => (
            <li
              key={opportunity.id}
              className="opportunity"
              onMouseEnter={() => onPreview(eachDay(opportunity.breakStart, opportunity.breakEnd))}
              onMouseLeave={() => onPreview(null)}
            >
              <div className="opportunity__main">
                <strong>
                  {opportunity.totalDays} days off for {opportunity.leaveCost} leave day
                  {opportunity.leaveCost === 1 ? '' : 's'}
                </strong>
                <span className="opportunity__range">
                  {formatRange(opportunity.breakStart, opportunity.breakEnd, settings.dateFormat)}
                </span>
                <span className="opportunity__dates">
                  {opportunity.leaveDates.length > opportunity.festivalHolidays.length && (
                    <>{bookingTypeName}: {opportunity.leaveDates
                      .filter((date) => !opportunity.festivalHolidays.some((holiday) => holiday.date === date))
                      .map(formatDayMonth).join(', ')}</>
                  )}
                  {opportunity.isBridge && <span className="tag tag--bridge">Bridge Day</span>}
                </span>
                {opportunity.festivalHolidays.length > 0 && (
                  <span className="opportunity__dates">
                    {festivalTypeName}: {opportunity.festivalHolidays.map((holiday) => formatDayMonth(holiday.date)).join(', ')}
                  </span>
                )}
                {insufficientBalances(opportunity).length > 0 && (
                  <span className="balance__value is-danger">
                    Insufficient balance: {insufficientBalances(opportunity).join(', ')}
                  </span>
                )}
              </div>
              <div className="opportunity__side">
                <span className="opportunity__ratio" title="Days off gained per leave day spent">
                  ×{opportunity.ratio.toFixed(1)}
                </span>
                <button type="button" className="button button--small button--primary" onClick={() => void accept(opportunity)}>
                  Accept
                </button>
              </div>
            </li>
          ))}
        </ol>
        {visible.length < filtered.length && (
          <button type="button" className="button button--small" onClick={() => setVisibleCount((count) => count + 25)}>
            Show more
          </button>
        )}
        </>
      )}
    </section>
  );
}
