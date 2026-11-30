import { formatDays, formatRange, lengthInDays } from '../domain/date';
import { usePlanner } from '../state/PlannerProvider';

export function InsightsPanel() {
  const { insights, typeById, settings, range, balances } = usePlanner();
  const maxMonth = Math.max(1, ...insights.byMonth.map((bucket) => bucket.days));

  return (
    <section className="panel" aria-label="Insights">
      <header className="panel__header">
        <h3>Insights · {range.label}</h3>
      </header>

      <dl className="stat-grid">
        <div className="stat">
          <dt>Days off booked</dt>
          <dd>{formatDays(insights.totalDaysOff)}</dd>
        </div>
        <div className="stat">
          <dt>Balance remaining</dt>
          <dd>{formatDays(balances.totalRemaining)}</dd>
        </div>
        <div className="stat">
          <dt>Longest break</dt>
          <dd>{insights.longestBreak ? `${insights.longestBreak.days} days` : '—'}</dd>
        </div>
        <div className="stat">
          <dt>Public holidays</dt>
          <dd>{insights.publicHolidays}</dd>
        </div>
      </dl>

      {insights.longestBreak && (
        <p className="hint">
          Longest break: {formatRange(insights.longestBreak.start, insights.longestBreak.end, settings.dateFormat)}
        </p>
      )}

      {insights.nextTimeOff && (
        <p className="countdown">
          Next time off in <strong>{insights.nextTimeOff.inDays}</strong> day
          {insights.nextTimeOff.inDays === 1 ? '' : 's'} —{' '}
          {typeById.get(insights.nextTimeOff.entry.typeId)?.name ?? 'Entry'},{' '}
          {formatRange(insights.nextTimeOff.entry.start, insights.nextTimeOff.entry.end, settings.dateFormat)} (
          {lengthInDays(insights.nextTimeOff.entry.start, insights.nextTimeOff.entry.end)} days)
        </p>
      )}

      <h4 className="panel__subhead">By type</h4>
      {insights.byType.length === 0 ? (
        <p className="panel__summary">Nothing booked yet this year.</p>
      ) : (
        <ul className="type-breakdown">
          {insights.byType
            .sort((a, b) => b.days - a.days)
            .map((bucket) => (
              <li key={bucket.typeId}>
                <span className="swatch" style={{ background: typeById.get(bucket.typeId)?.color }} aria-hidden="true" />
                <span className="type-breakdown__name">{typeById.get(bucket.typeId)?.name ?? bucket.typeId}</span>
                <span className="type-breakdown__value">
                  {formatDays(bucket.days)} d · {bucket.entries} entr{bucket.entries === 1 ? 'y' : 'ies'}
                </span>
              </li>
            ))}
        </ul>
      )}

      <h4 className="panel__subhead">Distribution by month</h4>
      <ul className="bar-chart" aria-label="Days off per month">
        {insights.byMonth.map((bucket) => (
          <li key={bucket.month} className="bar-chart__item">
            <span className="bar-chart__bar" style={{ height: `${(bucket.days / maxMonth) * 100}%` }} title={`${bucket.label}: ${bucket.days} days`} />
            <span className="bar-chart__label">{bucket.label}</span>
            <span className="bar-chart__value">{bucket.days || '0'}</span>
          </li>
        ))}
      </ul>

      <h4 className="panel__subhead">By quarter</h4>
      <ul className="quarter-strip">
        {insights.byQuarter.map((bucket) => (
          <li key={bucket.quarter} className="quarter-strip__item">
            <span className="quarter-strip__label">Q{bucket.quarter}</span>
            <strong>{formatDays(bucket.days)}</strong>
            <span className="quarter-strip__meta">days off</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
