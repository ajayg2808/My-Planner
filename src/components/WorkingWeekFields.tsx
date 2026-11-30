import { WEEKDAY_NAMES } from '../domain/date';
import type { WeekOffRule } from '../domain/types';
import { DEFAULT_PARTIAL_WEEKS, WEEK_OF_MONTH_LABELS } from '../domain/workingWeek';

export interface WorkingWeekValue {
  workingWeek: number[];
  weekOffRules: WeekOffRule[];
}

export function WorkingWeekFields({ workingWeek, weekOffRules = [], onChange }: {
  workingWeek: number[];
  weekOffRules?: WeekOffRule[];
  onChange: (value: WorkingWeekValue) => void;
}) {
  const offDays = WEEKDAY_NAMES.map((_, index) => index).filter((day) => !workingWeek.includes(day));
  const ruleFor = (day: number) => weekOffRules.find((rule) => rule.weekday === day);
  const withRule = (day: number, weeks: number[] | null) => {
    const others = weekOffRules.filter((rule) => rule.weekday !== day);
    return weeks ? [...others, { weekday: day, weeks }].sort((a, b) => a.weekday - b.weekday) : others;
  };

  const toggleWorkingDay = (day: number) => {
    const working = workingWeek.includes(day);
    onChange({
      workingWeek: working ? workingWeek.filter((value) => value !== day) : [...workingWeek, day].sort((a, b) => a - b),
      weekOffRules: withRule(day, null),
    });
  };

  const toggleWeek = (day: number, week: number) => {
    const weeks = ruleFor(day)?.weeks ?? [];
    const next = weeks.includes(week) ? weeks.filter((value) => value !== week) : [...weeks, week].sort((a, b) => a - b);
    if (next.length > 0) onChange({ workingWeek, weekOffRules: withRule(day, next) });
  };

  return (
    <fieldset className="fieldset">
      <legend>Working week</legend>
      <div className="chip-row">
        {WEEKDAY_NAMES.map((name, index) => (
          <label key={name} className={`chip${workingWeek.includes(index) ? ' is-on' : ''}`}>
            <input type="checkbox" checked={workingWeek.includes(index)} onChange={() => toggleWorkingDay(index)} />
            {name.slice(0, 3)}
          </label>
        ))}
      </div>
      {offDays.length > 0 && (
        <div className="week-off-list">
          {offDays.map((day) => {
            const rule = ruleFor(day);
            const name = WEEKDAY_NAMES[day];
            return (
              <div key={day} className="week-off-row">
                <span className="week-off-row__day">{name}</span>
                <select
                  aria-label={`${name} week-off frequency`}
                  value={rule ? 'selected' : 'every'}
                  onChange={(event) => onChange({
                    workingWeek,
                    weekOffRules: withRule(day, event.target.value === 'selected' ? DEFAULT_PARTIAL_WEEKS : null),
                  })}
                >
                  <option value="every">Off every week</option>
                  <option value="selected">Off on selected weeks</option>
                </select>
                {rule && (
                  <div className="chip-row" role="group" aria-label={`${name}s off each month`}>
                    {WEEK_OF_MONTH_LABELS.map((label, index) => {
                      const week = index + 1;
                      const checked = rule.weeks.includes(week);
                      return (
                        <label key={label} className={`chip${checked ? ' is-on' : ''}`} title={`${label} ${name} of the month`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={checked && rule.weeks.length === 1}
                            onChange={() => toggleWeek(day, week)}
                          />
                          {label}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <p className="hint">
        Days outside the working week never consume balance. For alternate week-offs, choose which weeks of the month are off, for example the 2nd and 4th Saturday.
      </p>
    </fieldset>
  );
}
