import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ChevronLeft, ChevronRight, Menu, X } from 'lucide-react';
import { planYearOf } from '../domain/calendar';
import { lengthInDays } from '../domain/date';
import { truncateDisplayName } from '../domain/displayName';
import type { ISODate, PlanYearRange } from '../domain/types';
import { usePlanner } from '../state/PlannerProvider';

export type MainView = 'grid' | 'list';

// Mirrors the app.css breakpoint where desktop actions move into the More actions menu.
const OVERFLOW_MENU_QUERY = '(max-width: 1299px)';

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
  calendarSwitcher?: ReactNode;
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
  calendarSwitcher,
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
  const [identityFits, setIdentityFits] = useState(false);
  const [calendarFits, setCalendarFits] = useState(true);
  const topbarRef = useRef<HTMLElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const identityRef = useRef<HTMLSpanElement>(null);
  const calendarRef = useRef<HTMLSpanElement>(null);
  const toggleWidthRef = useRef(36);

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
      const calendar = calendarRef.current;
      const overflow = actions.querySelector<HTMLElement>(':scope > .topbar__overflow');
      if (overflow && visible(overflow)) toggleWidthRef.current = overflow.getBoundingClientRect().width;
      const actionChildren = [...actions.children].filter((child) =>
        child !== identity && child !== calendar && child !== overflow && visible(child));
      const actionGap = parseFloat(getComputedStyle(actions).columnGap || '0');
      const fixed = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + barWidth +
        parseFloat(style.columnGap || '0') * Math.max(0, barChildren.length - 1) +
        actionChildren.reduce((sum, child) => sum + child.getBoundingClientRect().width, 0) +
        actionGap * Math.max(0, actionChildren.length - 1);
      const fitsWith = (...widths: number[]) => topbar.clientWidth >= widths.reduce((sum, width) => sum + width + actionGap, fixed);
      const identityWidth = Math.min(180, identity.scrollWidth);
      const calendarWidth = calendar?.getBoundingClientRect().width ?? 0;
      const toggleWidth = toggleWidthRef.current;
      const menuNeeded = window.matchMedia(OVERFLOW_MENU_QUERY).matches;
      // The calendar selector collapses before the name, so it only stays inline when both fit.
      const nextCalendarFits = !!calendar && fitsWith(calendarWidth, identityWidth, ...(menuNeeded ? [toggleWidth] : []));
      const menuShown = menuNeeded || (!!calendar && !nextCalendarFits);
      setCalendarFits(nextCalendarFits);
      setIdentityFits(fitsWith(identityWidth, ...(nextCalendarFits ? [calendarWidth] : []), ...(menuShown ? [toggleWidth] : [])));
    };

    const observer = new ResizeObserver(update);
    observer.observe(topbar);
    observer.observe(identity);
    if (calendarRef.current) observer.observe(calendarRef.current);
    update();
    return () => observer.disconnect();
  }, [displayName, year, currentYear, calendarSwitcher]);

  const openGuide = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpenGuide();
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
        {calendarSwitcher && <CalendarSlot fits={calendarFits} slotRef={calendarRef}>{calendarSwitcher}</CalendarSlot>}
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
        <TopBarOverflow calendarSwitcher={calendarFits ? undefined : calendarSwitcher} buttonRef={overflowButtonRef}>
          {runMenuAction => <>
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
          </>}
        </TopBarOverflow>
      </div>
    </header>
  );
}

/** Keeps the inline selector measurable while collapsed so it can return when space frees up. */
export function CalendarSlot({ fits, slotRef, children }: { fits: boolean; slotRef: RefObject<HTMLSpanElement>; children: ReactNode }) {
  return (
    <span className={`calendar-slot${fits ? '' : ' calendar-slot--collapsed'}`} ref={slotRef} aria-hidden={fits ? undefined : true}>
      {children}
    </span>
  );
}

export function TopBarOverflow({ calendarSwitcher, buttonRef, children }: {
  calendarSwitcher?: ReactNode;
  buttonRef?: RefObject<HTMLButtonElement>;
  children?: (run: (action: () => void) => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const localButtonRef = useRef<HTMLButtonElement>(null);
  const toggleRef = buttonRef ?? localButtonRef;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, toggleRef]);

  return (
    <div className={`topbar__overflow${calendarSwitcher ? ' topbar__overflow--calendar' : ''}`} ref={menuRef}>
      <button type="button" className="button topbar__overflow-toggle" aria-label="More actions" title="More actions"
        aria-expanded={open} aria-controls={open ? 'topbar-more-options' : undefined}
        onClick={() => setOpen(current => !current)} ref={toggleRef}>
        {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
      </button>
      {open && <div className="topbar__overflow-panel" id="topbar-more-options" role="group" aria-label="More actions"
        onChange={event => { if (event.target instanceof HTMLSelectElement) setOpen(false); }}>
        {calendarSwitcher}
        {children?.(action => { setOpen(false); action(); })}
      </div>}
    </div>
  );
}
