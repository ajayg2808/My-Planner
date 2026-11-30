import { useEffect, useRef, useState, type RefObject } from 'react';
import { ChevronLeft, ChevronRight, Menu, X } from 'lucide-react';
import { planYearOf } from '../domain/calendar';
import { lengthInDays } from '../domain/date';
import { truncateDisplayName } from '../domain/displayName';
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
        {showRemaining ? <h1>My Planner</h1> : <span className="topbar__brand-name">My Planner</span>}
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
  guideHref: string;
  guideButtonRef: RefObject<HTMLAnchorElement>;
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
  guideHref,
  guideButtonRef,
  overflowButtonRef,
  onGoToToday,
  showBridges,
  onToggleBridges,
  online,
}: TopBarProps) {
  const { year, setYear, range, settings, today } = usePlanner();
  const currentYear = planYearOf(today, settings.planYearStartMonth);
  const fullDisplayName = settings.displayName?.trim() || 'User';
  const displayName = truncateDisplayName(fullDisplayName);
  const [menuOpen, setMenuOpen] = useState(false);
  const [identityFits, setIdentityFits] = useState(false);
  const topbarRef = useRef<HTMLElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const identityRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const topbar = topbarRef.current;
    const actions = actionsRef.current;
    const identity = identityRef.current;
    if (!topbar || !actions || !identity) return;

    const update = () => {
      const style = getComputedStyle(topbar);
      const visible = (element: Element) => getComputedStyle(element).display !== 'none';
      const barChildren = [...topbar.children].filter(visible);
      const brand = topbar.querySelector<HTMLElement>('.topbar__brand');
      if (!brand) return;
      const brandStyle = getComputedStyle(brand);
      const brandWidth = [...brand.children].reduce((sum, child) => sum + child.getBoundingClientRect().width, 0) +
        parseFloat(brandStyle.columnGap || '0') * Math.max(0, brand.children.length - 1);
      const barWidth = barChildren.reduce((sum, child) =>
        sum + (child === brand ? brandWidth : child === actions ? 0 : child.getBoundingClientRect().width), 0);
      const actionChildren = [...actions.children].filter((child) => child !== identity && visible(child));
      const actionStyle = getComputedStyle(actions);
      const actionWidth = actionChildren.reduce((sum, child) => sum + child.getBoundingClientRect().width, 0);
      const identityWidth = Math.min(180, identity.scrollWidth);
      const required = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + barWidth + actionWidth + identityWidth +
        parseFloat(style.columnGap || '0') * Math.max(0, barChildren.length - 1) +
        parseFloat(actionStyle.columnGap || '0') * actionChildren.length;
      setIdentityFits(topbar.clientWidth >= required);
    };

    const observer = new ResizeObserver(update);
    observer.observe(topbar);
    observer.observe(identity);
    update();
    return () => observer.disconnect();
  }, [displayName, year, currentYear]);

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

  const openGuide = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    runMenuAction(onOpenGuide);
  };

  return (
    <header className="topbar" ref={topbarRef}>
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

      <div className="topbar__actions" ref={actionsRef}>
        <label className="field field--check field--compact topbar__priority">
          <input type="checkbox" checked={showBridges} onChange={(event) => onToggleBridges(event.target.checked)} />
          <span>Bridge Days</span>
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
        <a href={guideHref} className="button topbar__desktop-action" onClick={openGuide} ref={guideButtonRef}>
          Guide
        </a>
        <span className={`topbar__identity${identityFits ? ' topbar__identity--fits' : ''}`} ref={identityRef}>
          <span className={`status-dot${online ? '' : ' is-offline'}`} role="img" aria-label={online ? 'Online' : 'Offline'} title={online ? 'Online' : 'Offline'} />
          <span className="topbar__display-name" title={fullDisplayName}>{displayName}</span>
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
              <div className={`topbar__overflow-identity${identityFits ? ' topbar__overflow-identity--hidden' : ''}`}>
                <span className={`status-dot${online ? '' : ' is-offline'}`} role="img" aria-label={online ? 'Online' : 'Offline'} title={online ? 'Online' : 'Offline'} />
                <span title={fullDisplayName}>{displayName}</span>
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
                <span>Bridge Days</span>
              </label>
              <button type="button" className="button button--primary topbar__overflow-priority" onClick={() => runMenuAction(onNewEntry)}>New entry</button>
              <button type="button" className="button topbar__overflow-priority" onClick={() => runMenuAction(onOpenHolidays)}>Holidays</button>
              <button type="button" className="button" onClick={() => runMenuAction(onOpenTransfer)}>Import/ Export</button>
              <button type="button" className="button" onClick={() => runMenuAction(onOpenSettings)}>Settings</button>
              <a href={guideHref} className="button" onClick={openGuide}>Guide</a>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
