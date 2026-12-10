import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BalancesPanel } from './components/BalancesPanel';
import { BalanceManagementDialog } from './components/BalanceManagementDialog';
import { EntryDialog } from './components/EntryDialog';
import { EntryListPanel } from './components/EntryListPanel';
import { Footer } from './components/Footer';
import { HolidaysDialog } from './components/HolidaysDialog';
import { InsightsPanel } from './components/InsightsPanel';
import { Legend } from './components/Legend';
import { Modal } from './components/Modal';
import { Onboarding } from './components/Onboarding';
import { OpportunitiesPanel } from './components/OpportunitiesPanel';
import { SettingsDialog } from './components/SettingsDialog';
import { TopBar, TopBarBrand, type MainView } from './components/TopBar';
import { YearGrid, type DateSelection } from './components/YearGrid';
import { deleteEntries } from './data/repository';
import { guidePathForPlanner, isGuidePath, plannerPathForGuide } from './data/guideRoute';
import { clampISO } from './domain/date';
import { planYearOf } from './domain/calendar';
import type { Entry, ISODate } from './domain/types';
import { usePlanner } from './state/PlannerProvider';
import { useToast } from './state/toast';

type DialogName = 'entry' | 'settings' | 'holidays' | 'transfer' | 'settings-categories' | 'settings-holidays' | null;
type SidePanel = 'balances' | 'opportunities' | 'insights';
const sidePanels: SidePanel[] = ['balances', 'opportunities', 'insights'];

const UserGuide = lazy(() => import('./components/MarkdownGuide'));
import { TransferDialog } from './components/TransferDialog';

export function App({ calendarSwitcher }: { calendarSwitcher?: ReactNode }) {
  const { ready, settings, today, setYear, range, yearEntries, types } = usePlanner();
  const { notify } = useToast();

  const [view, setView] = useState<MainView>('grid');
  const [guideOpen, setGuideOpen] = useState(() => isGuidePath(window.location.pathname));
  const guideButtonRef = useRef<HTMLAnchorElement>(null);
  const overflowButtonRef = useRef<HTMLButtonElement>(null);
  const guideReturnPosition = useRef({
    scrollY: 0,
    pathname: plannerPathForGuide(window.location.pathname),
    search: window.location.search,
    hash: '',
  });
  const [panel, setPanel] = useState<SidePanel>('balances');
  const [dialog, setDialog] = useState<DialogName>(null);
  const [settingsSection, setSettingsSection] = useState<'categories' | 'holidays' | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [selection, setSelection] = useState<DateSelection | null>(null);
  const [highlight, setHighlight] = useState<Set<ISODate> | null>(null);
  const [focusDateRequest, setFocusDateRequest] = useState<ISODate | null>(null);
  const [showBridges, setShowBridges] = useState(true);
  const [skipOnboarding, setSkipOnboarding] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    const onLocationChange = () => setGuideOpen(isGuidePath(window.location.pathname));
    window.addEventListener('popstate', onLocationChange);
    return () => window.removeEventListener('popstate', onLocationChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const defaultDate = useMemo(() => clampISO(today, range.start, range.end), [today, range.start, range.end]);

  const openEntryDialog = (start: ISODate, end: ISODate, entry?: Entry) => {
    setEditing(entry ?? null);
    setSelection({ start, end });
    setDialog('entry');
  };

  const onDeleteSelection = async () => {
    if (!selection) return;
    const hit = yearEntries.filter((entry) => entry.start <= selection.end && entry.end >= selection.start);
    if (hit.length === 0) return;
    setHighlight(null);
    await deleteEntries(hit.map((entry) => entry.id));
    notify(`Deleted ${hit.length} entr${hit.length === 1 ? 'y' : 'ies'}.`, 'success');
  };

  if (!ready) {
    return (
      <div className="app app--loading" role="status">
        Loading your plan…
      </div>
    );
  }

  if (guideOpen) {
    const closeGuide = () => {
      const { pathname, search, hash } = guideReturnPosition.current;
      history.replaceState(null, '', `${pathname}${search}${hash}`);
      setGuideOpen(false);
      requestAnimationFrame(() => {
        window.scrollTo(0, guideReturnPosition.current.scrollY);
        const focusTarget = guideButtonRef.current?.getClientRects().length ? guideButtonRef.current : overflowButtonRef.current;
        focusTarget?.focus({ preventScroll: true });
      });
    };
    return (
      <Suspense fallback={<div className="guide-page__bar"><TopBarBrand range={range} today={today} showRemaining={false} /><button type="button" className="button" onClick={closeGuide}>Back</button></div>}>
        <UserGuide onBack={closeGuide} range={range} today={today} />
      </Suspense>
    );
  }

  return (
    <div className="app">
      <TopBar
        calendarSwitcher={calendarSwitcher}
        view={view}
        onViewChange={(nextView) => {
          setHighlight(null);
          setView(nextView);
        }}
        onNewEntry={() => openEntryDialog(selection?.start ?? defaultDate, selection?.end ?? defaultDate)}
        onOpenHolidays={() => setDialog('holidays')}
        onOpenTransfer={() => setDialog('transfer')}
        onOpenSettings={() => {
          setSettingsSection(null);
          setDialog('settings');
        }}
        onOpenGuide={() => {
          const { pathname, search, hash } = window.location;
          guideReturnPosition.current = { scrollY: window.scrollY, pathname, search, hash };
          history.pushState(null, '', `${guidePathForPlanner(pathname)}${search}`);
          setGuideOpen(true);
        }}
        guideHref={`${guidePathForPlanner(window.location.pathname)}/`}
        guideButtonRef={guideButtonRef}
        overflowButtonRef={overflowButtonRef}
        onGoToToday={() => {
          setYear(planYearOf(today, settings.planYearStartMonth));
          setView('grid');
          setHighlight(null);
          setFocusDateRequest(today);
        }}
        showBridges={showBridges}
        onToggleBridges={setShowBridges}
        online={online}
      />

      <main className="layout">
        <section className="layout__main" aria-label="Plan">
          {view === 'grid' && (
            <div ref={gridRef} className="print-area">
              <Legend />
              <YearGrid
                selection={selection}
                onSelectionChange={setSelection}
                onCommitSelection={(next) => openEntryDialog(next.start, next.end)}
                onOpenEntry={(entry) => openEntryDialog(entry.start, entry.end, entry)}
                onDeleteSelection={() => void onDeleteSelection()}
                highlightDates={highlight ?? undefined}
                showBridges={showBridges}
                focusDateRequest={focusDateRequest}
                onFocusDateRequestHandled={() => setFocusDateRequest(null)}
              />
            </div>
          )}

          {view === 'list' && (
            <EntryListPanel
              onEdit={(entry) => openEntryDialog(entry.start, entry.end, entry)}
              onFocusDates={(dates) => setHighlight(dates ? new Set(dates) : null)}
            />
          )}

        </section>

        <aside className="layout__side" aria-label="Summary">
          <div className="tabs summary-tabs" role="tablist" aria-label="Side panel">
            {sidePanels.map((option, index) => (
              <button
                key={option}
                id={`summary-tab-${option}`}
                type="button"
                role="tab"
                aria-selected={panel === option}
                aria-controls="summary-panel"
                tabIndex={panel === option ? 0 : -1}
                className={`tab${panel === option ? ' is-active' : ''}`}
                onClick={() => {
                  setHighlight(null);
                  setPanel(option);
                }}
                onKeyDown={(event) => {
                  let nextIndex: number;
                  if (event.key === 'ArrowRight') nextIndex = (index + 1) % sidePanels.length;
                  else if (event.key === 'ArrowLeft') nextIndex = (index + sidePanels.length - 1) % sidePanels.length;
                  else if (event.key === 'Home') nextIndex = 0;
                  else if (event.key === 'End') nextIndex = sidePanels.length - 1;
                  else return;
                  event.preventDefault();
                  setHighlight(null);
                  setPanel(sidePanels[nextIndex]);
                  document.getElementById(`summary-tab-${sidePanels[nextIndex]}`)?.focus();
                }}
              >
                {option === 'balances' ? 'Balances' : option === 'opportunities' ? 'Opportunities' : 'Insights'}
              </button>
            ))}
          </div>

          <div id="summary-panel" className="summary-panel" role="tabpanel" aria-labelledby={`summary-tab-${panel}`} tabIndex={0}>
            {panel === 'balances' && <BalancesPanel />}
            {panel === 'opportunities' && (
              <OpportunitiesPanel onPreview={(dates) => {
                setHighlight(dates ? new Set(dates) : null);
                if (!dates || !window.matchMedia('(min-width: 1101px)').matches) return;
                const date = dates.find((item) => item >= range.start && item <= range.end);
                if (!date) return;
                gridRef.current?.querySelector(`[data-date="${date}"]`)?.closest('.month-block')
                  ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }} />
            )}
            {panel === 'insights' && <InsightsPanel />}
          </div>
        </aside>
      </main>

      <Footer />

      {!settings.onboarded && !skipOnboarding && (
        <Onboarding year={range.year} onDone={() => setSkipOnboarding(true)} />
      )}

      {dialog === 'entry' && (
        <EntryDialog
          key={editing?.id ?? 'new'}
          contextRange={selection ?? { start: defaultDate, end: defaultDate }}
          onSelectEntry={setEditing}
          draft={
            editing
              ? {
                  id: editing.id,
                  typeId: editing.typeId,
                  start: editing.start,
                  end: editing.end,
                  halfDayStart: editing.halfDayStart,
                  halfDayEnd: editing.halfDayEnd,
                  status: editing.status,
                  destination: editing.destination,
                  note: editing.note,
                }
              : {
                  typeId: types[0]?.id ?? 'vacation',
                  start: selection?.start ?? defaultDate,
                  end: selection?.end ?? defaultDate,
                }
          }
          onClose={() => {
            setDialog(null);
            setEditing(null);
          }}
        />
      )}
      {dialog === 'settings' && (
        <SettingsDialog
          onClose={() => setDialog(null)}
          initialSection={settingsSection}
          onEditCategories={() => {
            setSettingsSection('categories');
            setDialog('settings-categories');
          }}
          onEditHolidays={() => {
            setSettingsSection('holidays');
            setDialog('settings-holidays');
          }}
          onReset={() => {
            setView('grid');
            setPanel('balances');
            setYear(planYearOf(today, 1));
            setEditing(null);
            setSelection(null);
            setHighlight(null);
            setShowBridges(true);
            setSkipOnboarding(false);
          }}
        />
      )}
      {dialog === 'settings-categories' && <BalanceManagementDialog onClose={() => setDialog('settings')} />}
      {(dialog === 'holidays' || dialog === 'settings-holidays') && (
        <HolidaysDialog onClose={() => setDialog(dialog === 'settings-holidays' ? 'settings' : null)} />
      )}
      {dialog === 'transfer' && (
        <Suspense fallback={<Modal title="Import/ Export" onClose={() => setDialog(null)}><p role="status">Loading...</p></Modal>}>
          <TransferDialog onClose={() => setDialog(null)} gridRef={gridRef} showBridges={showBridges} />
        </Suspense>
      )}
    </div>
  );
}
