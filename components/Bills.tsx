'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { METHOD_LABEL, api, clockTime, connect, money } from '@/lib/client';
import type { Bill, BillSlip, OpenBill, PayMethod } from '@/lib/types';

const METHODS: PayMethod[] = ['cash', 'upi', 'card'];

/** Open bills per table, with Print and Mark paid, and the bills paid in the last day and a half. */
export function Bills({ cur = '₹' }: { cur?: string }) {
  const [open, setOpen] = useState<OpenBill[] | null>(null);
  const [closed, setClosed] = useState<Bill[]>([]);
  const [serviceRate, setServiceRate] = useState(0);
  const [paying, setPaying] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slip, setSlip] = useState<BillSlip | null>(null);

  useEffect(() => {
    const load = () =>
      api<{ open: OpenBill[]; closed: Bill[]; serviceRate: number }>('/api/staff/bills', { auth: true })
        .then((d) => {
          setOpen(d.open);
          setClosed(d.closed);
          setServiceRate(d.serviceRate);
        })
        .catch((e) => setError(e.message));
    const socket = connect({ asStaff: true });
    socket.on('connect', load);
    socket.on('bills:changed', load);
    return () => {
      socket.disconnect();
    };
  }, []);

  // Render the slip into the page, then open the print dialog; it leaves once printing is done.
  useEffect(() => {
    if (!slip) return;
    const done = () => setSlip(null);
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [slip]);

  async function print(path: string) {
    setError('');
    try {
      setSlip(await api<BillSlip>(path, { auth: true }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function close(bill: OpenBill, method: PayMethod) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/staff/tables/${bill.tableId}/close`, { method: 'POST', body: { method }, auth: true });
      setPaying(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function service(bill: OpenBill, on: boolean) {
    setError('');
    try {
      await api(`/api/staff/tables/${bill.tableId}/service`, { method: 'POST', body: { on }, auth: true });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="bills">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {open === null ? (
        <p className="muted">Loading bills…</p>
      ) : open.length === 0 ? (
        <p className="bills-empty">No table has an open bill.</p>
      ) : (
        <ul className="bills-open">
          {open.map((b) => (
            <li key={b.billId} className="bill-card">
              <div className="bill-head">
                <strong>{b.tableName}</strong>
                <span className="bill-total">{money(b.total, cur)}</span>
              </div>
              <p className="bill-meta">
                {b.orders === 1 ? '1 order' : `${b.orders} orders`} since {clockTime(b.openedAt)}
                {b.totals.gst > 0 && ` · GST ${money(b.totals.gst, cur)}${b.totals.gstInclusive ? ' included' : ''}`}
                {b.cooking > 0 && <span className="bill-cooking"> · {b.cooking} still cooking</span>}
              </p>
              {serviceRate > 0 && (
                <label className="bill-service">
                  <input type="checkbox" checked={b.service} onChange={(e) => service(b, e.target.checked)} />
                  {b.service ? `Service charge ${serviceRate}%: ${money(b.totals.service, cur)}` : `Add ${serviceRate}% service charge (only if the guest asks)`}
                </label>
              )}
              {paying === b.billId ? (
                <div className="bill-pay" role="group" aria-label={`How ${b.tableName} paid`}>
                  <span className="bill-pay-q">Paid by</span>
                  {METHODS.map((m) => (
                    <button key={m} className="btn-primary sm" disabled={busy} onClick={() => close(b, m)}>
                      {METHOD_LABEL[m]}
                    </button>
                  ))}
                  <button className="btn-ghost sm" disabled={busy} onClick={() => setPaying(null)}>
                    Back
                  </button>
                </div>
              ) : (
                <div className="bill-actions">
                  <button className="btn-ghost sm" onClick={() => print(`/api/staff/tables/${b.tableId}/slip`)}>
                    Print bill
                  </button>
                  <button className="btn-ghost sm" onClick={() => setPaying(b.billId)}>
                    Mark paid and close table
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="bills-note">Check the money has arrived before you close a table. Closing starts a fresh bill for the next guests.</p>

      {closed.length > 0 && (
        <>
          <h3 className="bills-sub">Paid recently</h3>
          <ul className="bills-closed">
            {closed.map((b) => (
              <li key={b.id}>
                <span>
                  {b.number > 0 && <span className="bill-no">No. {b.number}</span>}
                  {b.tableName}
                </span>
                <span>
                  {METHOD_LABEL[b.method]} · {clockTime(b.closedAt)}
                </span>
                <b>{money(b.total, cur)}</b>
                <button className="bill-reprint" onClick={() => print(`/api/staff/bills/${b.id}/slip`)} aria-label={`Print the bill for ${b.tableName} again`}>
                  Print
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {slip && createPortal(<BillSlipView slip={slip} />, document.body)}
    </div>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** The guest's bill on an 80mm roll. Hidden on screen; the only thing on the page when printing. */
function BillSlipView({ slip }: { slip: BillSlip }) {
  const { restaurant: r, totals: t } = slip;
  const cur = r.currency;
  const amount = (n: number) => money(n, cur);
  const half = Math.round((t.gst / 2) * 100) / 100;
  const halves = [
    ['CGST', half],
    ['SGST', Math.round((t.gst - half) * 100) / 100],
  ] as const;
  return (
    <section className="c-slip" aria-hidden>
      <p className="c-slip-name">{r.name}</p>
      {r.address && <p className="c-slip-small">{r.address}</p>}
      {r.gstin && <p className="c-slip-small">GSTIN {r.gstin}</p>}
      <p className="c-slip-kind">{r.gstin && t.gst > 0 ? 'Tax invoice' : 'Bill'}</p>
      <p className="c-slip-meta">
        <span>Bill no. {slip.number || '—'}</span>
        <span>{slip.tableName}</span>
      </p>
      <p className="c-slip-meta">
        <span>{when(slip.closedAt ?? new Date().toISOString())}</span>
      </p>
      <table className="c-slip-lines">
        <thead>
          <tr>
            <th>Item</th>
            <th className="n">Qty</th>
            <th className="n">Amount</th>
          </tr>
        </thead>
        <tbody>
          {slip.lines.map((l) => (
            <tr key={`${l.name}|${l.price}`}>
              <td>
                {l.name}
                {l.qty > 1 && <span className="c-slip-each"> @ {amount(l.price)}</span>}
              </td>
              <td className="n">{l.qty}</td>
              <td className="n">{amount(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="c-slip-sums">
        <tbody>
          <tr>
            <td>Subtotal</td>
            <td className="n">{amount(t.subtotal)}</td>
          </tr>
          {t.service > 0 && (
            <tr>
              <td>Service charge {t.serviceRate}%</td>
              <td className="n">{amount(t.service)}</td>
            </tr>
          )}
          {t.gst > 0 &&
            !t.gstInclusive &&
            halves.map(([name, n]) => (
              <tr key={name}>
                <td>
                  {name} {t.gstRate / 2}%
                </td>
                <td className="n">{amount(n)}</td>
              </tr>
            ))}
          {t.roundOff !== 0 && (
            <tr>
              <td>Round off</td>
              <td className="n">
                {t.roundOff > 0 ? '+' : '−'}
                {amount(Math.abs(t.roundOff))}
              </td>
            </tr>
          )}
          <tr className="c-slip-total">
            <td>Total</td>
            <td className="n">{amount(t.total)}</td>
          </tr>
        </tbody>
      </table>
      {t.gst > 0 && t.gstInclusive && (
        <p className="c-slip-small">
          Prices include GST {t.gstRate}%: {halves.map(([name, n]) => `${name} ${amount(n)}`).join(', ')}
        </p>
      )}
      {slip.method && <p className="c-slip-paid">Paid by {METHOD_LABEL[slip.method]}</p>}
      <p className="c-slip-foot">Thank you for dining with us</p>
    </section>
  );
}
