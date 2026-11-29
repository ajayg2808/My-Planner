import { useEffect, useRef, useState, type RefObject } from 'react';
import { ChevronLeft, ChevronRight, Menu, X } from 'lucide-react';
import { planYearOf } from '../domain/calendar';
import { lengthInDays } from '../domain/date';
import type { ISODate, PlanYearRange } from '../domain/types';
import { usePlanner } from '../state/PlannerProvider';

export type MainView = 'grid' | 'list';

export function TopBarBrand({ range, today, showRemaining = true }: { range: PlanYearRange; today: ISODate; showRemaining?: boolean }) {
  const isFuturePlanYear = range.start > today;
  const remainingDays = today > range.end ? 0 : lengthInDays(today > range.start ? today : range.start, range.end);

  return (
    <div className="topbar__brand">
      <img src={`${import.meta.env.BASE_URL}my-planner.svg`} alt="" width="40" height="40" />
      <div>
        <h1>My Planner</h1>
        {showRemaining && (
          <p className="topbar__tagline">
            {remainingDays} {remainingDays === 1 ? 'day' : 'days'}{isFuturePlanYear ? '' : ' remaining'}
          </p>
        )}
      </div>
    </div>
  );
}

interface TopBarProps {
  view: MainView;
  onViewChange: (view: MainView) => void;
  onNewEntry: () => void;
  onOpenHolidays: () => void;
  onOpenTransfer: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  guideButtonRef: RefObject<HTMLButtonElement>;
  overflowButtonRef: RefObject<HTMLButtonElement>;
  onGoToToday: () => void;
  showBridges: boolean;
  onToggleBridges: (value: boolean) => void;
  online: boolean;
}

export function TopBar({
  view,
  onViewChange,
  onNewEntry,
  onOpenHolidays,
  onOpenTransfer,
  onOpenSettings,
  onOpenGuide,
  guideButtonRef,
  overflowButtonRef,
  onGoToToday,
  showBridges,
  onToggleBridges,
  online,
}: TopBarProps) {
  const { year, setYear, range, settings, today } = usePlanner();
  const currentYear = planYearOf(today, settings.planYearStartMonth);
  const displayName = settings.displayName?.trim() || 'User';
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMenuOpen(false);
      overflowButtonRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, overflowButtonRef]);

  const runMenuAction = (action: () => void) => {
    setMenuOpen(false);
    action();
  };

  return (
    <header className="topbar">
      <TopBarBrand range={range} today={today} />

      <div className="topbar__year" role="group" aria-label="Plan year">
        <button type="button" className="icon-button" onClick={() => setYear(year - 1)} aria-label="Previous year">
          <svg aria-hidden="true" width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor">
            <path d="M6.5 2 1.5 7l5 5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <strong className="topbar__year-label">{range.label}</strong>
        <button type="button" className="icon-button" onClick={() => setYear(year + 1)} aria-label="Next year">
          <svg aria-hidden="true" width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor">
            <path d="M1.5 2l5 5-5 5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {year !== currentYear && (
        <button type="button" className="button button--small topbar__today" onClick={onGoToToday}>
          Today
        </button>
      )}

      <div className="topbar__views" role="tablist" aria-label="View">
        {(['grid', 'list'] as MainView[]).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={view === option}
            className={`segment${view === option ? ' is-active' : ''}`}
            onClick={() => onViewChange(option)}
          >
            {option === 'grid' ? 'Year' : 'List'}
          </button>
        ))}
      </div>

      <div className="topbar__actions">
        <label className="field field--check field--compact topbar__priority">
          <input type="checkbox" checked={showBridges} onChange={(event) => onToggleBridges(event.target.checked)} />
          <span>Suggested days off</span>
        </label>
        <button type="button" className="button button--primary topbar__priority" onClick={onNewEntry}>
          New entry
        </button>
        <button type="button" className="button topbar__priority" onClick={onOpenHolidays}>
          Holidays
        </button>
        <button type="button" className="button topbar__desktop-action" onClick={onOpenTransfer}>
          Import/ Export
        </button>
        <button type="button" className="button topbar__desktop-action" onClick={onOpenSettings}>
          Settings
        </button>
        <button type="button" className="button topbar__desktop-action" onClick={onOpenGuide} ref={guideButtonRef}>
          Guide
        </button>
        <span className="topbar__identity">
          <span className={`status-dot${online ? '' : ' is-offline'}`} role="img" aria-label={online ? 'Online' : 'Offline'} title={online ? 'Online' : 'Offline'} />
          <span className="topbar__display-name" title={displayName}>{displayName}</span>
        </span>
        <div className="topbar__overflow" ref={menuRef}>
          <button
            type="button"
            className="button topbar__overflow-toggle"
            aria-label="More actions"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? 'topbar-more-options' : undefined}
            title="More actions"
            onClick={() => setMenuOpen((open) => !open)}
            ref={overflowButtonRef}
          >
            {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
          {menuOpen && (
            <div className="topbar__overflow-panel" id="topbar-more-options" role="group" aria-label="More actions">
              <div className="topbar__overflow-identity">
                <span className={`status-dot${online ? '' : ' is-offline'}`} role="img" aria-label={online ? 'Online' : 'Offline'} title={online ? 'Online' : 'Offline'} />
                <span>{displayName}</span>
              </div>
              <div className="topbar__overflow-year" role="group" aria-label="Plan year">
                <span>Plan year</span>
                <button type="button" className="icon-button" onClick={() => setYear(year - 1)} aria-label="Previous year" title="Previous year">
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <strong>{range.label}</strong>
                <button type="button" className="icon-button" onClick={() => setYear(year + 1)} aria-label="Next year" title="Next year">
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
                {year !== currentYear && <button type="button" className="button button--small topbar__overflow-today" onClick={() => runMenuAction(onGoToToday)}>Today</button>}
              </div>
              <div className="topbar__overflow-views" role="tablist" aria-label="View">
                {(['grid', 'list'] as MainView[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="tab"
                    aria-selected={view === option}
                    className={`segment${view === option ? ' is-active' : ''}`}
                    onClick={() => runMenuAction(() => onViewChange(option))}
                  >
                    {option === 'grid' ? 'Year' : 'List'}
                  </button>
                ))}
              </div>
              <label className="field field--check topbar__overflow-priority">
                <input type="checkbox" checked={showBridges} onChange={(event) => onToggleBridges(event.target.checked)} />
                <span>Suggested days off</span>
              </label>
              <button type="button" className="button button--primary topbar__overflow-priority" onClick={() => runMenuAction(onNewEntry)}>New entry</button>
              <button type="button" className="button topbar__overflow-priority" onClick={() => runMenuAction(onOpenHolidays)}>Holidays</button>
              <button type="button" className="button" onClick={() => runMenuAction(onOpenTransfer)}>Import/ Export</button>
              <button type="button" className="button" onClick={() => runMenuAction(onOpenSettings)}>Settings</button>
              <button type="button" className="button" onClick={() => runMenuAction(onOpenGuide)}>Guide</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
