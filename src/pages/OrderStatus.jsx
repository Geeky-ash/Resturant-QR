import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, connect, money, pad, clockTime } from '../lib.js';
import { DietMark, Notice } from '../ui.jsx';

const STEPS = [
  { key: 'new', title: 'Sent to the kitchen', hint: 'The kitchen has your ticket.' },
  { key: 'preparing', title: 'Being cooked', hint: 'Your food is on the fire.' },
  { key: 'ready', title: 'Ready', hint: 'Coming to your table now.' },
  { key: 'served', title: 'Served', hint: 'Enjoy your meal.' },
];

export default function OrderStatus() {
  const { token, orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);

  useEffect(() => {
    const load = () =>
      api(`/api/public/orders/${orderId}?t=${encodeURIComponent(token)}`)
        .then(setOrder)
        .catch((e) => setError(e.message));
    load();
    const socket = connect();
    socket.on('connect', () => {
      setLive(true);
      socket.emit('track', { orderId, tableToken: token });
      load(); // catch anything missed while disconnected
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('order:update', (o) => o.id === orderId && setOrder(o));
    return () => socket.disconnect();
  }, [orderId, token]);

  if (error && !order) {
    return (
      <main className="c-shell c-center">
        <Notice title="Order not found" body={error}>
          <Link className="btn-primary" to={`/t/${token}`}>Back to menu</Link>
        </Notice>
      </main>
    );
  }
  if (!order) return <main className="c-shell c-center"><div className="loader" role="status" aria-label="Loading order" /></main>;

  const cancelled = order.status === 'cancelled';
  const reached = STEPS.findIndex((s) => s.key === order.status);
  const at = (key) => order.history.find((h) => h.status === key)?.at;

  return (
    <main className="c-shell status">
      <div className="ticket">
        <div className="ticket-top">
          <h1 className="ticket-no">
            <span className="muted">Order</span> {pad(order.number)}
          </h1>
          <p className="ticket-meta">
            {order.tableName} · placed {clockTime(order.createdAt)}
          </p>
          <p className={`live ${live ? 'on' : ''}`}>{live ? 'Updates live' : 'Reconnecting…'}</p>
        </div>

        {cancelled ? (
          <div className="cancelled">
            <h2>This order was cancelled</h2>
            <p>Please speak to a member of staff if this wasn’t expected.</p>
          </div>
        ) : (
          <ol className="steps">
            {STEPS.map((s, i) => {
              const state = i < reached ? 'done' : i === reached ? 'current' : 'todo';
              return (
                <li key={s.key} className={state} aria-current={state === 'current' ? 'step' : undefined}>
                  <span className="dot" aria-hidden />
                  <div>
                    <strong>{s.title}</strong>
                    {state === 'current' && <p>{s.hint}</p>}
                  </div>
                  {at(s.key) && <time className="mono muted">{clockTime(at(s.key))}</time>}
                </li>
              );
            })}
          </ol>
        )}

        <div className="perforation" aria-hidden />

        <ul className="ticket-lines">
          {order.lines.map((l) => (
            <li key={l.itemId}>
              <span className="mono qty">{l.qty}×</span>
              <span><DietMark veg={l.veg} />{l.name}</span>
              <span className="mono">{money(l.price * l.qty, order.currency)}</span>
            </li>
          ))}
        </ul>
        {order.note && <p className="ticket-note">“{order.note}”</p>}
        <div className="sheet-total">
          <span>Total</span>
          <span className="mono">{money(order.total, order.currency)}</span>
        </div>
      </div>

      <Link className="btn-ghost block" to={`/t/${token}`}>Order something else</Link>
    </main>
  );
}
