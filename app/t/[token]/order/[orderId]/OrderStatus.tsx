'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, clockTime, connect, money, pad } from '@/lib/client';
import type { Order } from '@/lib/types';
import { DietMark } from '@/components/ui';

const STEPS = [
  { key: 'new', title: 'Sent to the kitchen', hint: 'The kitchen has your ticket.' },
  { key: 'preparing', title: 'Being cooked', hint: 'Your food is on the fire.' },
  { key: 'ready', title: 'Ready', hint: 'Coming to your table now.' },
  { key: 'served', title: 'Served', hint: 'Enjoy your meal.' },
] as const;

export default function OrderStatus({ token, initial }: { token: string; initial: Order }) {
  const [order, setOrder] = useState(initial);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const socket = connect();
    socket.on('connect', () => {
      setLive(true);
      socket.emit('track', { orderId: initial.id, tableToken: token });
      // Catch anything that changed while the phone was asleep or offline.
      api<Order>(`/api/public/orders/${initial.id}?t=${encodeURIComponent(token)}`).then(setOrder).catch(() => {});
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('order:update', (o: Order) => o.id === initial.id && setOrder(o));
    return () => {
      socket.disconnect();
    };
  }, [initial.id, token]);

  const cancelled = order.status === 'cancelled';
  const reached = STEPS.findIndex((s) => s.key === order.status);
  const at = (key: string) => order.history.find((h) => h.status === key)?.at;

  return (
    <main className="guest status">
      <div className="ticket">
        <div className="ticket-top">
          <h1 className="ticket-no">
            <span>Order</span> {pad(order.number)}
          </h1>
          <p className="ticket-meta">
            {order.tableName} · placed {clockTime(order.createdAt)}
          </p>
          <p className={`live ${live ? 'on' : ''}`}>{live ? 'Updates live' : 'Reconnecting…'}</p>
        </div>

        {cancelled ? (
          <div className="cancelled">
            <h2>This order was cancelled</h2>
            <p>Please speak to a member of staff if you weren’t expecting this.</p>
          </div>
        ) : (
          <ol className="steps">
            {STEPS.map((s, i) => {
              const state = i < reached ? 'done' : i === reached ? 'current' : 'todo';
              const time = at(s.key);
              return (
                <li key={s.key} className={state} aria-current={state === 'current' ? 'step' : undefined}>
                  <span className="dot" aria-hidden />
                  <div>
                    <strong>{s.title}</strong>
                    {state === 'current' && <p>{s.hint}</p>}
                  </div>
                  {time && <time>{clockTime(time)}</time>}
                </li>
              );
            })}
          </ol>
        )}

        <div className="perforation" aria-hidden />

        <ul className="ticket-lines">
          {order.lines.map((l) => (
            <li key={l.itemId}>
              <span className="qty">{l.qty}×</span>
              <span>
                <DietMark veg={l.veg} />
                {l.name}
              </span>
              <span>{money(l.price * l.qty, order.currency)}</span>
            </li>
          ))}
        </ul>
        {order.note && <p className="ticket-note">“{order.note}”</p>}
        <div className="sheet-total">
          <span>Total</span>
          <span>{money(order.total, order.currency)}</span>
        </div>
      </div>

      <Link className="btn-ghost block" href={`/t/${token}`}>
        Order something else
      </Link>
    </main>
  );
}
