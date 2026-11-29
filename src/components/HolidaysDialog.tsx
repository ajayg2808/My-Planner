import { useState } from 'react';
import { getProfile, REGION_PROFILES } from '../data/holidayProfiles';
import {
  addCustomHoliday,
  changeRegion,
  deleteHoliday,
  renameHoliday,
  setHolidaySelected,
  setHolidayHidden,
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

  const profile = getProfile(settings.regionCode);
  const inYear = holidays
    .filter((holiday) => holiday.date >= range.start && holiday.date <= range.end)
    .sort((a, b) => a.date.localeCompare(b.date));

  const onRegionChange = async (regionCode: string) => {
    const selectedProfile = getProfile(regionCode);
    await changeRegion(regionCode, range.year);
    await updateSettings({ workingWeek: selectedProfile.workingWeek });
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
            value={name}
            placeholder={kind === 'festival' ? 'Festival name' : 'Company holiday name'}
            aria-label="Holiday name"
            onChange={(event) => setName(event.target.value)}
          />
          <button
            type="button"
            className="button button--small button--success"
            disabled={settings.regionCode === 'NONE' || !name.trim() || !isValidISO(date)}
            onClick={async () => {
              await addCustomHoliday(date, name.trim(), settings.regionCode, kind === 'festival');
              setName('');
              notify(
                `${kind === 'festival' ? 'Optional festival' : 'Company holiday'} added for ${profile.name}.`,
                'success',
              );
            }}
          >
            {kind === 'festival' ? 'Add festival' : 'Add holiday'}
          </button>
        </div>
      </div>

      <hr className="dialog-tools__divider" />

      {inYear.length === 0 ? (
        <p className="panel__summary">
          No public holidays in this plan year. Pick a region profile in Settings or add your own above.
        </p>
      ) : (
        <ul className="holiday-list holiday-list--editable">
          {inYear.map((holiday) => (
            <li key={holiday.id} className={holiday.hidden ? 'is-hidden' : undefined}>
              <span className="holiday-list__date">
                {WEEKDAY_SHORT[weekday(holiday.date)]} {formatDate(holiday.date, settings.dateFormat)}
              </span>
              <div className="holiday-list__name" data-value={holiday.name}>
                <textarea
                  rows={1}
                  value={holiday.name}
                  aria-label={`Name of holiday on ${holiday.date}`}
                  onChange={(event) => void renameHoliday(holiday.id, event.target.value)}
                />
              </div>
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
      )}
    </Modal>
  );
}
