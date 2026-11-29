import { useState } from 'react';
import { deleteEntry } from '../data/repository';
import { eachDay, formatDays, formatRange, lengthInDays } from '../domain/date';
import { countEntryDays } from '../domain/entries';
import type { Entry } from '../domain/types';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';

interface EntryListPanelProps {
  onEdit: (entry: Entry) => void;
  onFocusDates: (dates: string[] | null) => void;
}

export function EntryListPanel({ onEdit, onFocusDates }: EntryListPanelProps) {
  const { yearEntries, typeById, calendar, settings } = usePlanner();
  const { notify } = useToast();
  const [filterType, setFilterType] = useState('all');

  const visible = yearEntries.filter((entry) => filterType === 'all' || entry.typeId === filterType);
  const types = [...new Set(yearEntries.map((entry) => entry.typeId))];

  return (
    <section className="panel" aria-label="Entries">
      <header className="panel__header">
        <h3>Entries ({visible.length})</h3>
        <select
          value={filterType}
          onChange={(event) => {
            onFocusDates(null);
            setFilterType(event.target.value);
          }}
          aria-label="Filter by type"
        >
          <option value="all">All types</option>
          {types.map((typeId) => (
            <option key={typeId} value={typeId}>
              {typeById.get(typeId)?.name ?? typeId}
            </option>
          ))}
        </select>
      </header>

      {visible.length === 0 ? (
        <p className="panel__summary">No entries yet. Drag across the grid to plan your first break.</p>
      ) : (
        <ul className="entry-list">
          {visible.map((entry) => {
            const type = typeById.get(entry.typeId);
            return (
              <li
                key={entry.id}
                className={`entry-row${entry.status === 'tentative' ? ' is-tentative' : ''}`}
                onMouseEnter={() => onFocusDates(eachDay(entry.start, entry.end))}
                onMouseLeave={() => onFocusDates(null)}
              >
                <span className="swatch" style={{ background: type?.color }} aria-hidden="true" />
                <div className="entry-row__main">
                  <span className="entry-row__range">{formatRange(entry.start, entry.end, settings.dateFormat)}</span>
                  <span className="entry-row__meta">
                    {type?.name ?? entry.typeId} · {formatDays(countEntryDays(entry, calendar))} working day(s) ·{' '}
                    {lengthInDays(entry.start, entry.end)} calendar day(s)
                    {entry.status === 'tentative' && <span className="tag">tentative</span>}
                  </span>
                  {(entry.destination || entry.note) && (
                    <span className="entry-row__note">{[entry.destination, entry.note].filter(Boolean).join(' · ')}</span>
                  )}
                </div>
                <div className="entry-row__actions">
                  <button type="button" className="button button--small" onClick={() => onEdit(entry)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="button button--small button--danger"
                    onClick={async () => {
                      onFocusDates(null);
                      await deleteEntry(entry.id);
                      notify('Entry deleted.', 'success');
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
