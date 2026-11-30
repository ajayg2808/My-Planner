import { useState } from 'react';
import { readFileAsText } from '../data/files';
import { addTeamMember, removeTeamMember } from '../data/repository';
import { decodeSharedPlan, buildSharedPlan, encodeSharedPlan } from '../data/share';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';
import { Modal } from './Modal';

const MEMBER_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#6366f1', '#d946ef'];

export function TeamDialog({ onClose }: { onClose: () => void }) {
  const { team, yearEntries, types, range, settings } = usePlanner();
  const { notify } = useToast();
  const [value, setValue] = useState('');

  const addFromToken = async (raw: string) => {
    const token = raw.includes('share=') ? raw.split('share=')[1].split(/[&\s]/)[0] : raw.trim();
    try {
      const plan = decodeSharedPlan(token);
      await addTeamMember(plan.name || 'Colleague', MEMBER_COLORS[team.length % MEMBER_COLORS.length], plan);
      setValue('');
      notify(`Added ${plan.name || 'colleague'} to the team view.`, 'success');
    } catch {
      notify('That does not look like a valid share link.', 'danger');
    }
  };

  return (
    <Modal
      title="Team view"
      description="Paste colleagues' share links to overlay their plans. Everything stays on this device."
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="button button--small"
            onClick={async () => {
              const plan = buildSharedPlan({
                name: 'Me',
                year: range.year,
                detailed: false,
                entries: yearEntries,
                types,
                workingWeek: settings.workingWeek,
                weekOffRules: settings.weekOffRules,
              });
              await navigator.clipboard.writeText(encodeSharedPlan(plan)).catch(() => undefined);
              notify('Your availability token was copied — send it to your team.', 'success');
            }}
          >
            Copy my availability token
          </button>
          <span className="spacer" />
          <button type="button" className="button button--primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="dialog-tools__group">
        <input
          type="text"
          value={value}
          placeholder="Paste a share link or token"
          aria-label="Share link or token"
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="button" className="button button--small" disabled={!value.trim()} onClick={() => void addFromToken(value)}>
          Add member
        </button>
        <label className="button button--small">
          From file
          <input
            type="file"
            accept=".txt,.json,text/plain"
            hidden
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (file) await addFromToken((await readFileAsText(file)).trim());
              event.target.value = '';
            }}
          />
        </label>
      </div>

      {team.length === 0 ? (
        <p className="panel__summary">No colleagues added yet.</p>
      ) : (
        <ul className="team-list">
          {team.map((member) => (
            <li key={member.id}>
              <span className="swatch" style={{ background: member.color }} aria-hidden="true" />
              <span className="team-list__name">{member.name}</span>
              <span className="team-list__meta">
                {member.plan.entries.length} entries · {member.plan.detailed ? 'detailed' : 'availability only'} ·{' '}
                {member.plan.year}
              </span>
              <button type="button" className="button button--small button--danger" onClick={() => void removeTeamMember(member.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
