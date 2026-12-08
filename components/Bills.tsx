'use client';

import { useEffect, useState } from 'react';
import { METHOD_LABEL, api, clockTime, connect, money } from '@/lib/client';
import type { Bill, OpenBill, PayMethod } from '@/lib/types';

const METHODS: PayMethod[] = ['cash', 'upi', 'card'];

/** Open bills per table, with Mark paid, and the bills paid in the last day and a half. */
export function Bills({ cur = '₹' }: { cur?: string }) {
  const [open, setOpen] = useState<OpenBill[] | null>(null);
  const [closed, setClosed] = useState<Bill[]>([]);
  const [paying, setPaying] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () =>
      api<{ open: OpenBill[]; closed: Bill[] }>('/api/staff/bills', { auth: true })
        .then((d) => {
          setOpen(d.open);
          setClosed(d.closed);
        })
        .catch((e) => setError(e.message));
    const socket = connect({ asStaff: true });
    socket.on('connect', load);
    socket.on('bills:changed', load);
    return () => {
      socket.disconnect();
    };
  }, []);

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
                {b.cooking > 0 && <span className="bill-cooking"> · {b.cooking} still cooking</span>}
              </p>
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
                <button className="btn-ghost sm bill-mark" onClick={() => setPaying(b.billId)}>
                  Mark paid and close table
                </button>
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
                <span>{b.tableName}</span>
                <span>
                  {METHOD_LABEL[b.method]} · {clockTime(b.closedAt)}
                </span>
                <b>{money(b.total, cur)}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
