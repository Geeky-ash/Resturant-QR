'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { METHOD_LABEL, STATUS_LABEL, api, clockTime, connect, lineName, money, pad } from '@/lib/client';
import type { PayMethod, TableBill } from '@/lib/types';
import { DietMark, Icon, Seal } from '@/components/ui';

export default function Bill({ token, tableName }: { token: string; tableName: string }) {
  const [bill, setBill] = useState<TableBill | null>(null);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const [paid, setPaid] = useState<{ total: number; method: PayMethod } | null>(null);
  const [asked, setAsked] = useState<'' | 'waiting' | 'coming'>('');
  const totalRef = useRef(0);

  useEffect(() => {
    const load = () =>
      api<TableBill>(`/api/public/table/${token}/bill`)
        .then((b) => {
          setBill(b);
          totalRef.current = b.total;
          setError('');
        })
        .catch((e) => setError(e.message));
    const socket = connect();
    socket.on('connect', () => {
      setLive(true);
      socket.emit('table', { tableToken: token });
      load();
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('bill:changed', load);
    socket.on('bill:closed', ({ method }: { method: PayMethod }) => {
      setPaid({ total: totalRef.current, method });
      setAsked('');
      // The orders on this phone belonged to the bill just paid.
      localStorage.removeItem(`vinanti.orders.${token}`);
    });
    socket.on('call:ack', ({ reason }: { reason: string }) => reason === 'bill' && setAsked('coming'));
    return () => {
      socket.disconnect();
    };
  }, [token]);

  async function toggleService(on: boolean) {
    try {
      setBill(await api<TableBill>(`/api/public/table/${token}/service`, { method: 'POST', body: { on } }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function askForBill() {
    try {
      await api(`/api/public/table/${token}/call`, { method: 'POST', body: { reason: 'bill' } });
      setAsked('waiting');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (paid) {
    return (
      <main className="guest status">
        <article className="o-label paper b-paid">
          <Seal tone="ox" className="b-paid-seal">
            <Icon name="check" size={34} strokeWidth={2.2} />
          </Seal>
          <h1>Thank you</h1>
          <p className="o-meta">
            {tableName} · {money(paid.total, bill?.restaurant.currency)} paid by {METHOD_LABEL[paid.method]}
          </p>
          <p>We hope to pour you another soon.</p>
        </article>
        <Link className="btn-ghost block" href={`/t/${token}`}>
          Back to the menu
        </Link>
      </main>
    );
  }

  const cur = bill?.restaurant.currency ?? '₹';
  const orders = bill?.orders ?? [];
  const cooking = orders.filter((o) => ['new', 'preparing'].includes(o.status)).length;

  return (
    <main className="guest status">
      <article className="o-label paper b-label">
        <header className="o-head">
          <h1 className="b-title">Your bill</h1>
          {bill && <p className="b-total">{money(bill.total, cur)}</p>}
          <p className="o-meta">
            {tableName}
            {orders.length > 0 && ` · ${orders.length === 1 ? '1 order' : `${orders.length} orders`} since ${clockTime(orders[0].createdAt)}`}
          </p>
          <p className={`live ${live ? 'on' : ''}`}>{live ? 'Updates live' : 'Reconnecting…'}</p>
        </header>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {bill && orders.length === 0 && (
          <div className="b-empty">
            <p>Nothing on your bill yet.</p>
            <Link className="btn-ghost sm" href={`/t/${token}`}>
              See the menu
            </Link>
          </div>
        )}

        {orders.map((o) => (
          <section key={o.id} className="b-round" aria-label={`Order ${pad(o.number)}`}>
            <h2>
              <span>Order {pad(o.number)}</span>
              <span>
                {clockTime(o.createdAt)}
                {o.status !== 'served' && ` · ${STATUS_LABEL[o.status]}`}
              </span>
            </h2>
            <ul className="o-lines">
              {o.lines.map((l) => (
                <li key={`${l.itemId}-${l.portion ?? ''}`}>
                  <span className="o-qty">{l.qty}×</span>
                  <span className="o-name">
                    {!l.drink && <DietMark veg={l.veg} />}
                    {lineName(l)}
                  </span>
                  <span className="o-price">{money(l.price * l.qty, cur)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {bill && orders.length > 0 && (
          <>
            <BillSums bill={bill} cur={cur} />
            {bill.restaurant.serviceRate > 0 && (
              <label className="b-service">
                <input type="checkbox" checked={bill.service} onChange={(e) => toggleService(e.target.checked)} />
                <span>
                  Add a {bill.restaurant.serviceRate}% service charge for the staff
                  <small>Optional, and entirely your choice.</small>
                </span>
              </label>
            )}
            {cooking > 0 && (
              <p className="muted small center">
                {cooking === 1 ? 'One order is' : `${cooking} orders are`} still with the kitchen. Anything else you order joins this bill.
              </p>
            )}

            {bill.upiLink ? (
              <div className="b-pay">
                <a className="btn-primary block" href={bill.upiLink}>
                  Pay {money(bill.total, cur)} with a UPI app
                </a>
                <figure className="b-qr">
                  {/* The total is in the address so the code redraws when the bill grows. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/public/table/${token}/upi.svg?a=${bill.total}`} alt={`UPI QR code for ${money(bill.total, cur)}`} width={180} height={180} />
                  <figcaption>Paying from another phone? Scan this with any UPI app.</figcaption>
                </figure>
                <p className="muted small center">Show the payment screen to your server so they can close your table.</p>
              </div>
            ) : (
              <p className="muted small center">Pay at the table by cash, card or UPI.</p>
            )}
          </>
        )}
      </article>

      <div className="o-after">
        {orders.length > 0 && (
          <button className="btn-ghost block" onClick={askForBill} disabled={asked !== ''}>
            {asked === 'coming' ? 'Your server is on the way' : asked === 'waiting' ? 'We’ve told the staff' : 'Ask for the bill at the table'}
          </button>
        )}
        <Link className="btn-ghost block" href={`/t/${token}`}>
          Back to the menu
        </Link>
      </div>
    </main>
  );
}

/** Dishes, then anything added to them, then what to pay. Plain "To pay" when nothing is added. */
function BillSums({ bill, cur }: { bill: TableBill; cur: string }) {
  const t = bill.totals;
  const added = t.service > 0 || (t.gst > 0 && !t.gstInclusive) || t.roundOff !== 0;
  return (
    <div className="b-sums">
      {added && (
        <dl>
          <div>
            <dt>Dishes</dt>
            <dd>{money(t.subtotal, cur)}</dd>
          </div>
          {t.service > 0 && (
            <div>
              <dt>Service charge {t.serviceRate}%</dt>
              <dd>{money(t.service, cur)}</dd>
            </div>
          )}
          {t.gst > 0 && !t.gstInclusive && (
            <div>
              <dt>GST {t.gstRate}%</dt>
              <dd>{money(t.gst, cur)}</dd>
            </div>
          )}
          {t.roundOff !== 0 && (
            <div>
              <dt>Round off</dt>
              <dd>
                {t.roundOff > 0 ? '+' : '−'}
                {money(Math.abs(t.roundOff), cur)}
              </dd>
            </div>
          )}
        </dl>
      )}
      <div className="sheet-total b-sum">
        <span>To pay</span>
        <span>{money(bill.total, cur)}</span>
      </div>
      {t.gst > 0 && t.gstInclusive && <p className="muted small">Includes GST of {money(t.gst, cur)} ({t.gstRate}%).</p>}
    </div>
  );
}
