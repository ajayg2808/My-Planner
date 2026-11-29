import { useState } from 'react';
import { REGION_PROFILES, getProfile } from '../data/holidayProfiles';
import { completeOnboarding, updateSettings } from '../data/repository';
import { MONTH_NAMES, WEEKDAY_NAMES } from '../domain/date';
import { MAX_DISPLAY_NAME_LENGTH, truncateDisplayName } from '../domain/displayName';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';
import { Modal } from './Modal';

export function Onboarding({ year, onDone }: { year: number; onDone: () => void }) {
  const { settings } = usePlanner();
  const { notify } = useToast();
  const [regionCode, setRegionCode] = useState('NONE');
  const [workingWeek, setWorkingWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [planYearStartMonth, setPlanYearStartMonth] = useState(1);
  const [defaultDisplayName] = useState(() => truncateDisplayName(settings.displayName?.trim() || `planmate${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`));
  const [displayName, setDisplayName] = useState(defaultDisplayName);

  const skip = async () => {
    try {
      if (!settings.displayName?.trim()) await updateSettings({ displayName: defaultDisplayName });
    } catch {
      notify('Could not save the display name. You can set it in Settings.', 'warning');
    } finally {
      onDone();
    }
  };

  const toggleDay = (day: number) =>
    setWorkingWeek((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort((a, b) => a - b),
    );

  return (
    <Modal
      title="Set up your year"
      description="Set up your planner. You can change these settings later."
      onClose={() => void skip()}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="button" onClick={() => void skip()}>
            Use Default
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={async () => {
              await completeOnboarding({ displayName: displayName.trim() || defaultDisplayName, regionCode, workingWeek, planYearStartMonth, year });
              onDone();
            }}
          >
            Start planning
          </button>
        </>
      }
    >
      <div className="onboarding-privacy">
        <strong>Private by default</strong>
        <p>Your planner data is saved only in this browser on this device. It is not sent to or stored on a server.</p>
      </div>
      <div className="onboarding-form">
        <label className="field">
          <span>Display name</span>
          <input
            type="text"
            maxLength={MAX_DISPLAY_NAME_LENGTH}
            value={displayName}
            placeholder={defaultDisplayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </label>

        <label className="field">
          <span>Public holiday region</span>
          <select
            value={regionCode}
            onChange={(event) => {
              setRegionCode(event.target.value);
              setWorkingWeek(getProfile(event.target.value).workingWeek);
            }}
          >
            {REGION_PROFILES.map((profile) => (
              <option key={profile.code} value={profile.code}>
                {profile.code === 'NONE' ? 'No public holidays' : profile.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Plan year starts in</span>
          <select value={planYearStartMonth} onChange={(event) => setPlanYearStartMonth(Number(event.target.value))}>
            {MONTH_NAMES.map((name, index) => (
              <option key={name} value={index + 1}>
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
            <label key={name} className={`chip${workingWeek.includes(index) ? ' is-on' : ''}`}>
              <input type="checkbox" checked={workingWeek.includes(index)} onChange={() => toggleDay(index)} />
              {name.slice(0, 3)}
            </label>
          ))}
        </div>
      </fieldset>
    </Modal>
  );
}
