import { useEffect, useRef, useState } from 'react';
import { createType, deleteType, ensureYearData, renameType, saveType, saveTypeLeaveLabels, setBalance } from '../data/repository';
import { MAX_LEAVE_LABELS } from '../domain/leaveLabels';
import { planYearOf } from '../domain/calendar';
import { suggestCategoryColor } from '../domain/color';
import { createId } from '../domain/entries';
import { bridgeRuleForType } from '../domain/opportunities';
import type { BridgeRule } from '../domain/types';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';
import { Modal } from './Modal';

export function BalanceManagementDialog({ onClose }: { onClose: () => void }) {
  const { types, entries, balanceByType, year, settings, today } = usePlanner();
  const currentYear = planYearOf(today, settings.planYearStartMonth);
  const projected = year > (settings.balanceCarryStartYear ?? currentYear);
  const { notify } = useToast();
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState(() => suggestCategoryColor(types.map((type) => type.color)));
  const [newCategoryLabel, setNewCategoryLabel] = useState('paid');
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [leaveLabelDrafts, setLeaveLabelDrafts] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [scrollToCategoryId, setScrollToCategoryId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const deleteConfirmRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (confirmDeleteId) deleteConfirmRef.current?.scrollIntoView({ block: 'start', inline: 'nearest' });
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!scrollToCategoryId) return;
    const category = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-type-id]') ?? [])]
      .find((element) => element.dataset.typeId === scrollToCategoryId);
    if (!category) return;
    category.scrollIntoView({ block: 'start', inline: 'nearest' });
    setScrollToCategoryId(null);
  }, [scrollToCategoryId, types, balanceByType]);

  return (
    <Modal
      title="Manage categories and allowances"
      description="Edit category details, labels, and yearly balances."
      size="lg"
      scrollable
      bodyClassName="stick-bottom"
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="button button--primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <details className="balance-management-rules">
        <summary>Bridge-day rules</summary>
        <p className="hint">Strict leave must be less than mandatory holidays and non-working days combined. Strict and flexible leave together may equal, but not exceed, that total.</p>
      </details>
      {projected && <p className="hint">Carry-over is calculated from the previous year's remaining balance. Entitlement is inherited until changed.</p>}
      {types.length === 0 && <p className="panel__summary">No categories yet.</p>}
      <ul className="balance-list balance-management-list" ref={listRef}>
        {types.map((type) => {
          const balance = balanceByType.get(type.id);
          if (!balance) return null;
          const entryCount = entries.filter((entry) => entry.typeId === type.id).length;

          return (
            <li key={type.id} className="balance balance--managed" data-type-id={type.id}>
              <input
                type="color"
                className="balance__managed-color"
                value={type.color}
                aria-label={`${type.name} color`}
                onChange={(event) => void saveType({ ...type, color: event.target.value })}
              />
              <div className="balance__managed-content">
                <div className="balance__managed-main">
                  <label className="field balance__managed-field">
                    <span>Category name</span>
                    <input
                      type="text"
                      value={nameDrafts[type.id] ?? type.name}
                      aria-label={`${type.name} category name`}
                      onChange={(event) => setNameDrafts((drafts) => ({ ...drafts, [type.id]: event.target.value }))}
                      onBlur={async (event) => {
                        const draft = event.currentTarget.value;
                        const name = draft.trim();
                        try {
                          if (!name) notify('Category name cannot be empty.', 'warning');
                          else if (name !== type.name && !(await renameType(type.id, name))) {
                            notify('Could not rename the category.', 'danger');
                          }
                        } catch {
                          notify('Could not rename the category. Please try again.', 'danger');
                        } finally {
                          setNameDrafts((drafts) => {
                            if (drafts[type.id] !== draft) return drafts;
                            const next = { ...drafts };
                            delete next[type.id];
                            return next;
                          });
                        }
                      }}
                    />
                  </label>
                  <label className="field balance__managed-field">
                    <span>Leave label</span>
                    <input
                    type="text"
                    value={leaveLabelDrafts[type.id] ?? type.leaveLabel ?? (type.countsAgainstBalance ? 'paid' : '')}
                    placeholder="Leave label"
                    aria-label={`${type.name} leave label`}
                    onChange={(event) =>
                      setLeaveLabelDrafts((drafts) => ({ ...drafts, [type.id]: event.target.value }))
                    }
                    onBlur={async (event) => {
                      const saved = await saveTypeLeaveLabels(type.id, event.currentTarget.value);
                      if (!saved) {
                        notify(
                          `A maximum of ${MAX_LEAVE_LABELS} unique labels is allowed. Existing labels were kept.`,
                          'warning',
                        );
                      }
                      setLeaveLabelDrafts((drafts) => {
                        const next = { ...drafts };
                        delete next[type.id];
                        return next;
                      });
                    }}
                    />
                  </label>
                  <label className="field balance__managed-field">
                    <span>Bridge-day rule</span>
                    <select
                      aria-label={`${type.name} bridge-day rule`}
                      value={bridgeRuleForType(type)}
                      onChange={(event) => void saveType({ ...type, bridgeRule: event.target.value as BridgeRule })}
                    >
                      <option value="strict">Strict</option>
                      <option value="flexible">Flexible</option>
                      <option value="ignore">Ignore</option>
                    </select>
                  </label>
                </div>
                <div className="balance__managed-allowances">
                  <label className="field field--check balance__track">
                    <input
                      type="checkbox"
                      checked={type.countsAgainstBalance}
                      onChange={async (event) => {
                        await saveType({ ...type, countsAgainstBalance: event.target.checked });
                        if (event.target.checked) await ensureYearData(year);
                      }}
                    />
                    <span>Tracks balance</span>
                  </label>
                  <label className="field balance__managed-allowance">
                    <span>Entitlement</span>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={balance.entitlement}
                      aria-label={`${type.name} entitlement`}
                      disabled={!type.countsAgainstBalance}
                      onChange={(event) => void setBalance(year, type.id, { entitlement: Number(event.target.value) || 0 })}
                    />
                  </label>
                  <label className="field balance__managed-allowance">
                    <span>Carry-over</span>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={balance.carryOver}
                      aria-label={`${type.name} carry-over`}
                      disabled={!type.countsAgainstBalance}
                      readOnly={projected}
                      onChange={(event) => void setBalance(year, type.id, { carryOver: Number(event.target.value) || 0 })}
                    />
                  </label>
                </div>
              </div>
              <button
                type="button"
                className="button button--small button--danger"
                aria-label={`Delete ${type.name} category`}
                title="Delete category and its entries"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmDeleteId(type.id)}
              >
                Delete
              </button>
              {confirmDeleteId === type.id && (
                <div className="balance__delete-confirm" role="alert" ref={deleteConfirmRef}>
                  <p>
                    Delete <strong>{type.name}</strong>? This removes <strong>{entryCount}</strong> {entryCount === 1 ? 'entry' : 'entries'} and its yearly allowances.
                  </p>
                  <div className="balance__delete-actions">
                    <button type="button" className="button button--small" disabled={Boolean(deletingId)} onClick={() => setConfirmDeleteId(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="button button--small button--danger"
                      disabled={Boolean(deletingId)}
                      onClick={async () => {
                        setDeletingId(type.id);
                        try {
                          await deleteType(type.id);
                          setConfirmDeleteId(null);
                          notify(`${type.name} category deleted.`, 'success');
                        } catch {
                          notify('Could not delete the category. Please try again.', 'danger');
                        } finally {
                          setDeletingId(null);
                        }
                      }}
                    >
                      {deletingId === type.id ? 'Deleting...' : 'Delete category'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className={`balance-category-form${confirmDeleteId ? ' is-confirming' : ''}`}>
        <h3>Add category</h3>
        <input
          type="color"
          value={newCategoryColor}
          aria-label="New category color"
          onChange={(event) => setNewCategoryColor(event.target.value)}
        />
        <label className="field balance__managed-field">
          <span>Category name</span>
          <input
            type="text"
            value={newCategoryName}
            placeholder="Category name"
            aria-label="New category name"
            onChange={(event) => setNewCategoryName(event.target.value)}
          />
        </label>
        <label className="field balance__managed-field balance-category-form__label">
          <span>Leave label</span>
          <input
            type="text"
            value={newCategoryLabel}
            placeholder="Leave label"
            aria-label="New category leave label"
            onChange={(event) => setNewCategoryLabel(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="button button--small button--primary"
          disabled={!newCategoryName.trim() || adding}
          onClick={async () => {
            setAdding(true);
            try {
              const categoryId = createId();
              const created = await createType(
                newCategoryName.trim(),
                newCategoryColor,
                newCategoryLabel.trim().toLowerCase() === 'paid',
                newCategoryLabel.trim() || undefined,
                categoryId,
              );
              if (!created) {
                notify(`A maximum of ${MAX_LEAVE_LABELS} unique labels is allowed. Category was not added.`, 'warning');
                return;
              }
              await ensureYearData(year);
              setScrollToCategoryId(categoryId);
              setNewCategoryName('');
              setNewCategoryColor(suggestCategoryColor([...types.map((type) => type.color), newCategoryColor]));
              notify('Category added.', 'success');
            } catch {
              notify('Could not add the category. Please try again.', 'danger');
            } finally {
              setAdding(false);
            }
          }}
        >
          {adding ? 'Adding...' : 'Add category'}
        </button>
      </div>
    </Modal>
  );
}