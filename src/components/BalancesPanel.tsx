import { useState } from 'react';
import { formatDays } from '../domain/date';
import { leaveLabelColor, parseLeaveLabels } from '../domain/leaveLabels';
import { usePlanner } from '../state/PlannerProvider';
import { BalanceManagementDialog } from './BalanceManagementDialog';

export function BalancesPanel() {
  const { types, balanceByType, balances, range, settings } = usePlanner();
  const [manageOpen, setManageOpen] = useState(false);

  const renderBalance = (type: (typeof types)[number]) => {
    const balance = balanceByType.get(type.id);
    if (!balance) return null;
    const used = balance.taken + balance.planned + (settings.countTentativeAgainstBalance ? balance.tentative : 0);
    const percent = balance.total > 0 ? Math.min((used / balance.total) * 100, 100) : 0;
    const leaveLabels = parseLeaveLabels(type.leaveLabel ?? (type.countsAgainstBalance ? 'paid' : undefined));

    return (
      <li key={type.id} className="balance" title={type.festivalOnly ? 'Only listed festival holidays marked Take off use this balance.' : undefined}>
        <div className="balance__head">
          <span className="balance__name">
            <span className="swatch" style={{ background: type.color }} aria-hidden="true" />
            {type.name}
            {leaveLabels.map((label) => {
              const standard = label.toLowerCase();
              const standardStyle = standard === 'paid' || standard === 'unpaid' ? standard : 'custom';
              const color = leaveLabelColor(type, label, settings.leaveLabelColors);
              return (
                <span
                  key={label}
                  className={`tag balance__label balance__label--${standardStyle}`}
                  style={
                    color
                      ? {
                          backgroundColor: `color-mix(in srgb, white 88%, ${color} 12%)`,
                          borderColor: `color-mix(in srgb, white 55%, ${color} 45%)`,
                          color: `color-mix(in srgb, ${color} 78%, #111827 22%)`,
                        }
                      : undefined
                  }
                >
                  {label}
                </span>
              );
            })}
          </span>
          {type.countsAgainstBalance ? (
            <span className={balance.overBooked ? 'balance__value is-danger' : 'balance__value'}>
              {formatDays(balance.remaining)} / {formatDays(balance.total)} left
            </span>
          ) : (
            <span className="balance__value balance__value--muted">
              {formatDays(balance.taken + balance.planned + balance.tentative)} days · no balance
            </span>
          )}
        </div>

        {type.countsAgainstBalance && (
          <>
            <div
              className={`meter${balance.overBooked ? ' meter--danger' : ''}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={balance.total}
              aria-valuenow={used}
              aria-label={`${type.name} used`}
            >
              <span style={{ width: `${percent}%`, background: type.color }} />
            </div>
            <p className="balance__detail">
              taken {formatDays(balance.taken)} · planned {formatDays(balance.planned)} · tentative{' '}
              {formatDays(balance.tentative)}
              {balance.carryOver ? ` · carry-over ${formatDays(balance.carryOver)}` : ''}
            </p>
          </>
        )}

      </li>
    );
  };

  return (
    <>
      <section className="panel" aria-label="Balances">
        <header className="panel__header balance__header">
          <h3>Balances · {range.label}</h3>
          <button
            type="button"
            className="button button--small button--manage"
            onClick={() => setManageOpen(true)}
          >
            Manage categories
          </button>
        </header>

        <ul className="balance-list">{types.map(renderBalance)}</ul>

        <p className={balances.anyOverBooked ? 'alert alert--warning' : 'panel__summary'}>
          {balances.anyOverBooked
            ? 'You have booked more days than your allowance in at least one type.'
            : `${formatDays(balances.totalRemaining)} of ${formatDays(balances.totalEntitlement)} tracked days still free.`}
        </p>
      </section>
      {manageOpen && <BalanceManagementDialog onClose={() => setManageOpen(false)} />}
    </>
  );
}
