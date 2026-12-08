'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, clockTime, connect, lineName, money, pad } from '@/lib/client';
import type { Order } from '@/lib/types';
import { DietMark, Icon } from '@/components/ui';

const STEPS = [
  { key: 'new', title: 'Sent to the kitchen', hint: 'The kitchen has your ticket.' },
  { key: 'preparing', title: 'Being cooked', hint: 'Your food is on the fire.' },
  { key: 'ready', title: 'Ready', hint: 'Coming to your table now.' },
  { key: 'served', title: 'Served', hint: 'Enjoy your meal.' },
] as const;

/** "Dal Makhani, Jeera Rice and Butter Naan" */
const listNames = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export default function OrderStatus({ token, initial }: { token: string; initial: Order }) {
  const [order, setOrder] = useState(initial);
  const [live, setLive] = useState(false);
  // The stage that just changed while the page was open gets its stamp pressed.
  const [stamped, setStamped] = useState<string | null>(null);
  const lastStatus = useRef(initial.status);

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

  useEffect(() => {
    if (order.status !== lastStatus.current) {
      lastStatus.current = order.status;
      setStamped(order.status);
    }
  }, [order.status]);

  const cancelled = order.status === 'cancelled';
  const reached = STEPS.findIndex((s) => s.key === order.status);
  const at = (key: string) => order.history.find((h) => h.status === key)?.at;
  // The kitchen ticks dishes as they finish, so the guest can see which ones are ready.
  const allReady = order.status === 'ready' || order.status === 'served';
  const readyLines = allReady ? [] : order.lines.filter((l) => l.doneAt);
  const cookingLines = order.lines.filter((l) => !l.doneAt);
  const cookingHint = readyLines.length
    ? `${listNames(readyLines.map(lineName))} ${readyLines.length === 1 ? 'is' : 'are'} ready. Now cooking ${listNames(cookingLines.map(lineName))}.`
    : null;

  return (
    <main className="guest status">
      <article className={`o-label paper ${cancelled ? 'void' : ''}`}>
        <header className="o-head">
          <p className="o-ribbon caps">Order</p>
          <h1 className="o-no">{pad(order.number)}</h1>
          <p className="o-meta">
            {order.tableName} · placed {clockTime(order.createdAt)}
          </p>
          <p className={`live ${live ? 'on' : ''}`}>{live ? 'Updates live' : 'Reconnecting…'}</p>
        </header>

        {cancelled ? (
          <div className="o-cancelled">
            <h2>This order was cancelled</h2>
            <p>Please speak to a member of staff if you weren’t expecting this.</p>
          </div>
        ) : (
          <ol className="o-steps">
            {STEPS.map((s, i) => {
              const state = i < reached ? 'done' : i === reached ? 'current' : 'todo';
              const time = at(s.key);
              return (
                <li key={s.key} className={`${state} ${stamped === s.key ? 'just' : ''}`} aria-current={state === 'current' ? 'step' : undefined}>
                  <span className="o-stamp" aria-hidden>
                    {state !== 'todo' && <Icon name="check" size={16} strokeWidth={2.4} />}
                  </span>
                  <div>
                    <strong>{s.title}</strong>
                    {state === 'current' && <p>{s.key === 'preparing' && cookingHint ? cookingHint : s.hint}</p>}
                  </div>
                  {time && <time>{clockTime(time)}</time>}
                </li>
              );
            })}
          </ol>
        )}

        <div className="rule o-rule" aria-hidden />

        <ul className="o-lines">
          {order.lines.map((l) => (
            <li key={`${l.itemId}-${l.portion ?? ''}`} className={l.doneAt && !allReady && !cancelled ? 'ready' : ''}>
              <span className="o-qty">{l.qty}×</span>
              <span className="o-name">
                {!l.drink && <DietMark veg={l.veg} />}
                {lineName(l)}
                {l.doneAt && !allReady && !cancelled && (
                  <span className="o-ready">
                    <Icon name="check" size={13} strokeWidth={2.6} /> Ready
                  </span>
                )}
              </span>
              <span className="o-price">{money(l.price * l.qty, order.currency)}</span>
            </li>
          ))}
        </ul>
        {order.note && <p className="o-note">“{order.note}”</p>}
        <div className="sheet-total">
          <span>Total</span>
          <span>{money(order.total, order.currency)}</span>
        </div>
        <p className="muted small center">You pay at the table when you’re done.</p>

        {cancelled && (
          <span className="o-void" aria-hidden>
            Void
          </span>
        )}
      </article>

      <div className="o-after">
        <Link className="btn-ghost block" href={`/t/${token}`}>
          Order something else
        </Link>
        <Link className="btn-ghost block" href={`/t/${token}/bill`}>
          Your table’s bill
        </Link>
      </div>
    </main>
  );
}
