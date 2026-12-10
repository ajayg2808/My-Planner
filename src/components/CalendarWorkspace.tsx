import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { App } from '../App';
import { db } from '../data/db';
import { addTeamMember, removeTeamMember } from '../data/repository';
import { decodeSharedPlan, sharedPlanName } from '../data/share';
import { PlannerProvider } from '../state/PlannerProvider';
import { useToast } from '../state/toast';
import { SharedPlanView } from './SharedPlanView';
import { CalendarSlot, TopBarOverflow } from './TopBar';

export function CalendarWorkspace() {
  const [hash, setHash] = useState(() => window.location.hash);
  const [busy, setBusy] = useState(false);
  const team = useLiveQuery(() => db.team.toArray(), []);
  const { notify } = useToast();
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  const token = hash.startsWith('#share=') ? hash.slice(7) : null;
  const incoming = useMemo(() => {
    if (token === null) return null;
    try { return decodeSharedPlan(token); }
    catch { return null; }
  }, [token]);
  const savedId = hash.startsWith('#calendar=') ? hash.slice(10) : null;
  const saved = team?.find(member => member.id === savedId);
  const plan = incoming ?? saved?.plan;
  const matchingSaved = useMemo(() => {
    if (!incoming) return undefined;
    const snapshot = JSON.stringify(incoming);
    return team?.find(member => JSON.stringify(member.plan) === snapshot);
  }, [incoming, team]);
  const navigate = (id: string) => {
    const next = id ? `#calendar=${id}` : '';
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}${next}`);
    setHash(next);
  };
  const switcher = (
    <label className="calendar-switcher">
      Calendar
      <select value={saved?.id ?? matchingSaved?.id ?? (incoming ? 'preview' : '')} onChange={event => navigate(event.target.value)} disabled={busy}>
        <option value="">My calendar</option>
        {incoming && !matchingSaved && <option value="preview">{sharedPlanName(incoming)} (preview)</option>}
        {team?.map(member => <option key={member.id} value={member.id}>{sharedPlanName(member.plan)} · {member.plan.year}</option>)}
      </select>
    </label>
  );
  const save = async () => {
    if (!incoming || busy) return;
    setBusy(true);
    try {
      const id = await addTeamMember(sharedPlanName(incoming), '#64748b', incoming);
      navigate(id);
      notify('Shared calendar saved on this device.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save this calendar.', 'danger');
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!saved || !window.confirm(`Remove ${sharedPlanName(saved.plan)} from this device?`)) return;
    setBusy(true);
    try {
      await removeTeamMember(saved.id);
      navigate('');
      notify('Shared calendar removed.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove this calendar.', 'danger');
    } finally { setBusy(false); }
  };
  if (savedId && team === undefined) return <p role="status">Loading saved calendar…</p>;
  if ((token !== null || savedId !== null) && !plan) return (
    <main className="panel"><h1>My Planner</h1><p role="alert">This calendar link is invalid or the saved calendar is no longer on this device.</p>
      <button className="button" onClick={() => navigate('')}>Open my calendar</button></main>
  );
  if (plan) return <SharedPlanView plan={plan} controls={<SharedControls switcher={switcher}>
    {incoming && !matchingSaved && <button className="button button--primary" disabled={busy || !team} onClick={() => void save()}>Add to my planner</button>}
    {incoming && matchingSaved && <button className="button" onClick={() => navigate(matchingSaved.id)}>Open saved calendar</button>}
    {saved && <button className="button button--danger-outline" disabled={busy} onClick={() => void remove()}>Remove calendar</button>}
  </SharedControls>} />;
  return <PlannerProvider><App calendarSwitcher={team?.length ? switcher : undefined} /></PlannerProvider>;
}

function SharedControls({ switcher, children }: { switcher: ReactNode; children: ReactNode }) {
  const [fits, setFits] = useState(true);
  const rowRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = rowRef.current;
    const slot = slotRef.current;
    const header = row?.parentElement;
    if (!row || !slot || !header) return;
    const visible = (element: Element) => getComputedStyle(element).display !== 'none';
    const width = (elements: Element[]) => elements.reduce((sum, element) => sum + element.getBoundingClientRect().width, 0);
    const update = () => {
      const headerStyle = getComputedStyle(header);
      const headerItems = [...header.children].filter(child => child !== row && visible(child));
      const rowItems = [...row.children].filter(child => child !== slot && !child.classList.contains('topbar__overflow') && visible(child));
      const required = parseFloat(headerStyle.paddingLeft) + parseFloat(headerStyle.paddingRight) +
        width(headerItems) + parseFloat(headerStyle.columnGap || '0') * headerItems.length +
        width(rowItems) + parseFloat(getComputedStyle(row).columnGap || '0') * rowItems.length + slot.getBoundingClientRect().width;
      setFits(header.clientWidth >= required);
    };
    const observer = new ResizeObserver(update);
    observer.observe(header);
    observer.observe(slot);
    update();
    return () => observer.disconnect();
  });
  return <div className="button-row" ref={rowRef}>
    <CalendarSlot fits={fits} slotRef={slotRef}>{switcher}</CalendarSlot>
    {children}
    {!fits && <TopBarOverflow calendarSwitcher={switcher} />}
  </div>;
}
