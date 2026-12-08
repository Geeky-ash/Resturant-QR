'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, chime, clockTime, connect, minutesSince, pad, waitLabel } from '@/lib/client';
import type { Order, OrderStatus, WaiterCall } from '@/lib/types';
import { DietMark, Icon, StaffGate, logout } from '@/components/ui';

const COLUMNS: { key: OrderStatus; title: string; action: string; next: OrderStatus }[] = [
  { key: 'new', title: 'New', action: 'Start cooking', next: 'preparing' },
  { key: 'preparing', title: 'Cooking', action: 'Mark ready', next: 'ready' },
  { key: 'ready', title: 'Ready to serve', action: 'Served', next: 'served' },
];

const CALL_LABEL: Record<WaiterCall['reason'], string> = {
  assist: 'needs a server',
  bill: 'asked for the bill',
  water: 'wants water',
};

export default function KitchenPage() {
  return (
    <StaffGate title="Kitchen board">
      <Board />
    </StaffGate>
  );
}

function Board() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [calls, setCalls] = useState<WaiterCall[]>([]);
  const [live, setLive] = useState(false);
  const [sound, setSound] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState('');
  const soundRef = useRef(sound);
  soundRef.current = sound;

  useEffect(() => {
    setSound(localStorage.getItem('vinanti.sound') !== 'off');
    const load = () =>
      api<{ orders: Order[] }>('/api/staff/bootstrap', { auth: true })
        .then((d) => setOrders(d.orders))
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
      setCalls((list) => [c, ...list].slice(0, 6));
      if (soundRef.current) chime();
    });
    const tick = setInterval(() => setNow(Date.now()), 20_000);
    return () => {
      socket.disconnect();
      clearInterval(tick);
    };
  }, []);

  async function move(order: Order, status: OrderStatus) {
    setOrders((list) => list.map((x) => (x.id === order.id ? { ...x, status } : x)));
    try {
      await api(`/api/staff/orders/${order.id}`, { method: 'PATCH', body: { status }, auth: true });
    } catch (e) {
      setError((e as Error).message);
      setOrders((list) => list.map((x) => (x.id === order.id ? order : x)));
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
        </div>
        <div className="k-stats">
          {COLUMNS.map((c) => (
            <span key={c.key}>
              {c.title} <b>{active.filter((o) => o.status === c.key).length}</b>
            </span>
          ))}
        </div>
        <div className="k-actions">
          <button className={`k-btn ${sound ? 'on' : ''}`} onClick={toggleSound} aria-pressed={sound}>
            <Icon name={sound ? 'sound' : 'mute'} size={17} /> Sound {sound ? 'on' : 'off'}
          </button>
          <Link className="k-btn" href="/admin">
            Admin
          </Link>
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
              <button onClick={() => setCalls((l) => l.filter((x) => x.id !== c.id))}>Done</button>
            </li>
          ))}
        </ul>
      )}

      <div className="k-board">
        {COLUMNS.map((col) => {
          const list = active.filter((o) => o.status === col.key).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
          return (
            <section key={col.key} className={`k-col k-${col.key}`} aria-label={col.title}>
              <h2>
                {col.title} <span>{list.length}</span>
              </h2>
              {list.length === 0 && <p className="k-empty">Nothing here.</p>}
              {list.map((o) => {
                const mins = minutesSince(o.createdAt, now);
                const age = mins >= 20 ? 'late' : mins >= 10 ? 'warm' : '';
                return (
                  <article key={o.id} className={`k-ticket paper ${fresh.has(o.id) ? 'fresh' : ''}`}>
                    <header>
                      <span className="k-table">{o.tableName}</span>
                      <span className="k-no">#{pad(o.number)}</span>
                      <span className={`k-age ${age}`} title={`Waiting ${mins} minutes`}>
                        {waitLabel(mins)}
                      </span>
                    </header>
                    <ul>
                      {o.lines.map((l) => (
                        <li key={l.itemId}>
                          <b>{l.qty}</b>
                          <DietMark veg={l.veg} />
                          {l.name}
                        </li>
                      ))}
                    </ul>
                    {o.note && (
                      <p className="k-note">
                        <strong>Note</strong> {o.note}
                      </p>
                    )}
                    <footer>
                      <button className="k-go" onClick={() => move(o, col.next)}>
                        {col.action}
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
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
