import { useMemo, useState } from 'react';
import { deleteEntry, saveEntry, shiftEntry, splitEntryAt, type EntryDraft } from '../data/repository';
import { addDays, eachDay, formatDays, formatRange, isValidISO, rangesOverlap } from '../domain/date';
import { countEntryDays, findOverlaps } from '../domain/entries';
import type { Entry, EntryStatus, ISODate } from '../domain/types';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';
import { Modal } from './Modal';

interface EntryDialogProps {
  draft: EntryDraft;
  /** The dates that were clicked or dragged; entries overlapping them are listed for quick editing. */
  contextRange: { start: ISODate; end: ISODate };
  /** Switch the dialog to an existing entry, or to a blank new entry when `null`. */
  onSelectEntry: (entry: Entry | null) => void;
  onClose: () => void;
}

export function EntryDialog({ draft, contextRange, onSelectEntry, onClose }: EntryDialogProps) {
  const { types, entries, calendar, balanceByType, typeById, settings } = usePlanner();
  const { notify } = useToast();
  const [start, setStart] = useState<ISODate>(draft.start);
  const [end, setEnd] = useState<ISODate>(draft.end);
  const entryTypes = types.filter(
    (type) => !type.festivalOnly || type.id === draft.typeId || calendar.holidays.get(start)?.optional,
  );
  const [typeId, setTypeId] = useState(draft.typeId || entryTypes[0]?.id || '');
  const [halfDayStart, setHalfDayStart] = useState(draft.halfDayStart ?? false);
  const [halfDayEnd, setHalfDayEnd] = useState(draft.halfDayEnd ?? false);
  const [status, setStatus] = useState<EntryStatus>(draft.status ?? 'confirmed');
  const [destination, setDestination] = useState(draft.destination ?? '');
  const [note, setNote] = useState(draft.note ?? '');
  const [splitAt, setSplitAt] = useState<ISODate>('');
  const [error, setError] = useState('');

  const isEditing = Boolean(draft.id);
  const pairedFieldClass = isEditing ? 'field' : 'field field--paired';
  const validRange = isValidISO(start) && isValidISO(end) && start <= end;

  const candidate = useMemo<Entry>(
    () => ({
      id: draft.id ?? 'draft',
      typeId,
      start,
      end: end < start ? start : end,
      halfDayStart,
      halfDayEnd: start === end ? false : halfDayEnd,
      status,
      note,
      destination,
      createdAt: 0,
      updatedAt: 0,
    }),
    [draft.id, typeId, start, end, halfDayStart, halfDayEnd, status, note, destination],
  );

  const workingDays = validRange ? countEntryDays(candidate, calendar) : 0;
  const overlaps = useMemo(() => findOverlaps(candidate, entries), [candidate, entries]);
  const balance = balanceByType.get(typeId);
  const type = typeById.get(typeId);
  const previousDays = useMemo(() => {
    if (!draft.id) return 0;
    const existing = entries.find((entry) => entry.id === draft.id);
    return existing && existing.typeId === typeId ? countEntryDays(existing, calendar) : 0;
  }, [draft.id, entries, typeId, calendar]);

  const countsNow = status === 'confirmed' || settings.countTentativeAgainstBalance;
  const remainingAfterSave =
    balance && type?.countsAgainstBalance ? balance.remaining + previousDays - (countsNow ? workingDays : 0) : null;

  const splitOptions = validRange && start !== end ? eachDay(addDays(start, 1), end) : [];

  const contextEntries = useMemo(
    () =>
      entries
        .filter((entry) => rangesOverlap(entry.start, entry.end, contextRange.start, contextRange.end))
        .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)),
    [entries, contextRange.start, contextRange.end],
  );

  const onSave = async () => {
    if (!validRange) {
      setError('Enter a valid start and end date.');
      return;
    }
    if (overlaps.sameType.length > 0) {
      setError('This range overlaps another entry of the same type. Adjust the dates or edit that entry.');
      return;
    }
    if (type?.festivalOnly && (start !== end || !calendar.holidays.get(start)?.optional)) {
      setError('Festival Holiday can only be used on a listed optional festival date.');
      return;
    }
    try {
      await saveEntry({
        id: draft.id,
        typeId,
        start,
        end,
        halfDayStart,
        halfDayEnd: start === end ? false : halfDayEnd,
        status,
        destination,
        note,
      });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this entry.');
      return;
    }
    notify(isEditing ? 'Entry updated.' : 'Entry added.', 'success');
    onClose();
  };

  const onDelete = async () => {
    if (!draft.id) return;
    await deleteEntry(draft.id);
    notify('Entry deleted.', 'success');
    onClose();
  };

  const onSplit = async () => {
    if (!draft.id || !splitAt) return;
    const ok = await splitEntryAt(draft.id, splitAt);
    notify(ok ? 'Entry split in two.' : 'Could not split at that date.', ok ? 'success' : 'warning');
    if (ok) onClose();
  };

  const onMove = async (days: number) => {
    if (draft.id) {
      await shiftEntry(draft.id, days);
      notify(`Entry moved by ${days > 0 ? '+' : ''}${days} day${Math.abs(days) === 1 ? '' : 's'}.`, 'success');
      onClose();
      return;
    }
    setStart(addDays(start, days));
    setEnd(addDays(end, days));
  };

  return (
    <Modal
      title={isEditing ? 'Edit entry' : 'New entry'}
      description={validRange ? `${formatDays(workingDays)} working day(s) consumed` : undefined}
      onClose={onClose}
      footer={
        <>
          {isEditing && (
            <button type="button" className="button button--danger" onClick={onDelete}>
              Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button button--primary" onClick={onSave} disabled={!validRange}>
            {isEditing ? 'Save changes' : 'Add entry'}
          </button>
        </>
      }
    >
      {contextEntries.length > 0 && (
        <section className="existing-entries" aria-label="Existing entries">
          <div className="existing-entries__head">
            <h3>Existing entries · {formatRange(contextRange.start, contextRange.end, settings.dateFormat)}</h3>
            {isEditing && (
              <button type="button" className="button button--small" onClick={() => onSelectEntry(null)}>
                + New entry
              </button>
            )}
          </div>
          <ul className="existing-entries__list">
            {contextEntries.map((entry) => {
              const entryType = typeById.get(entry.typeId);
              const isCurrent = entry.id === draft.id;
              return (
                <li
                  key={entry.id}
                  className={`existing-entries__item${isCurrent ? ' is-current' : ''}${entry.status === 'tentative' ? ' is-tentative' : ''}`}
                >
                  <span className="swatch" style={{ background: entryType?.color }} aria-hidden="true" />
                  <div className="existing-entries__main">
                    <span className="existing-entries__name">
                      {entryType?.name ?? entry.typeId}
                      {entry.status === 'tentative' && <span className="tag">tentative</span>}
                    </span>
                    <span className="existing-entries__meta">
                      {formatRange(entry.start, entry.end, settings.dateFormat)} ·{' '}
                      {formatDays(countEntryDays(entry, calendar))} working day(s)
                      {(entry.destination || entry.note) && ` · ${[entry.destination, entry.note].filter(Boolean).join(' · ')}`}
                    </span>
                  </div>
                  {isCurrent ? (
                    <span className="tag">editing</span>
                  ) : (
                    <button
                      type="button"
                      className="button button--small"
                      onClick={() => onSelectEntry(entry)}
                      aria-label={`Edit ${entryType?.name ?? 'entry'} ${formatRange(entry.start, entry.end, settings.dateFormat)}`}
                    >
                      Edit
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!isEditing && <p className="hint">Pick Edit to change one of these, or fill in the form below to add another entry.</p>}
        </section>
      )}

      <div className="form-grid">
        <label className={pairedFieldClass}>
          <span>Type</span>
          <select value={typeId} onChange={(event) => setTypeId(event.target.value)}>
            {entryTypes.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
                {option.countsAgainstBalance ? '' : ' (no balance)'}
              </option>
            ))}
          </select>
        </label>

        <label className={pairedFieldClass}>
          <span>Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value as EntryStatus)}>
            <option value="confirmed">Confirmed</option>
            <option value="tentative">Tentative</option>
          </select>
        </label>

        <label className={pairedFieldClass}>
          <span>Start</span>
          <input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
        </label>

        <label className={pairedFieldClass}>
          <span>End</span>
          <input type="date" value={end} min={start} onChange={(event) => setEnd(event.target.value)} />
        </label>

        <label className="field field--check">
          <input type="checkbox" checked={halfDayStart} onChange={(event) => setHalfDayStart(event.target.checked)} />
          <span>Half day on the first day</span>
        </label>

        <label className="field field--check">
          <input
            type="checkbox"
            checked={halfDayEnd}
            disabled={start === end}
            onChange={(event) => setHalfDayEnd(event.target.checked)}
          />
          <span>Half day on the last day</span>
        </label>

        <label className="field field--wide">
          <span>Destination (optional)</span>
          <input
            type="text"
            value={destination}
            maxLength={120}
            placeholder="Lisbon"
            onChange={(event) => setDestination(event.target.value)}
          />
        </label>

        <label className="field field--wide">
          <span>Note (optional)</span>
          <textarea value={note} rows={2} maxLength={500} onChange={(event) => setNote(event.target.value)} />
        </label>
      </div>

      <div className="stack">
        {error && <p className="alert alert--danger">{error}</p>}
        {overlaps.sameType.length > 0 && (
          <p className="alert alert--danger">
            Overlaps {overlaps.sameType.length} existing entry of the same type — same-type overlaps are not allowed.
          </p>
        )}
        {overlaps.otherType.length > 0 && (
          <p className="alert alert--warning">
            Heads up: this range overlaps {overlaps.otherType.length} entry of another type.
          </p>
        )}
        {remainingAfterSave !== null && remainingAfterSave < 0 && (
          <p className="alert alert--warning">
            This booking exceeds the remaining {type?.name.toLowerCase()} balance by{' '}
            {formatDays(Math.abs(remainingAfterSave))} day(s).
          </p>
        )}
        {remainingAfterSave !== null && remainingAfterSave >= 0 && (
          <p className="hint">
            {formatDays(remainingAfterSave)} {type?.name.toLowerCase()} day(s) would remain in this plan year.
          </p>
        )}
        {status === 'tentative' && !settings.countTentativeAgainstBalance && (
          <p className="hint">Tentative entries are excluded from balance totals in your settings.</p>
        )}
      </div>

      {!type?.festivalOnly && <div className="dialog-tools">
        <div className="dialog-tools__group dialog-tools__group--inline">
          <span className="dialog-tools__label">Move</span>
          <button type="button" className="button" onClick={() => onMove(-7)}>
            −1 week
          </button>
          <button type="button" className="button" onClick={() => onMove(-1)}>
            −1 day
          </button>
          <button type="button" className="button" onClick={() => onMove(1)}>
            +1 day
          </button>
          <button type="button" className="button" onClick={() => onMove(7)}>
            +1 week
          </button>
        </div>

        {isEditing && splitOptions.length > 0 && (
          <div className="dialog-tools__group">
            <span className="dialog-tools__label">Split</span>
            <select value={splitAt} onChange={(event) => setSplitAt(event.target.value)}>
              <option value="">Second part starts…</option>
              {splitOptions.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
            <button type="button" className="button button--small" onClick={onSplit} disabled={!splitAt}>
              Split
            </button>
          </div>
        )}
      </div>}
    </Modal>
  );
}
