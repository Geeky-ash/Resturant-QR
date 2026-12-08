'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LINE_LABEL, api, chime, clockTime, connect, lineName, lineState, minutesSince, pad, staff, waitLabel } from '@/lib/client';
import type { LineState, Order, OrderStatus, StaffRole, WaiterCall } from '@/lib/types';
import { DietMark, Icon, Sheet, SheetHead, StaffGate, logout } from '@/components/ui';
import { Bills } from '@/components/Bills';

const COLUMNS: { key: OrderStatus; title: string; action: string; next: OrderStatus }[] = [
  { key: 'new', title: 'New', action: 'Start cooking', next: 'preparing' },
  { key: 'preparing', title: 'Cooking', action: 'Mark ready', next: 'ready' },
  { key: 'ready', title: 'Ready to serve', action: 'Served', next: 'served' },
];

/** Each tap moves a dish one step on; a tap on a ready dish puts it back in the queue (to undo a slip). */
const NEXT_STATE: Record<LineState, LineState> = { queued: 'cooking', cooking: 'ready', ready: 'queued' };
const TAP_HINT: Record<LineState, string> = { queued: 'tap to start cooking', cooking: 'tap when ready', ready: 'tap to put back in the queue' };

const CALL_LABEL: Record<WaiterCall['reason'], string> = {
  assist: 'needs a server',
  bill: 'asked for the bill',
  water: 'wants water',
};

type Boot = { orders: Order[]; calls: WaiterCall[]; role: StaffRole; restaurant: { name: string; currency: string } };

export default function KitchenPage() {
  return (
    <StaffGate title="Kitchen board">
      <Board />
    </StaffGate>
  );
}

/** Keeps a tablet's screen from sleeping while the board is open. Browsers drop the lock when the tab hides, so ask again on return. */
function useWakeLock() {
  const [awake, setAwake] = useState<boolean | null>(null);
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (gone) return void lock.release();
        setAwake(true);
        lock.addEventListener('release', () => setAwake(false));
      } catch {
        setAwake(false);
      }
    };
    take();
    document.addEventListener('visibilitychange', take);
    // Some browsers refuse until the page is touched once.
    window.addEventListener('pointerdown', take);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', take);
      window.removeEventListener('pointerdown', take);
      lock?.release().catch(() => {});
    };
  }, []);
  return awake;
}

function Board() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [calls, setCalls] = useState<WaiterCall[]>([]);
  const [live, setLive] = useState(false);
  const [sound, setSound] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState('');
  const [billsOpen, setBillsOpen] = useState(false);
  const [printing, setPrinting] = useState<Order | null>(null);
  const [restaurant, setRestaurant] = useState({ name: '', currency: '₹' });
  const [role, setRole] = useState<StaffRole | null>(null);
  const awake = useWakeLock();
  const soundRef = useRef(sound);
  soundRef.current = sound;

  useEffect(() => {
    setSound(localStorage.getItem('vinanti.sound') !== 'off');
    setRole(staff.role());
    const load = () =>
      api<Boot>('/api/staff/bootstrap', { auth: true })
        .then((d) => {
          setOrders(d.orders);
          setCalls(d.calls.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)));
          setRestaurant(d.restaurant);
          setRole(d.role);
        })
        .catch((e) => setError(e.message));
    const socket = connect({ asStaff: true });
    socket.on('connect', () => {
      setLive(true);
      load();
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('order:new', (o: Order) => {
      setOrders((list) => [...list.filter((x) => x.id !== o.id), o]);
      setFresh((s) => new Set(s).add(o.id));
      setTimeout(
        () =>
          setFresh((s) => {
            const n = new Set(s);
            n.delete(o.id);
            return n;
          }),
        6000,
      );
      if (soundRef.current) chime();
    });
    socket.on('order:update', (o: Order) => setOrders((list) => list.map((x) => (x.id === o.id ? o : x))));
    socket.on('waiter:call', (c: WaiterCall) => {
      setCalls((list) => [c, ...list.filter((x) => x.id !== c.id)]);
      if (soundRef.current) chime();
    });
    // Answered on another screen.
    socket.on('call:done', ({ id }: { id: string }) => setCalls((list) => list.filter((x) => x.id !== id)));
    const tick = setInterval(() => setNow(Date.now()), 20_000);
    return () => {
      socket.disconnect();
      clearInterval(tick);
    };
  }, []);

  // Print one ticket: render it into the print-only slip, then open the print dialog.
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);

  async function move(order: Order, status: OrderStatus) {
    setOrders((list) => list.map((x) => (x.id === order.id ? { ...x, status } : x)));
    try {
      await api(`/api/staff/orders/${order.id}`, { method: 'PATCH', body: { status }, auth: true });
    } catch (e) {
      setError((e as Error).message);
      setOrders((list) => list.map((x) => (x.id === order.id ? order : x)));
    }
  }

  // Move one dish on. The server may move the whole order too (first dish started: cooking; last ready: ready).
  async function step(order: Order, n: number, state: LineState) {
    const at = new Date().toISOString();
    const local = (l: Order['lines'][number]) => ({
      ...l,
      cookingAt: state === 'queued' ? undefined : l.cookingAt ?? (state === 'cooking' ? at : undefined),
      doneAt: state === 'ready' ? at : undefined,
    });
    setOrders((list) => list.map((x) => (x.id === order.id ? { ...x, lines: x.lines.map((l, i) => (i === n ? local(l) : l)) } : x)));
    try {
      const fresh = await api<Order>(`/api/staff/orders/${order.id}/lines/${n}`, { method: 'PATCH', body: { state }, auth: true });
      setOrders((list) => list.map((x) => (x.id === fresh.id ? fresh : x)));
    } catch (e) {
      setError((e as Error).message);
      setOrders((list) => list.map((x) => (x.id === order.id ? order : x)));
    }
  }

  // Guests are really at the table: send its waiting orders to the cooks.
  async function confirmTable(order: Order) {
    const same = (x: Order) => x.held && x.tableId === order.tableId && x.billId === order.billId;
    setOrders((list) => list.map((x) => (same(x) ? { ...x, held: undefined } : x)));
    try {
      await api(`/api/staff/orders/${order.id}/confirm`, { method: 'POST', auth: true });
    } catch (e) {
      setError((e as Error).message);
      setOrders((list) => list.map((x) => (x.id === order.id ? order : x)));
    }
  }

  async function answer(call: WaiterCall) {
    setCalls((l) => l.filter((x) => x.id !== call.id));
    try {
      await api(`/api/staff/calls/${call.id}/done`, { method: 'POST', auth: true });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function toggleSound() {
    const next = !sound;
    setSound(next);
    localStorage.setItem('vinanti.sound', next ? 'on' : 'off');
    if (next) chime();
  }

  const active = orders.filter((o) => ['new', 'preparing', 'ready'].includes(o.status));

  return (
    <div className="k-shell">
      <header className="k-head">
        <div className="k-brand">
          <h1>Kitchen</h1>
          <span className={`live ${live ? 'on' : ''}`}>{live ? 'Live' : 'Offline'}</span>
          {awake !== null && (
            <span className={`k-awake ${awake ? 'on' : ''}`} title={awake ? 'This screen won’t go to sleep while the board is open' : 'Tap the board once to keep the screen on'}>
              {awake ? 'Screen stays on' : 'Screen may sleep'}
            </span>
          )}
        </div>
        <div className="k-stats">
          {COLUMNS.map((c) => (
            <span key={c.key}>
              {c.title} <b>{active.filter((o) => o.status === c.key).length}</b>
            </span>
          ))}
        </div>
        <div className="k-actions">
          <button className="k-btn" onClick={() => setBillsOpen(true)}>
            <Icon name="receipt" size={17} /> Bills
          </button>
          <button className={`k-btn ${sound ? 'on' : ''}`} onClick={toggleSound} aria-pressed={sound}>
            <Icon name={sound ? 'sound' : 'mute'} size={17} /> Sound {sound ? 'on' : 'off'}
          </button>
          {role === 'admin' && (
            <Link className="k-btn" href="/admin">
              Admin
            </Link>
          )}
          <button className="k-btn" onClick={logout}>
            <Icon name="lock" size={17} /> Lock
          </button>
        </div>
      </header>

      {error && (
        <p className="k-error" role="alert">
          {error} <button onClick={() => setError('')}>Dismiss</button>
        </p>
      )}

      {calls.length > 0 && (
        <ul className="k-calls" aria-live="polite">
          {calls.map((c) => (
            <li key={c.id}>
              <p>
                <b>{c.tableName}</b> {CALL_LABEL[c.reason]} <time>{clockTime(c.at)}</time>
              </p>
              <button onClick={() => answer(c)} aria-label={`Done: tell ${c.tableName} someone is coming`}>
                Done
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="k-board">
        {COLUMNS.map((col) => {
          // Orders waiting for a table check go first: nothing happens to them until someone looks.
          const list = active
            .filter((o) => o.status === col.key)
            .sort((a, b) => Number(Boolean(b.held)) - Number(Boolean(a.held)) || Date.parse(a.createdAt) - Date.parse(b.createdAt));
          return (
            <section key={col.key} className={`k-col k-${col.key}`} aria-label={col.title}>
              <h2>
                {col.title} <span>{list.length}</span>
              </h2>
              {list.length === 0 && <p className="k-empty">Nothing here.</p>}
              {list.map((o) => {
                const mins = minutesSince(o.createdAt, now);
                const age = mins >= 20 ? 'late' : mins >= 10 ? 'warm' : '';
                const held = Boolean(o.held);
                const tickable = col.key !== 'ready' && !held;
                const states = o.lines.map(lineState);
                const counts = (['ready', 'cooking', 'queued'] as const)
                  .map((k) => [k, states.filter((x) => x === k).length] as const)
                  .filter(([, n]) => n);
                const started = states.some((x) => x !== 'queued');
                return (
                  <article key={o.id} className={`k-ticket paper ${fresh.has(o.id) ? 'fresh' : ''} ${held ? 'held' : ''}`}>
                    <header>
                      <span className="k-table">{o.tableName}</span>
                      <span className="k-no">#{pad(o.number)}</span>
                      <span className={`k-age ${age}`} title={`Waiting ${mins} minutes`}>
                        {waitLabel(mins)}
                      </span>
                    </header>
                    {held && <p className="k-hold">First order from this table. Check someone is sitting there before it goes to the cooks.</p>}
                    {tickable && o.lines.length > 1 && (
                      <p className="k-progress">
                        {started
                          ? counts.map(([k, n]) => `${n} ${k === 'queued' ? 'in queue' : k}`).join(' · ')
                          : 'Tap a dish to start it, and again when it’s ready'}
                      </p>
                    )}
                    <ul>
                      {o.lines.map((l, i) => {
                        const body = (
                          <>
                            <b>{l.qty}</b>
                            {l.drink ? <span className="k-drink">Bar</span> : <DietMark veg={l.veg} />}
                            <span className="k-dish">{l.name}</span>
                            {l.portion && <span className={`k-portion ${l.portion}`}>{l.portion}</span>}
                          </>
                        );
                        return (
                          <li key={`${l.itemId}-${l.portion ?? ''}`} className={tickable ? states[i] : ''}>
                            {tickable ? (
                              <button
                                className="k-line"
                                onClick={() => step(o, i, NEXT_STATE[states[i]])}
                                aria-label={`${l.qty} ${lineName(l)}: ${LINE_LABEL[states[i]].toLowerCase()}, ${TAP_HINT[states[i]]}`}
                              >
                                <span className="k-tick" aria-hidden>
                                  {states[i] === 'ready' && <Icon name="check" size={16} strokeWidth={2.6} />}
                                </span>
                                {body}
                                {started && <span className="k-state">{LINE_LABEL[states[i]]}</span>}
                              </button>
                            ) : (
                              body
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    {o.note && (
                      <p className="k-note">
                        <strong>Note</strong> {o.note}
                      </p>
                    )}
                    {held ? (
                      <footer>
                        <button className="k-go" onClick={() => confirmTable(o)}>
                          Confirm table
                        </button>
                        <button
                          className="k-cancel"
                          onClick={() => window.confirm(`Reject order #${pad(o.number)}? ${o.tableName} will see it was cancelled.`) && move(o, 'cancelled')}
                        >
                          Reject
                        </button>
                      </footer>
                    ) : (
                    <footer>
                      <button className="k-go" onClick={() => move(o, col.next)}>
                        {col.action}
                      </button>
                      <button className="k-print-btn" onClick={() => setPrinting(o)} aria-label={`Print ticket #${pad(o.number)}`}>
                        Print
                      </button>
                      {col.key === 'new' && (
                        <button
                          className="k-cancel"
                          onClick={() => window.confirm(`Cancel order #${pad(o.number)} for ${o.tableName}?`) && move(o, 'cancelled')}
                        >
                          Cancel
                        </button>
                      )}
                    </footer>
                    )}
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>

      <Sheet open={billsOpen} onClose={() => setBillsOpen(false)} title="Bills" className="paper wide">
        <div className="sheet-body">
          <SheetHead title="Bills" onClose={() => setBillsOpen(false)} />
          <Bills cur={restaurant.currency} />
        </div>
      </Sheet>

      {printing && <TicketSlip order={printing} restaurant={restaurant.name} />}
    </div>
  );
}

/** An 80mm kitchen ticket. Hidden on screen; the only thing on the page when printing. */
function TicketSlip({ order, restaurant }: { order: Order; restaurant: string }) {
  return (
    <section className="k-slip" aria-hidden>
      <p className="k-slip-name">{restaurant}</p>
      <p className="k-slip-table">{order.tableName}</p>
      <p className="k-slip-meta">
        Order #{pad(order.number)} · {clockTime(order.createdAt)}
      </p>
      <table>
        <tbody>
          {order.lines.map((l) => (
            <tr key={`${l.itemId}-${l.portion ?? ''}`}>
              <td className="q">{l.qty}×</td>
              <td>{lineName(l)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {order.note && <p className="k-slip-note">Note: {order.note}</p>}
      <p className="k-slip-foot">Printed {clockTime(new Date().toISOString())}</p>
    </section>
  );
}
