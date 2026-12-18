import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  buildExportFilename, downloadText, exportElementAsImage, exportElementAsPdf,
  exportReportAsPdf, getWebsiteUrl, readFileAsText,
} from '../data/files';
import { getProfile } from '../data/holidayProfiles';
import { buildICS } from '../data/ics';
import { exportBackup, importBackup, importEntries, importHolidays } from '../data/repository';
import { buildShareUrl, buildSharedPlan } from '../data/share';
import {
  DATA_FORMATS, FORMAT_ACCEPT, FORMAT_MIME, encodeTransfer, entriesDocument,
  holidaysDocument, prepareImport, transferReport,
  type DataFormat, type ImportReview, type TransferKind,
} from '../data/transfer';
import { countEntryDays } from '../domain/entries';
import { usePlanner } from '../state/PlannerProvider';
import { useToast } from '../state/toast';
import { Modal } from './Modal';

interface TransferDialogProps {
  onClose: () => void;
  gridRef: RefObject<HTMLElement>;
  showBridges: boolean;
}

type TransferTab = 'import' | 'export' | 'share';
type ExportKind = TransferKind | 'calendar' | 'grid';
type ExportFormat = DataFormat | 'pdf' | 'ics' | 'png';
const TABS: { value: TransferTab; label: string; hint: string }[] = [
  { value: 'import', label: 'Import', hint: 'Bring a plan in' },
  { value: 'export', label: 'Export', hint: 'Save a copy' },
  { value: 'share', label: 'Share', hint: 'Send a read-only link' },
];
const DATA_OPTIONS: { value: TransferKind; label: string }[] = [
  { value: 'backup', label: 'Full backup (all years)' },
  { value: 'holidays', label: 'Holidays (plan year)' },
  { value: 'entries', label: 'Entries (plan year)' },
];
const EXPORT_OPTIONS: { value: ExportKind; label: string }[] = [
  ...DATA_OPTIONS,
  { value: 'calendar', label: 'Calendar' },
  { value: 'grid', label: 'Year grid' },
];

function TransferIcon({ kind }: { kind: TransferTab | 'file' | 'lock' }) {
  const paths = {
    import: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    export: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
    share: 'M8 12 16 6M8 12l8 6M8 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM22 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM22 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    file: 'M14 2H5v20h14V7l-5-5Zm0 0v6h5M8 13h8M8 17h6',
    lock: 'M6 10h12v11H6V10Zm2 0V6a4 4 0 0 1 8 0v4m-4 4v3',
  };
  return (
    <svg className="transfer-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[kind]} />
    </svg>
  );
}

function exportFormats(kind: ExportKind): ExportFormat[] {
  if (kind === 'calendar') return ['ics'];
  if (kind === 'grid') return ['png', 'pdf'];
  return [...DATA_FORMATS, 'pdf'];
}

function TransferSelect<T extends string>({
  label, value, options, disabled, onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} disabled={disabled} onChange={(event) => {
        const option = options.find((item) => item.value === event.target.value);
        if (option) onChange(option.value);
      }}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

export function TransferDialog({ onClose, gridRef, showBridges }: TransferDialogProps) {
  const { yearEntries, holidays, types, calendar, range, settings, bridgeDays } = usePlanner();
  const { notify } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const browseButton = useRef<HTMLButtonElement>(null);
  const readVersion = useRef(0);
  const [tab, setTab] = useState<TransferTab>('import');
  const [importKind, setImportKind] = useState<TransferKind>('backup');
  const [importFormat, setImportFormat] = useState<DataFormat>('csv');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [file, setFile] = useState<File | null>(null);
  const [review, setReview] = useState<ImportReview | null>(null);
  const [fileError, setFileError] = useState('');
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [exportKind, setExportKind] = useState<ExportKind>('backup');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('csv');
  const [shareName, setShareName] = useState('My plan');
  const [shareDetailed, setShareDetailed] = useState(true);
  const [shareUrl, setShareUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState<{ tab: TransferTab; message: string; error: boolean } | null>(null);

  useEffect(() => () => { readVersion.current++; }, []);

  const profile = getProfile(settings.regionCode);
  const hasRegion = settings.regionCode !== 'NONE';
  const isBusy = busy !== '';
  const locked = isBusy || reading;
  const replacing = importKind === 'backup' && importMode === 'replace';
  const needsRegion = importKind === 'holidays' && !hasRegion;
  const canImport = Boolean(review && review.kind === importKind && !locked && !needsRegion);
  const yearHolidays = holidays.filter((holiday) => holiday.date >= range.start && holiday.date <= range.end);
  const exportFilename = buildExportFilename(exportKind, exportFormat);

  const close = () => {
    if (isBusy) {
      notify('Please wait for the current operation to finish.', 'warning');
      return;
    }
    onClose();
  };

  const withBusy = async (actionName: string, action: () => Promise<string>) => {
    setBusy(actionName);
    setFeedback(null);
    try {
      const message = await action();
      setFeedback({ tab, message, error: false });
      notify(message, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The operation failed. Please try again.';
      setFeedback({ tab, message, error: true });
      notify(message, 'danger');
    } finally {
      setBusy('');
    }
  };

  const reviewFile = async (nextFile: File, kind: TransferKind, format: DataFormat) => {
    const version = ++readVersion.current;
    setReview(null);
    setFileError('');
    setFeedback(null);
    setReading(true);
    try {
      const result = await prepareImport(kind, format, await readFileAsText(nextFile), types);
      if (version === readVersion.current) setReview(result);
    } catch (error) {
      if (version === readVersion.current) {
        setFileError(error instanceof Error ? error.message : 'Could not read this file. Choose another file or check its format.');
      }
    } finally {
      if (version === readVersion.current) setReading(false);
    }
  };

  const chooseFile = (nextFile: File) => {
    const extension = nextFile.name.split('.').pop()?.toLowerCase();
    const format = DATA_FORMATS.find((item) => item === extension || (item === 'yaml' && extension === 'yml'));
    setFile(nextFile);
    setFeedback(null);
    if (!format) {
      readVersion.current++;
      setReview(null);
      setReading(false);
      setFileError('Choose a CSV, JSON, YAML or XML file. PDF files cannot be imported.');
      return;
    }
    setImportFormat(format);
    void reviewFile(nextFile, importKind, format);
  };

  const removeFile = () => {
    readVersion.current++;
    setFile(null);
    setReview(null);
    setFileError('');
    setReading(false);
    setFeedback(null);
    browseButton.current?.focus();
  };

  const onImport = () => {
    if (!review || needsRegion) return;
    void withBusy('import', async () => {
      let message: string;
      if (review.kind === 'backup') {
        await importBackup(review.data, importMode);
        message = importMode === 'replace' ? 'Backup restored — previous data replaced.' : 'Backup merged.';
      } else if (review.kind === 'holidays') {
        const added = await importHolidays(review.data, settings.regionCode);
        message = added ? `Imported ${added} holiday(s) for ${profile.name}.` : 'No new holidays added; these holidays are already in your plan.';
      } else {
        await importEntries(review.data);
        message = `Imported ${review.data.length} ${review.data.length === 1 ? 'entry' : 'entries'}.`;
      }
      if (review.skipped) message += ` Skipped ${review.skipped} invalid row(s).`;
      setFile(null);
      setReview(null);
      return message;
    });
  };

  const onExport = () => withBusy('export', async () => {
    const websiteUrl = getWebsiteUrl();
    if (exportKind === 'grid') {
      if (!gridRef.current) throw new Error('Switch to Year view before exporting the year grid.');
      if (exportFormat === 'png') await exportElementAsImage(gridRef.current, exportFilename, `Year grid | ${range.label}`, websiteUrl);
      else await exportElementAsPdf(gridRef.current, exportFilename, `Year grid | ${range.label}`, websiteUrl);
    } else if (exportKind === 'calendar') {
      downloadText(exportFilename, buildICS(yearEntries, types, `My Planner ${range.label}`, websiteUrl), 'text/calendar');
    } else {
      const document = exportKind === 'backup'
        ? await exportBackup()
        : exportKind === 'holidays'
          ? holidaysDocument(yearHolidays)
          : entriesDocument(yearEntries, types, (entry) => countEntryDays(entry, calendar, range));
      if (exportFormat === 'pdf') {
        await exportReportAsPdf(transferReport(exportKind, document), exportFilename,
          exportKind === 'backup' ? 'Full backup (all years)' : `${exportKind} | ${range.label}`, websiteUrl);
      } else {
        if (exportFormat === 'png' || exportFormat === 'ics') throw new Error('Select a supported data format.');
        downloadText(exportFilename, await encodeTransfer(exportKind, exportFormat, document, websiteUrl), FORMAT_MIME[exportFormat]);
      }
    }
    return `${exportFilename} generated. Check your downloads.`;
  });

  const createShareLink = () => withBusy('share', async () => {
    setShareUrl(buildShareUrl(buildSharedPlan({
      name: shareName.trim() || 'My plan', year: range.year, owner: settings.displayName,
      holidays: calendar.holidays.values(), planYearStartMonth: settings.planYearStartMonth,
      firstDayOfWeek: settings.firstDayOfWeek, bridgeDays: showBridges ? bridgeDays : undefined,
      theme: settings.theme === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : settings.theme,
      leaveLabelColors: settings.leaveLabelColors,
      detailed: shareDetailed, entries: yearEntries, types, workingWeek: settings.workingWeek, weekOffRules: settings.weekOffRules,
    })));
    return 'Link ready. Anyone with this link can view this snapshot of your plan.';
  });

  const importHint = importKind === 'backup'
    ? replacing
      ? 'Merge is unchecked: importing will replace all current planner data. Export a backup first.'
      : 'Merge updates matching records and settings, keeping other records. Uncheck it only to replace your entire plan.'
    : importKind === 'holidays'
      ? hasRegion
        ? `Adds holidays to ${profile.name}. Import holidays before entries that book optional festivals.`
        : 'Choose a holiday region in Holidays or Settings before importing.'
      : 'Adds new entries using existing category names or IDs. Review the file before importing.';
  const exportDescription = exportKind === 'backup'
    ? 'Settings, categories, balances, holidays and entries across all years. Team availability is not included.'
    : exportKind === 'holidays'
      ? `${yearHolidays.length} holidays in ${range.label}, including company holidays and festival options.`
      : exportKind === 'entries'
        ? `${yearEntries.length} entries in ${range.label}, including notes, destinations and working-day counts.`
        : exportKind === 'calendar'
          ? `${yearEntries.length} entries as all-day events for Outlook, Google or Apple Calendar.`
          : 'The year grid as it currently appears, ready to save or print.';
  const importLabel = replacing ? 'Replace all data'
    : importKind === 'backup' ? 'Import backup' : importKind === 'entries' ? 'Import entries' : 'Import holidays';

  return (
    <Modal
      title="Import/ Export"
      description="Move your plan with confidence. Your files are processed on this device."
      size="lg"
      scrollable
      onClose={close}
      footer={
        <div className="transfer-footer">
          <span className="transfer-local"><TransferIcon kind="lock" /> No uploads</span>
          <div className="transfer-footer__actions">
            <button type="button" className="button" disabled={isBusy} onClick={close}>Close</button>
            {tab === 'import' && (
              <button type="button" className={`button ${replacing ? 'button--danger' : 'button--primary'}`}
                disabled={!canImport} onClick={onImport}>
                <TransferIcon kind="import" /> {busy === 'import' ? 'Importing…' : importLabel}
              </button>
            )}
            {tab === 'export' && (
              <button type="button" className="button button--primary"
                disabled={locked || (exportKind === 'grid' && !gridRef.current)} onClick={() => void onExport()}>
                <TransferIcon kind="export" /> {busy === 'export' ? 'Exporting…' : `Export ${exportFormat.toUpperCase()}`}
              </button>
            )}
            {tab === 'share' && (
              <button type="button" className="button button--primary" disabled={locked} onClick={() => void createShareLink()}>
                <TransferIcon kind="share" /> {busy === 'share' ? 'Creating…' : 'Create link'}
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="transfer-workspace">
        <div className="transfer-tabs" role="tablist" aria-label="Transfer action">
          {TABS.map((item, index) => (
            <button
              key={item.value} type="button" role="tab" id={`transfer-tab-${item.value}`}
              aria-label={item.label}
              aria-controls="transfer-panel" aria-selected={tab === item.value}
              tabIndex={tab === item.value ? 0 : -1}
              className={`transfer-tab${tab === item.value ? ' is-active' : ''}`}
              disabled={locked} onClick={() => setTab(item.value)}
              onKeyDown={(event) => {
                const next = event.key === 'ArrowRight' ? (index + 1) % TABS.length
                  : event.key === 'ArrowLeft' ? (index + TABS.length - 1) % TABS.length
                    : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : undefined;
                if (next === undefined) return;
                event.preventDefault();
                setTab(TABS[next].value);
                document.getElementById(`transfer-tab-${TABS[next].value}`)?.focus();
              }}
            >
              <TransferIcon kind={item.value} />
              <span><strong>{item.label}</strong><small>{item.hint}</small></span>
            </button>
          ))}
        </div>

        <section id="transfer-panel" role="tabpanel" aria-labelledby={`transfer-tab-${tab}`} className="transfer-panel">
          {tab === 'import' && (
            <>
              <div className="transfer-heading">
                <h3>Bring your data into My Planner</h3>
                <p>Choose a file, review what it contains, then import. Nothing changes until you confirm.</p>
              </div>
              <div className="transfer-controls">
                <TransferSelect label="Import data" value={importKind} options={DATA_OPTIONS} disabled={locked} onChange={(kind) => {
                  setImportKind(kind);
                  setFeedback(null);
                  if (file) void reviewFile(file, kind, importFormat);
                }} />
                <TransferSelect label="Import format" value={importFormat} disabled={locked}
                  options={DATA_FORMATS.map((format) => ({ value: format, label: format.toUpperCase() }))}
                  onChange={(format) => {
                    setImportFormat(format);
                    setFeedback(null);
                    if (file) void reviewFile(file, importKind, format);
                  }} />
                {importKind === 'backup' && (
                  <label className="field field--check transfer-merge">
                    <input type="checkbox" checked={importMode === 'merge'} disabled={locked}
                      aria-describedby="transfer-import-hint"
                      onChange={(event) => setImportMode(event.target.checked ? 'merge' : 'replace')} />
                    <span>Merge</span>
                  </label>
                )}
              </div>
              <p id="transfer-import-hint" className={replacing || needsRegion ? 'alert alert--warning' : 'hint'}>{importHint}</p>
              <input ref={fileInput} type="file" hidden tabIndex={-1} aria-label="Import file"
                accept={DATA_FORMATS.map((format) => FORMAT_ACCEPT[format]).join(',')} disabled={locked}
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  event.target.value = '';
                  if (selected) chooseFile(selected);
                }} />
              <div
                className={`transfer-file${file ? ' has-file' : ''}${dragging ? ' is-dragging' : ''}${fileError ? ' has-error' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = locked ? 'none' : 'copy';
                  if (!locked) setDragging(true);
                }}
                onDragLeave={(event) => {
                  if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  if (locked) return;
                  if (event.dataTransfer.files.length !== 1) {
                    removeFile();
                    setFileError('Choose one file at a time.');
                    return;
                  }
                  chooseFile(event.dataTransfer.files[0]);
                }}
              >
                <div className="transfer-file__icon"><TransferIcon kind="file" /></div>
                <div className="transfer-file__details">
                  <strong>{file?.name ?? 'Drop a file here'}</strong>
                  <span>{file ? `${Math.max(1, Math.ceil(file.size / 1024))} KB`
                    : 'CSV, JSON, YAML or XML. The format is detected automatically.'}</span>
                </div>
                <div className="transfer-file__actions">
                  <button ref={browseButton} type="button" className="button" disabled={locked} onClick={() => fileInput.current?.click()}>
                    {file ? 'Change file' : 'Choose file'}
                  </button>
                  {file && <button type="button" className="icon-button" disabled={isBusy} aria-label="Remove selected file" onClick={removeFile}>✕</button>}
                </div>
              </div>
              {reading && <p className="transfer-reading" role="status">Checking your file…</p>}
              {fileError && <div className="alert alert--danger" role="alert"><strong>File not ready.</strong> {fileError}</div>}
              {review && (
                <div className="transfer-review" role="status">
                  <div className="transfer-review__heading">
                    <h4>Review before importing</h4>
                    <span className="transfer-badge">{review.skipped ? 'Review warnings' : 'File checked'}</span>
                  </div>
                  <dl className="transfer-counts">
                    {review.summary.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.count}</dd></div>)}
                  </dl>
                  {review.skipped > 0 && (
                    <details className="transfer-issues">
                      <summary>{review.skipped} invalid row(s) will be skipped</summary>
                      <ul>{review.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
                    </details>
                  )}
                  <p className="hint">{replacing ? 'Confirm with “Replace all data” below to overwrite your current plan.'
                    : 'Your plan is unchanged. Use the import button below when you are ready.'}</p>
                </div>
              )}
            </>
          )}

          {tab === 'export' && (
            <>
              <div className="transfer-heading">
                <h3>Save the copy you need</h3>
                <p>Keep a restorable backup, take selected data with you, or create a printable report.</p>
              </div>
              <div className="transfer-controls">
                <TransferSelect label="Export data" value={exportKind} options={EXPORT_OPTIONS} disabled={locked} onChange={(kind) => {
                  setExportKind(kind);
                  setFeedback(null);
                  const formats = exportFormats(kind);
                  if (!formats.includes(exportFormat)) setExportFormat(formats[0]);
                }} />
                <TransferSelect label="Export format" value={exportFormat} disabled={locked}
                  options={exportFormats(exportKind).map((format) => ({ value: format, label: format.toUpperCase() }))}
                  onChange={(format) => { setExportFormat(format); setFeedback(null); }} />
              </div>
              <div className="transfer-export-preview">
                <div className="transfer-preview-icon"><TransferIcon kind="file" /><strong>{exportFormat.toUpperCase()}</strong></div>
                <div>
                  <span className="transfer-eyebrow">Your download</span>
                  <h4>{EXPORT_OPTIONS.find((option) => option.value === exportKind)?.label}</h4>
                  <p>{exportDescription}</p>
                  <code>{exportFilename}</code>
                </div>
              </div>
              <p className="hint">{exportFormat === 'pdf' || exportFormat === 'png' || exportFormat === 'ics'
                ? 'This is a view-only export, not a restorable backup.'
                : 'This file can be imported into My Planner again. Keep a full backup before changing devices.'}</p>
              {exportKind === 'grid' && !gridRef.current && (
                <p className="alert alert--warning">Close this dialog and switch to Year view before exporting the grid.</p>
              )}
            </>
          )}

          {tab === 'share' && (
            <>
              <div className="transfer-heading">
                <h3>Share your plan, not control of it</h3>
                <p>Create a read-only snapshot of {range.label}. Recipients can save it to their calendar switcher. Changes do not sync.</p>
              </div>
              <label className="field">
                <span>Plan name</span>
                <input type="text" value={shareName} disabled={locked} placeholder="My plan"
                  onChange={(event) => { setShareName(event.target.value); setShareUrl(''); setFeedback(null); }} />
              </label>
              <p className="hint">Shared as {settings.displayName?.trim() || 'Planner user'}'s {shareName.trim() || 'My plan'}.</p>
              <div className="transfer-privacy">
                <label className="field field--check">
                  <input type="checkbox" checked={shareDetailed} disabled={locked}
                    onChange={(event) => { setShareDetailed(event.target.checked); setShareUrl(''); setFeedback(null); }} />
                  <span>Include calendar details</span>
                </label>
                <p className="hint">{shareDetailed
                  ? 'Includes categories, colors, holidays and all entries for this plan year, including notes and destinations. Leave balances are never shared.'
                  : 'Only away / available days are shared. Category names and notes stay private.'}</p>
              </div>
              <p className="hint">The plan is stored inside the link, not uploaded. Anyone with the link can view it; only send it to people you trust.</p>
              {shareUrl && (
                <div className="transfer-link">
                  <label className="field">
                    <span>Share link</span>
                    <input type="text" readOnly value={shareUrl} onFocus={(event) => event.target.select()} />
                  </label>
                  <button type="button" className="button" disabled={locked} onClick={() => void withBusy('copy', async () => {
                    try {
                      await navigator.clipboard.writeText(shareUrl);
                      return 'Link copied to the clipboard.';
                    } catch {
                      throw new Error('Copy failed — select the link and copy it manually.');
                    }
                  })}>{busy === 'copy' ? 'Copying…' : 'Copy link'}</button>
                </div>
              )}
            </>
          )}
          {feedback?.tab === tab && (
            <div className={feedback.error ? 'alert alert--danger' : 'transfer-success'} role={feedback.error ? 'alert' : 'status'}>
              {feedback.message}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
