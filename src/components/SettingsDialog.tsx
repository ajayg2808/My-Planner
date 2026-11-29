import { useEffect, useRef, useState } from 'react';
import { REGION_PROFILES, getProfile } from '../data/holidayProfiles';
import {
  changeRegion,
  ensureYearData,
  resetEverything,
  updateSettings,
} from '../data/repository';
import { readableTextColor } from '../domain/color';
import { formatDate, MONTH_NAMES, WEEKDAY_NAMES, WEEKDAY_SHORT, weekday } from '../domain/date';
import { MAX_DISPLAY_NAME_LENGTH } from '../domain/displayName';
import { leaveLabelColor, parseLeaveLabels } from '../domain/leaveLabels';
import { bridgeRuleForType } from '../domain/opportunities';
import type { Settings } from '../domain/types';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';
import { Modal } from './Modal';

export function SettingsDialog({ onClose, onReset, onEditCategories, onEditHolidays, initialSection }: {
  onClose: () => void;
  onReset: () => void;
  onEditCategories: () => void;
  onEditHolidays: () => void;
  initialSection: 'categories' | 'holidays' | null;
}) {
  const { settings, types, year, holidays, range } = usePlanner();
  const { notify } = useToast();
  const [confirmReset, setConfirmReset] = useState(false);
  const [displayName, setDisplayName] = useState(settings.displayName ?? '');
  const [categoriesOpen, setCategoriesOpen] = useState(initialSection === 'categories');
  const [holidaysOpen, setHolidaysOpen] = useState(initialSection === 'holidays');
  const returnEditRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (initialSection) returnEditRef.current?.focus();
  }, [initialSection]);

  const patch = (values: Partial<Settings>) => void updateSettings(values);

  const toggleWorkingDay = (day: number) => {
    const current = new Set(settings.workingWeek);
    if (current.has(day)) current.delete(day);
    else current.add(day);
    patch({ workingWeek: [...current].sort((a, b) => a - b) });
  };

  const onRegionChange = async (code: string) => {
    await changeRegion(code, year);
    const profile = getProfile(code);
    await updateSettings({ workingWeek: profile.workingWeek });
    notify(`Loaded public holidays for ${profile.name}.`, 'success');
  };

  const yearHolidays = holidays
    .filter((holiday) => holiday.date >= range.start && holiday.date <= range.end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const festivalColor = types.find((type) => type.festivalOnly)?.color ?? '#ac8d15';

  return (
    <Modal
      title="Settings"
      description="Everything is stored on this device only."
      size="lg"
      scrollable
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="button button--danger"
            onClick={async () => {
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              await resetEverything();
              notify('All local planner data was deleted.', 'warning');
              onReset();
              onClose();
            }}
          >
            {confirmReset ? 'Click again to erase everything' : 'Reset all data'}
          </button>
          <span className="spacer" />
          <button type="button" className="button button--primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="form-grid">
        <label className="field">
          <span>Display name</span>
          <input
            type="text"
            maxLength={MAX_DISPLAY_NAME_LENGTH}
            value={displayName}
            placeholder="User"
            onChange={(event) => setDisplayName(event.target.value)}
            onBlur={(event) => {
              const name = event.target.value.trim();
              if (name === (settings.displayName ?? '').trim()) return;
              if (name.length > MAX_DISPLAY_NAME_LENGTH) {
                notify(`Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`, 'warning');
                setDisplayName(settings.displayName ?? '');
                return;
              }
              patch({ displayName: name });
            }}
          />
        </label>

        <label className="field">
          <span>Region profile</span>
          <select value={settings.regionCode} onChange={(event) => void onRegionChange(event.target.value)}>
            {REGION_PROFILES.map((profile) => (
              <option key={profile.code} value={profile.code}>
                {profile.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Plan year starts in</span>
          <select
            value={settings.planYearStartMonth}
            onChange={async (event) => {
              await updateSettings({ planYearStartMonth: Number(event.target.value) });
              await ensureYearData(year);
            }}
          >
            {MONTH_NAMES.map((name, index) => (
              <option key={name} value={index + 1}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Date format</span>
          <select
            value={settings.dateFormat}
            onChange={(event) => patch({ dateFormat: event.target.value as Settings['dateFormat'] })}
          >
            <option value="iso">2026-08-12</option>
            <option value="dmy">12.08.2026</option>
            <option value="mdy">08/12/2026</option>
            <option value="long">12 Aug 2026</option>
          </select>
        </label>

        <label className="field">
          <span>Theme</span>
          <select value={settings.theme} onChange={(event) => patch({ theme: event.target.value as Settings['theme'] })}>
            <option value="system">Follow system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>

        <label className="field">
          <span>Max leave days per suggestion</span>
          <input
            type="number"
            min={1}
            max={10}
            value={settings.maxLeaveDaysPerSuggestion}
            onChange={(event) =>
              patch({ maxLeaveDaysPerSuggestion: Math.min(Math.max(Number(event.target.value) || 1, 1), 10) })
            }
          />
        </label>

        <label className="field">
          <span>First day of week</span>
          <select value={settings.firstDayOfWeek} onChange={(event) => patch({ firstDayOfWeek: Number(event.target.value) })}>
            {WEEKDAY_NAMES.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="fieldset">
        <legend>Working week</legend>
        <div className="chip-row">
          {WEEKDAY_NAMES.map((name, index) => (
            <label key={name} className={`chip${settings.workingWeek.includes(index) ? ' is-on' : ''}`}>
              <input
                type="checkbox"
                checked={settings.workingWeek.includes(index)}
                onChange={() => toggleWorkingDay(index)}
              />
              {name.slice(0, 3)}
            </label>
          ))}
        </div>
        <p className="hint">Days outside the working week never consume balance.</p>
      </fieldset>

      <fieldset className="fieldset">
        <legend>Balance rules</legend>
        <label className="field field--check">
          <input
            type="checkbox"
            checked={settings.countTentativeAgainstBalance}
            onChange={(event) => patch({ countTentativeAgainstBalance: event.target.checked })}
          />
          <span>Count tentative entries against the balance</span>
        </label>
      </fieldset>

      <details className="fieldset fieldset--collapsible" open={categoriesOpen} onToggle={(event) => setCategoriesOpen(event.currentTarget.open)}>
        <summary>Leave Categories</summary>
        <button type="button" className="button button--small fieldset__edit" onClick={onEditCategories} aria-label="Edit leave categories" ref={initialSection === 'categories' ? returnEditRef : undefined}>
          Edit
        </button>
        <ul className="settings-category-list">
          {types.map((type) => {
            const labels = parseLeaveLabels(type.leaveLabel ?? (type.countsAgainstBalance ? 'paid' : undefined));
            const bridgeRule = bridgeRuleForType(type);
            return (
              <li key={type.id}>
                <span className="swatch" style={{ background: type.color }} aria-hidden="true" />
                <span className="settings-category-list__name">{type.name}</span>
                <span className="settings-category-list__labels">
                  {labels.map((label) => {
                    const standard = label.toLowerCase();
                    const style = standard === 'paid' || standard === 'unpaid' ? standard : 'custom';
                    const color = leaveLabelColor(type, label, settings.leaveLabelColors);
                    return (
                      <span
                        key={label}
                        className={`tag balance__label balance__label--${style}`}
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
                <span className="settings-category-list__balance">
                  <span className="tag">
                    {type.countsAgainstBalance ? '#balance-tracked' : '#balance-not-tracked'}
                  </span>
                  <span className="tag">
                    #rule-{bridgeRule}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </details>

      <details className="fieldset fieldset--collapsible" open={holidaysOpen} onToggle={(event) => setHolidaysOpen(event.currentTarget.open)}>
        <summary>Holidays</summary>
        <button type="button" className="button button--small fieldset__edit" onClick={onEditHolidays} aria-label="Edit holidays" ref={initialSection === 'holidays' ? returnEditRef : undefined}>
          Edit
        </button>
        {yearHolidays.length > 0 ? (
          <ul className="holiday-list settings-holiday-list">
            {yearHolidays.map((holiday) => (
              <li key={holiday.id} className={holiday.hidden ? 'is-hidden' : undefined}>
                <span className="holiday-list__date">
                  {WEEKDAY_SHORT[weekday(holiday.date)]} {formatDate(holiday.date, settings.dateFormat)}
                </span>
                <span className="settings-holiday-list__name">{holiday.name}</span>
                <span className={`tag tag--holiday-${holiday.optional ? 'festival' : holiday.source === 'custom' ? 'company' : 'public'}`}>
                  {holiday.optional ? 'Festival' : holiday.source === 'custom' ? 'Company' : 'Public'}
                </span>
                {holiday.optional && holiday.selected && (
                  <span className="tag" style={{ backgroundColor: festivalColor, borderColor: festivalColor, color: readableTextColor(festivalColor) }}>
                    Taken
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="panel__summary">No holidays are loaded for this region and plan year.</p>
        )}
      </details>
    </Modal>
  );
}
