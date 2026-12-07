import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, connect, chime, pad, minutesSince, clockTime } from '../lib.js';
import { StaffGate, DietMark, Icon, logout } from '../ui.jsx';

const COLUMNS = [
  { key: 'new', title: 'New', action: 'Start cooking', next: 'preparing' },
  { key: 'preparing', title: 'Cooking', action: 'Mark ready', next: 'ready' },
  { key: 'ready', title: 'Ready to serve', action: 'Served', next: 'served' },
];

const CALL_LABEL = { assist: 'needs a server', bill: 'asked for the bill', water: 'wants water' };

export default function Kitchen() {
  return (
    <StaffGate title="Kitchen board">
      <Board />
    </StaffGate>
  );
}

function Board() {
  const [orders, setOrders] = useState([]);
  const [calls, setCalls] = useState([]);
  const [live, setLive] = useState(false);
  const [sound, setSound] = useState(() => localStorage.getItem('rqr.sound') !== 'off');
  const [now, setNow] = useState(Date.now());
  const [fresh, setFresh] = useState(() => new Set());
  const [error, setError] = useState('');
  const soundRef = useRef(sound);
  soundRef.current = sound;

  useEffect(() => {
    const load = () =>
      api('/api/staff/bootstrap', { auth: true })
        .then((d) => setOrders(d.orders))
        .catch((e) => setError(e.message));
    const socket = connect({ asStaff: true });
    socket.on('connect', () => {
      setLive(true);
      load();
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('order:new', (o) => {
      setOrders((list) => [...list.filter((x) => x.id !== o.id), o]);
      setFresh((s) => new Set(s).add(o.id));
      setTimeout(() => setFresh((s) => { const n = new Set(s); n.delete(o.id); return n; }), 6000);
      if (soundRef.current) chime();
    });
    socket.on('order:update', (o) => setOrders((list) => list.map((x) => (x.id === o.id ? o : x))));
    socket.on('waiter:call', (c) => {
      setCalls((list) => [c, ...list].slice(0, 6));
      if (soundRef.current) chime();
    });
    const tick = setInterval(() => setNow(Date.now()), 20_000);
    return () => {
      socket.disconnect();
      clearInterval(tick);
    };
  }, []);

  async function move(order, status) {
    setOrders((list) => list.map((x) => (x.id === order.id ? { ...x, status } : x)));
    try {
      await api(`/api/staff/orders/${order.id}`, { method: 'PATCH', body: { status }, auth: true });
    } catch (e) {
      setError(e.message);
      setOrders((list) => list.map((x) => (x.id === order.id ? order : x)));
    }
  }

  function toggleSound() {
    const next = !sound;
    setSound(next);
    localStorage.setItem('rqr.sound', next ? 'on' : 'off');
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
        <div className="k-stats mono">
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
          <Link className="k-btn" to="/admin">Admin</Link>
          <button className="k-btn" onClick={logout}><Icon name="lock" size={17} /> Lock</button>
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
              <b>{c.tableName}</b> {CALL_LABEL[c.reason]} <span className="mono">{clockTime(c.at)}</span>
              <button onClick={() => setCalls((l) => l.filter((x) => x.id !== c.id))}>Done</button>
            </li>
          ))}
        </ul>
      )}

      <div className="k-board">
        {COLUMNS.map((col) => {
          const list = active
            .filter((o) => o.status === col.key)
            .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
          return (
            <section key={col.key} className={`k-col k-${col.key}`} aria-label={col.title}>
              <h2>
                {col.title} <span className="mono">{list.length}</span>
              </h2>
              {list.length === 0 && <p className="k-empty">Nothing here.</p>}
              {list.map((o) => {
                const mins = minutesSince(o.createdAt, now);
                const age = mins >= 20 ? 'late' : mins >= 10 ? 'warm' : '';
                return (
                  <article key={o.id} className={`k-ticket ${fresh.has(o.id) ? 'fresh' : ''}`}>
                    <header>
                      <span className="k-table">{o.tableName}</span>
                      <span className="mono muted">#{pad(o.number)}</span>
                      <span className={`k-age mono ${age}`} title={`Waiting ${mins} minutes`}>
                        {mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`}
                      </span>
                    </header>
                    <ul>
                      {o.lines.map((l) => (
                        <li key={l.itemId}>
                          <b className="mono">{l.qty}</b>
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
                      <button className="k-go" onClick={() => move(o, col.next)}>{col.action}</button>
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
