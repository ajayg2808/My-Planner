import { useCallback, useEffect, useMemo, useRef, useState, type HTMLAttributes, type RefObject } from 'react';
import { entryTextStyle, tentativeEntryStyle } from '../domain/color';
import { planYearMonths, MONTH_NAMES, WEEKDAY_SHORT, daysInMonth, makeISO, weekday } from '../domain/date';
import type { DayType, Entry, ISODate, PlanYearRange } from '../domain/types';
import type { PlannerCalendar } from '../domain/calendar';
import type { EntryDayInfo } from '../domain/entries';
import { usePlanner } from '../state/PlannerProvider';
import { useTentativeStripes } from './useTentativeStripes';

export interface DateSelection {
  start: ISODate;
  end: ISODate;
}

interface YearGridProps {
  selection: DateSelection | null;
  onSelectionChange: (selection: DateSelection | null) => void;
  onCommitSelection: (selection: DateSelection) => void;
  onOpenEntry: (entry: Entry) => void;
  onDeleteSelection: () => void;
  highlightDates?: Set<ISODate>;
  showBridges: boolean;
  focusDateRequest?: ISODate | null;
  onFocusDateRequestHandled?: () => void;
}

function orderedSelection(a: ISODate, b: ISODate): DateSelection {
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

export function YearGrid({
  selection,
  onSelectionChange,
  onCommitSelection,
  onOpenEntry,
  onDeleteSelection,
  highlightDates,
  showBridges,
  focusDateRequest,
  onFocusDateRequestHandled,
}: YearGridProps) {
  const { range, calendar, entryDays, typeById, today, bridgeDays, settings } = usePlanner();
  const [anchor, setAnchor] = useState<ISODate | null>(null);
  const [focusDate, setFocusDate] = useState<ISODate>(() =>
    today >= range.start && today <= range.end ? today : range.start,
  );
  const dragging = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFocusDate(today >= range.start && today <= range.end ? today : range.start);
  }, [range.start, range.end, today]);

  useEffect(() => {
    if (!focusDateRequest || focusDateRequest < range.start || focusDateRequest > range.end) return;
    const frame = requestAnimationFrame(() => {
      const target = gridRef.current?.querySelector<HTMLElement>(`[data-date="${focusDateRequest}"]`);
      if (!target) return;
      setFocusDate(focusDateRequest);
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      onFocusDateRequestHandled?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusDateRequest, onFocusDateRequestHandled, range.end, range.start]);

  useEffect(() => {
    const stop = () => {
      if (!dragging.current) return;
      dragging.current = false;
      if (selection) onCommitSelection(selection);
    };
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, [selection, onCommitSelection]);

  const moveFocus = useCallback(
    (next: ISODate, extend: boolean) => {
      if (next < range.start || next > range.end) return;
      setFocusDate(next);
      if (extend) {
        const base = anchor ?? focusDate;
        setAnchor(base);
        onSelectionChange(orderedSelection(base, next));
      } else {
        setAnchor(next);
        onSelectionChange({ start: next, end: next });
      }
      requestAnimationFrame(() => {
        gridRef.current?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
      });
    },
    [anchor, focusDate, onSelectionChange, range.end, range.start],
  );

  const shiftByDays = (iso: ISODate, days: number): ISODate => {
    const date = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))));
    date.setUTCDate(date.getUTCDate() + days);
    return makeISO(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  };

  const shiftByMonths = (iso: ISODate, months_: number): ISODate => {
    const year = Number(iso.slice(0, 4));
    const month = Number(iso.slice(5, 7));
    const day = Number(iso.slice(8, 10));
    const target = new Date(Date.UTC(year, month - 1 + months_, 1));
    const length = daysInMonth(target.getUTCFullYear(), target.getUTCMonth() + 1);
    return makeISO(target.getUTCFullYear(), target.getUTCMonth() + 1, Math.min(day, length));
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const extend = event.shiftKey;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveFocus(shiftByDays(focusDate, 7), extend);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveFocus(shiftByDays(focusDate, -7), extend);
        break;
      case 'ArrowRight':
        event.preventDefault();
        moveFocus(shiftByDays(focusDate, 1), extend);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        moveFocus(shiftByDays(focusDate, -1), extend);
        break;
      case 'PageDown':
        event.preventDefault();
        moveFocus(shiftByMonths(focusDate, 1), extend);
        break;
      case 'PageUp':
        event.preventDefault();
        moveFocus(shiftByMonths(focusDate, -1), extend);
        break;
      case 'Home':
        event.preventDefault();
        moveFocus(`${focusDate.slice(0, 8)}01`, extend);
        break;
      case 'End': {
        event.preventDefault();
        const length = daysInMonth(Number(focusDate.slice(0, 4)), Number(focusDate.slice(5, 7)));
        moveFocus(`${focusDate.slice(0, 8)}${String(length).padStart(2, '0')}`, extend);
        break;
      }
      case 'Enter':
      case ' ': {
        event.preventDefault();
        const current = selection ?? { start: focusDate, end: focusDate };
        const existing = entryDays.get(focusDate)?.[0]?.entry;
        if (existing && current.start === current.end) onOpenEntry(existing);
        else onCommitSelection(current);
        break;
      }
      case 'Delete':
      case 'Backspace':
        event.preventDefault();
        onDeleteSelection();
        break;
      default:
        break;
    }
  };

  const startDrag = (iso: ISODate, event: React.PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragging.current = true;
    setAnchor(iso);
    setFocusDate(iso);
    onSelectionChange({ start: iso, end: iso });
  };

  const extendDrag = (iso: ISODate) => {
    if (!dragging.current || !anchor) return;
    setFocusDate(iso);
    onSelectionChange(orderedSelection(anchor, iso));
  };

  return (
    <div className="year-grid-wrapper">
      <MonthCalendar range={range} calendar={calendar} entryDays={entryDays} typeById={typeById} today={today}
        firstDayOfWeek={settings.firstDayOfWeek} bridgeDays={showBridges ? bridgeDays : undefined}
        selection={selection} highlightDates={highlightDates} gridRef={gridRef} onKeyDown={onKeyDown}
        dayProps={(iso) => ({
          tabIndex: iso === focusDate ? 0 : -1,
          onPointerDown: (event) => startDrag(iso, event),
          onPointerEnter: () => extendDrag(iso),
          onFocus: () => setFocusDate(iso),
          onDoubleClick: () => {
            const entry = entryDays.get(iso)?.[0]?.entry;
            if (entry) onOpenEntry(entry);
          },
        })}
      />
      <p className="year-grid__hint">
        Drag across days to plan a range · Enter opens the editor · Shift + arrows extends the selection
      </p>
    </div>
  );
}

interface MonthCalendarProps {
  range: PlanYearRange;
  calendar: PlannerCalendar;
  entryDays: ReadonlyMap<ISODate, EntryDayInfo<Pick<Entry, 'typeId' | 'status' | 'note'>>[]>;
  typeById: ReadonlyMap<string, Pick<DayType, 'name' | 'color' | 'festivalOnly'>>;
  today: ISODate;
  firstDayOfWeek: number;
  gridRef: RefObject<HTMLDivElement>;
  bridgeDays?: Set<ISODate>;
  selection?: DateSelection | null;
  highlightDates?: Set<ISODate>;
  onKeyDown?: HTMLAttributes<HTMLDivElement>['onKeyDown'];
  dayProps?: (iso: ISODate) => HTMLAttributes<HTMLDivElement>;
  legacyWeekendEntries?: boolean;
}

export function MonthCalendar({ range, calendar, entryDays, typeById, today, firstDayOfWeek, gridRef,
  bridgeDays, selection, highlightDates, onKeyDown, dayProps, legacyWeekendEntries }: MonthCalendarProps) {
  const months = useMemo(() => planYearMonths(range.start), [range.start]);
  const festivalTypeColor = [...typeById.values()].find(type => type.festivalOnly)?.color ?? typeById.get('festival-holiday')?.color ?? '#f6dd7e';
  useTentativeStripes(gridRef);
  return (
      <div className="month-grid" ref={gridRef} onKeyDown={onKeyDown}>
        {months.map((month) => {
          const year = Number(month.slice(0, 4));
          const monthNumber = Number(month.slice(5, 7));
          const offset = (weekday(makeISO(year, monthNumber, 1)) - firstDayOfWeek + 7) % 7;
          return (
            <section className={`month-block${today.slice(0, 7) === month.slice(0, 7) ? ' is-current' : ''}`} key={month}>
              <h2 className="month-block__title">{MONTH_NAMES[monthNumber - 1]} <span>{year}</span></h2>
              <div role="grid" aria-readonly={dayProps ? undefined : true} aria-label={`${MONTH_NAMES[monthNumber - 1]} ${year}`}>
                <div className="month-block__week" role="row">
                  {Array.from({ length: 7 }, (_, index) => {
                    const name = WEEKDAY_SHORT[(firstDayOfWeek + index) % 7];
                    return <div className="month-block__weekday" role="columnheader" aria-label={name} key={name}>{name[0]}</div>;
                  })}
                </div>
                {Array.from({ length: 6 }, (_, week) => (
                  <div className="month-block__week" role="row" key={week}>
                    {Array.from({ length: 7 }, (_, day) => {
              const dayNumber = week * 7 + day - offset + 1;
              if (dayNumber < 1 || dayNumber > daysInMonth(year, monthNumber)) {
                return <div className="month-block__empty" role="gridcell" key={day} />;
              }
              const iso = makeISO(year, monthNumber, dayNumber);
              const infos = entryDays.get(iso) ?? [];
              const primaryType = infos[0] ? typeById.get(infos[0].entry.typeId) : undefined;
              const secondaryType = infos[1] ? typeById.get(infos[1].entry.typeId) : undefined;
              const isWeekend = calendar.isWeekend(iso);
              const holidayName = calendar.holidayName(iso);
              const holiday = calendar.holidays.get(iso);
              const isFestival = holiday?.optional ?? false;
              const isCompanyHoliday = Boolean(holiday && !isFestival && holiday.source === 'custom');
              const festivalSelected = isFestival && calendar.isHoliday(iso);
              const showEntry = infos.length > 0 && (legacyWeekendEntries || (!isWeekend && (calendar.isWorkingDay(iso) || festivalSelected)));
              const selected = selection ? iso >= selection.start && iso <= selection.end : false;
              const isBridge = bridgeDays?.has(iso) && infos.length === 0;
              const highlighted = highlightDates?.has(iso) ?? false;
              const tentative = infos[0]?.entry.status === 'tentative';
              const half = infos[0]?.half ?? false;

              const classes = [
                'month-block__day',
                isWeekend && 'is-weekend',
                holidayName && !isFestival && !isCompanyHoliday && 'is-holiday',
                isCompanyHoliday && 'is-company-holiday',
                isFestival && 'is-festival',
                festivalSelected && 'is-festival-selected',
                showEntry && 'is-entry',
                showEntry && tentative && 'is-tentative',
                showEntry && half && 'is-half',
                selected && 'is-selected',
                isBridge && 'is-bridge',
                highlighted && 'is-highlighted',
                iso === today && 'is-today',
              ]
                .filter(Boolean)
                .join(' ');

              const background = festivalSelected && !isWeekend
                ? festivalTypeColor
                : showEntry && primaryType
                  ? secondaryType
                    ? `linear-gradient(135deg, ${primaryType.color} 50%, ${secondaryType.color} 50%)`
                    : primaryType.color
                  : undefined;
              const textStyle = festivalSelected && !isWeekend
                ? entryTextStyle(festivalTypeColor)
                : showEntry && primaryType
                  ? entryTextStyle(primaryType.color)
                  : undefined;

              const label = [
                dayProps ? `${WEEKDAY_SHORT[weekday(iso)]} ${dayNumber} ${MONTH_NAMES[monthNumber - 1]} ${year}` : `${WEEKDAY_SHORT[weekday(iso)]} ${iso}`,
                iso === today && 'today',
                holidayName &&
                  `${isFestival ? (festivalSelected ? 'selected festival' : 'optional festival') : isCompanyHoliday ? 'company holiday' : 'public holiday'}: ${holidayName}`,
                isWeekend && 'non-working day',
                ...infos.map(
                  (info) =>
                    `${typeById.get(info.entry.typeId)?.name ?? 'Entry'}${info.half ? ' (half day)' : ''}, ${info.entry.status}${!dayProps && info.entry.note ? `: ${info.entry.note}` : ''}`,
                ),
                isBridge && 'bridge day',
              ]
                .filter(Boolean)
                .join(', ');

              return (
                <div
                  key={iso}
                  role="gridcell"
                  data-date={iso}
                  data-stripe-color={showEntry && tentative && primaryType ? festivalSelected ? festivalTypeColor : primaryType.color : undefined}
                  data-stripe-secondary={showEntry && tentative && !festivalSelected ? secondaryType?.color : undefined}
                  className={classes}
                  style={background ? showEntry && tentative && primaryType
                    ? tentativeEntryStyle(festivalSelected ? festivalTypeColor : primaryType.color, half, festivalSelected ? undefined : secondaryType?.color)
                    : { background, ...textStyle } : undefined}
                  aria-selected={dayProps ? selected : undefined}
                  aria-current={iso === today ? 'date' : undefined}
                  aria-label={label}
                  title={label}
                  {...dayProps?.(iso)}
                >
                  <span className="month-block__number">{dayNumber}</span>
                  {holidayName && (
                    <span
                      className={`year-grid__marker year-grid__marker--holiday${isFestival ? ' year-grid__marker--festival' : ''}${festivalSelected ? ' year-grid__marker--festival-selected' : ''}`}
                      aria-hidden="true"
                    >
                      {festivalSelected ? '✓' : isCompanyHoliday ? '✦' : '★'}
                    </span>
                  )}
                  {isBridge && (
                    <span className="year-grid__marker year-grid__marker--bridge" aria-hidden="true">
                      ◆
                    </span>
                  )}
                </div>
              );
                    })}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
  );
}
