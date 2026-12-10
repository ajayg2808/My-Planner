import { Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { getProfile, REGION_PROFILES } from '../data/holidayProfiles';
import {
  addCustomHoliday,
  changeRegion,
  copyHolidays,
  deleteHoliday,
  setHolidaySelected,
  setHolidayHidden,
  stopHolidayCopy,
  updateHoliday,
  updateSettings,
} from '../data/repository';
import { formatDate, isValidISO, WEEKDAY_SHORT, weekday } from '../domain/date';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';
import { Modal } from './Modal';

export function HolidaysDialog({ onClose }: { onClose: () => void }) {
  const { holidays, range, settings } = usePlanner();
  const { notify } = useToast();
  const [date, setDate] = useState(range.start);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'company' | 'festival'>('company');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copyIds, setCopyIds] = useState<string[]>([]);
  const [copyMode, setCopyMode] = useState<'next' | 'future'>('next');
  const nameInput = useRef<HTMLInputElement>(null);

  const profile = getProfile(settings.regionCode);
  const inYear = holidays
    .filter((holiday) => holiday.date >= range.start && holiday.date <= range.end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const copyable = inYear.filter((holiday) => !holiday.hidden);
  const selectedIds = copyable.filter((holiday) => copyIds.includes(holiday.id)).map((holiday) => holiday.id);

  const onRegionChange = async (regionCode: string) => {
    setEditingId(null);
    setName('');
    setCopyIds([]);
    const selectedProfile = getProfile(regionCode);
    await changeRegion(regionCode, range.year);
    await updateSettings({ workingWeek: selectedProfile.workingWeek, weekOffRules: [] });
    notify(`Loaded holidays for ${selectedProfile.name}.`, 'success');
  };

  return (
    <Modal
      title={`Holidays · ${range.label}`}
      description={profile.note ?? `Region profile: ${profile.name}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <span className="hint">Import or export holiday files from Import/ Export.</span>
          <span className="spacer" />
          <button type="button" className="button button--primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="dialog-tools__group">
        <div className="dialog-tools__row dialog-tools__row--region">
          <select aria-label="Holiday type" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            <option value="company">Company holiday</option>
            <option value="festival">Optional festival</option>
          </select>
          <select
            value={settings.regionCode}
            aria-label="Holiday region"
            onChange={(event) => void onRegionChange(event.target.value)}
          >
            {REGION_PROFILES.map((region) => (
              <option key={region.code} value={region.code}>
                {region.name}
              </option>
            ))}
          </select>
        </div>
        <div className="dialog-tools__row dialog-tools__row--entry">
          <input type="date" aria-label="Holiday date" value={date} min={range.start} max={range.end} onChange={(event) => setDate(event.target.value)} />
          <input
            type="text"
            ref={nameInput}
            value={name}
            placeholder={kind === 'festival' ? 'Festival name' : 'Company holiday name'}
            aria-label="Holiday name"
            onChange={(event) => setName(event.target.value)}
          />
          <div className="holiday-form__actions">
            <button
              type="button"
              className={`button button--small ${editingId ? 'button--primary' : 'button--success'}`}
              disabled={saving || (!editingId && settings.regionCode === 'NONE') || !name.trim() || !isValidISO(date) || date < range.start || date > range.end}
              onClick={async () => {
                setSaving(true);
                try {
                  if (editingId) {
                    if (!(await updateHoliday(editingId, { date, name, optional: kind === 'festival' }))) {
                      notify('Could not update the holiday.', 'warning');
                      return;
                    }
                    setEditingId(null);
                    notify('Holiday updated.', 'success');
                  } else {
                    await addCustomHoliday(date, name.trim(), settings.regionCode, kind === 'festival');
                    notify(`${kind === 'festival' ? 'Optional festival' : 'Company holiday'} added for ${profile.name}.`, 'success');
                  }
                  setName('');
                } catch {
                  notify('Could not save the holiday. Please try again.', 'danger');
                } finally {
                  setSaving(false);
                }
              }}
            >
              {editingId ? 'Save changes' : kind === 'festival' ? 'Add festival' : 'Add holiday'}
            </button>
            {editingId && <button type="button" className="button button--small button--danger-outline" disabled={saving} onClick={() => { setEditingId(null); setName(''); }}>Cancel</button>}
          </div>
        </div>
      </div>

      <hr className="dialog-tools__divider" />

      {inYear.length === 0 ? (
        <p className="panel__summary">
          No public holidays in this plan year. Pick a region profile in Settings or add your own above.
        </p>
      ) : (
        <>
        <div className="holiday-copy">
          <label className="holiday-option">
            <input type="checkbox" checked={copyable.length > 0 && selectedIds.length === copyable.length} disabled={copyable.length === 0} onChange={(event) => setCopyIds(event.target.checked ? copyable.map((holiday) => holiday.id) : [])} />
            <span>Select all</span>
          </label>
          <select aria-label="Copy holidays to" value={copyMode} onChange={(event) => setCopyMode(event.target.value as typeof copyMode)}>
            <option value="next">Next year</option>
            <option value="future">Every future year</option>
          </select>
          <button type="button" className="button button--small holiday-copy__button" disabled={saving || selectedIds.length === 0} onClick={async () => {
            setSaving(true);
            try {
              const result = await copyHolidays(selectedIds, copyMode);
              setCopyIds([]);
              const message = copyMode === 'future'
                ? `${result.copied} holiday(s) set to repeat in future years.`
                : `${result.copied} holiday(s) copied to next year.`;
              notify(result.skipped ? `${message} ${result.skipped} skipped (invalid or already present).` : message, result.skipped ? 'warning' : 'success');
            } catch {
              notify('Could not copy holidays. Please try again.', 'danger');
            } finally {
              setSaving(false);
            }
          }}>Copy selected{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}</button>
        </div>
        <p className="hint holiday-copy__hint">Dates may change each year. Review copied festival dates; February 29 is skipped in non-leap years.</p>
        <ul className="holiday-list holiday-list--editable">
          {inYear.map((holiday) => (
            <li key={holiday.id} className={holiday.hidden ? 'is-hidden' : undefined}>
              <button
                type="button"
                className="icon-button holiday-list__edit"
                aria-label={`Edit ${holiday.name}`}
                title={`Edit ${holiday.name}`}
                onClick={() => {
                  setEditingId(holiday.id);
                  setDate(holiday.date);
                  setName(holiday.name);
                  setKind(holiday.optional ? 'festival' : 'company');
                  nameInput.current?.focus();
                }}
              >
                <Pencil size={16} aria-hidden="true" />
              </button>
              <input
                type="checkbox"
                className="holiday-list__copy-select"
                aria-label={`Select ${holiday.name} to copy`}
                checked={selectedIds.includes(holiday.id)}
                disabled={holiday.hidden}
                onChange={(event) => setCopyIds((current) => event.target.checked ? [...current, holiday.id] : current.filter((id) => id !== holiday.id))}
              />
              <span className="holiday-list__date">
                {WEEKDAY_SHORT[weekday(holiday.date)]} {formatDate(holiday.date, settings.dateFormat)}
              </span>
              <div className="holiday-list__name">{holiday.name}</div>
              <span className={`tag holiday-list__tag${holiday.source === 'custom' ? ' tag--custom' : ''}`}>
                {holiday.optional ? 'Festival · optional' : holiday.source === 'custom' ? 'Company' : 'Public'}
              </span>
              <div className="holiday-list__actions">
                {holiday.optional && (
                  <label className="holiday-option">
                    <input
                      type="checkbox"
                      checked={holiday.selected ?? false}
                      aria-label={`Take ${holiday.name} off`}
                      onChange={(event) => void setHolidaySelected(holiday.id, event.target.checked)}
                    />
                    <span>Take off</span>
                  </label>
                )}
                {settings.holidayCopyRules?.some((rule) => rule.id === (holiday.recurrenceId ?? holiday.id)) && (
                  <button type="button" className="button button--small" disabled={saving} onClick={async () => {
                    try {
                      await stopHolidayCopy(holiday.recurrenceId ?? holiday.id);
                      notify('Future repetitions stopped. Existing copies remain.', 'success');
                    } catch {
                      notify('Could not stop repeating this holiday.', 'danger');
                    }
                  }}>Stop repeat</button>
                )}
                <button
                  type="button"
                  className="button button--small"
                  onClick={() => void setHolidayHidden(holiday.id, !holiday.hidden)}
                >
                  {holiday.hidden ? 'Restore' : 'Hide'}
                </button>
                <button
                  type="button"
                  className="button button--small button--danger"
                  onClick={() => void deleteHoliday(holiday.id)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
    </Modal>
  );
}
