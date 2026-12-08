'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, clockTime, connect, lineName, METHOD_LABEL, money, pad, staff, STATUS_LABEL } from '@/lib/client';
import type { Item, MenuPayload, Order, OrderStatus, Restaurant, SalesReport, Table } from '@/lib/types';
import { DietMark, DishPhoto, Icon, Sheet, SheetHead, StaffGate, logout } from '@/components/ui';
import { Bills } from '@/components/Bills';

type Boot = MenuPayload & { tables: Table[]; orders: Order[]; publicBase: string; today: string };
type Run = (fn: () => Promise<unknown>) => Promise<boolean>;

const TABS = ['Orders', 'Bills', 'Sales', 'Menu', 'Tables & QR', 'Settings'] as const;

/** Fetch a staff-only file (the link needs the login header, so a plain <a href> won't do) and save it. */
async function downloadFile(path: string, fallbackName: string) {
  const res = await fetch(path, { headers: { authorization: `Bearer ${staff.get() ?? ''}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Couldn’t make the file.');
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type Tab = (typeof TABS)[number];

export default function AdminPage() {
  return (
    <StaffGate title="Vinanti admin" owner>
      <Dashboard />
    </StaffGate>
  );
}

function Dashboard() {
  const [tab, setTab] = useState<Tab>('Orders');
  const [data, setData] = useState<Boot | null>(null);
  const [error, setError] = useState('');

  const load = () =>
    api<Boot>('/api/staff/bootstrap', { auth: true })
      .then(setData)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    const socket = connect({ asStaff: true });
    const upsert = (o: Order) => setData((d) => d && { ...d, orders: [...d.orders.filter((x) => x.id !== o.id), o] });
    socket.on('order:new', upsert);
    socket.on('order:update', upsert);
    return () => {
      socket.disconnect();
    };
  }, []);

  if (!data) {
    return <main className="admin a-shell">{error ? <p className="error">{error}</p> : <div className="loader" role="status" aria-label="Loading" />}</main>;
  }

  const cur = data.restaurant.currency;
  const run: Run = async (fn) => {
    setError('');
    try {
      await fn();
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  return (
    <div className="admin a-shell">
      <header className="a-head">
        <h1>{data.restaurant.name}</h1>
        <nav className="a-tabs" role="tablist" aria-label="Admin sections">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </nav>
        <div className="a-head-actions">
          <Link className="btn-ghost sm" href="/kitchen">
            Kitchen board
          </Link>
          <button className="btn-ghost sm" onClick={logout}>
            <Icon name="lock" size={17} /> Lock
          </button>
        </div>
      </header>

      {error && (
        <p className="error banner" role="alert">
          {error}
        </p>
      )}

      {tab === 'Orders' && <Orders orders={data.orders} cur={cur} run={run} />}
      {tab === 'Bills' && (
        <section className="a-section">
          <Bills cur={cur} />
        </section>
      )}
      {tab === 'Sales' && <Sales today={data.today} cur={cur} />}
      {tab === 'Menu' && <MenuEditor data={data} cur={cur} run={run} />}
      {tab === 'Tables & QR' && <Tables data={data} run={run} />}
      {tab === 'Settings' && <Settings restaurant={data.restaurant} run={run} />}
    </div>
  );
}

// ---------------- Orders ----------------

const OPEN: OrderStatus[] = ['new', 'preparing', 'ready'];

function Orders({ orders, cur, run }: { orders: Order[]; cur: string; run: Run }) {
  const [filter, setFilter] = useState<'open' | 'done' | 'all'>('open');
  const sorted = [...orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const today = new Date().toDateString();
  // Orders waiting for a table check aren't sales yet.
  const todays = orders.filter((o) => new Date(o.createdAt).toDateString() === today && o.status !== 'cancelled' && !o.held);
  const revenue = todays.reduce((s, o) => s + o.total, 0);
  const shown = sorted.filter((o) => (filter === 'open' ? OPEN.includes(o.status) : filter === 'done' ? !OPEN.includes(o.status) : true));

  const setStatus = (o: Order, status: string) =>
    run(() => api(`/api/staff/orders/${o.id}`, { method: 'PATCH', body: { status }, auth: true }));

  return (
    <section className="a-section">
      <div className="a-stats">
        <Stat label="Orders today" value={todays.length} />
        <Stat label="Revenue today" value={money(revenue, cur)} />
        <Stat label="Open now" value={orders.filter((o) => OPEN.includes(o.status)).length} />
        <Stat label="Average order" value={todays.length ? money(Math.round(revenue / todays.length), cur) : '—'} />
      </div>

      <div className="seg" role="radiogroup" aria-label="Filter orders">
        {(
          [
            ['open', 'Open'],
            ['done', 'Closed'],
            ['all', 'All'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role="radio" aria-checked={filter === k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="a-empty">No {filter === 'open' ? 'open ' : ''}orders yet. Open a table from “Tables & QR” to place a test order.</p>
      ) : (
        <div className="a-table-wrap">
          <table className="a-table">
            <thead>
              <tr>
                <th>No.</th>
                <th>Table</th>
                <th>Items</th>
                <th>Placed</th>
                <th className="num">Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.id}>
                  <td>#{pad(o.number)}</td>
                  <td>{o.tableName}</td>
                  <td className="a-items">
                    {o.lines.map((l) => `${l.qty}× ${lineName(l)}`).join(', ')}
                    {o.note && <span className="a-note">“{o.note}”</span>}
                  </td>
                  <td className="muted">{clockTime(o.createdAt)}</td>
                  <td className="num">{money(o.total, cur)}</td>
                  <td>
                    {o.held ? (
                      <div className="a-held">
                        <span>Waiting for staff</span>
                        <button className="btn-primary sm" onClick={() => run(() => api(`/api/staff/orders/${o.id}/confirm`, { method: 'POST', auth: true }))}>
                          Confirm table
                        </button>
                        <button
                          className="btn-ghost sm"
                          onClick={() => window.confirm(`Reject order #${pad(o.number)} from ${o.tableName}?`) && setStatus(o, 'cancelled')}
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                    <select
                      className={`status-select s-${o.status}`}
                      value={o.status}
                      onChange={(e) => setStatus(o, e.target.value)}
                      aria-label={`Status of order ${o.number}`}
                    >
                      {Object.entries(STATUS_LABEL).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

// ---------------- Menu ----------------

type Draft = Omit<Item, 'id' | 'price' | 'halfPrice' | 'photo' | 'stockPhoto'> & { id?: string; price: string | number; halfPrice: string | number | null };
const EMPTY: Draft = { name: '', category: '', price: '', halfPrice: '', description: '', veg: true, spicy: false, popular: false, available: true, drink: false };

function MenuEditor({ data, cur, run }: { data: Boot; cur: string; run: Run }) {
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [query, setQuery] = useState('');
  const editing = editingId === 'new' ? null : data.items.find((i) => i.id === editingId) ?? null;

  const save = (draft: Draft) =>
    run(async () => {
      const half = draft.halfPrice === null || draft.halfPrice === '' ? null : Number(draft.halfPrice);
      const body = { ...draft, price: Number(draft.price), halfPrice: half };
      if (draft.id) await api(`/api/staff/items/${draft.id}`, { method: 'PUT', body, auth: true });
      else {
        const created = await api<Item>('/api/staff/items', { method: 'POST', body, auth: true });
        setEditingId(created.id); // stay open so a photo can be added straight away
        return;
      }
      setEditingId(null);
    });

  const toggle = (item: Item) => run(() => api(`/api/staff/items/${item.id}`, { method: 'PUT', body: { available: !item.available }, auth: true }));

  const remove = (item: Item) =>
    window.confirm(`Delete “${item.name}” from the menu?`) &&
    run(async () => {
      await api(`/api/staff/items/${item.id}`, { method: 'DELETE', auth: true });
      setEditingId(null);
    });

  const q = query.trim().toLowerCase();
  const stockPhotos = data.items.filter((i) => i.photo?.credit).length;
  const noPhoto = data.items.filter((i) => !i.photo).length;
  const photoNote = [
    stockPhotos ? `${stockPhotos} use a representative photo` : '',
    noPhoto ? `${noPhoto} ${noPhoto === 1 ? 'has' : 'have'} no photo yet` : '',
  ]
    .filter(Boolean)
    .join(' and ');

  return (
    <section className="a-section">
      <div className="a-bar">
        <div>
          <p>
            {data.items.length} dishes in {data.categories.length} sections.
          </p>
          {photoNote && (
            <p className="muted small">
              {photoNote[0].toUpperCase() + photoNote.slice(1)}. Open a dish to upload your own.
            </p>
          )}
        </div>
        <div className="a-bar-actions">
          <label className="search compact">
            <span className="sr-only">Find a dish</span>
            <Icon name="search" size={17} />
            <input type="search" placeholder="Find a dish" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <button className="btn-primary" onClick={() => setEditingId('new')}>
            <Icon name="plus" size={18} /> Add dish
          </button>
        </div>
      </div>

      {data.categories.map((cat) => {
        const list = data.items.filter((i) => i.category === cat && (!q || i.name.toLowerCase().includes(q)));
        if (!list.length) return null;
        return (
          <div key={cat} className="a-cat">
            <h2>
              {cat} <span className="count">{list.length}</span>
            </h2>
            <ul className="a-dishes">
              {list.map((item) => (
                <li key={item.id} className={item.available ? '' : 'off'}>
                  <button className="a-dish-main" onClick={() => setEditingId(item.id)}>
                    <DishPhoto photo={item.photo} name={item.name} className="thumb" />
                    <span className="a-dish-name">
                      {!item.drink && <DietMark veg={item.veg} />}
                      {item.name}
                      {item.drink && <span className="a-tag">Bar</span>}
                    </span>
                    <span className="muted">
                      {item.halfPrice !== null ? `${money(item.halfPrice, cur)} / ${money(item.price, cur)}` : money(item.price, cur)}
                    </span>
                  </button>
                  <label className="switch">
                    <input type="checkbox" checked={item.available} onChange={() => toggle(item)} />
                    <span>{item.available ? 'On menu' : 'Sold out'}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <Sheet open={editingId !== null} onClose={() => setEditingId(null)} title={editing ? 'Edit dish' : 'New dish'} className="wide">
        <div className="sheet-body">
          <SheetHead title={editing ? 'Edit dish' : 'New dish'} onClose={() => setEditingId(null)} />
          {editing && <PhotoField item={editing} run={run} />}
          <ItemForm
            key={editing?.id ?? 'new'}
            item={editing ? { ...editing } : { ...EMPTY, category: data.categories[0] ?? '' }}
            categories={data.categories}
            cur={cur}
            onSave={save}
            onDelete={editing ? () => remove(editing) : null}
          />
          {!editing && <p className="muted small">Save the dish first, then add its photo.</p>}
        </div>
      </Sheet>
    </section>
  );
}

function PhotoField({ item, run }: { item: Item; run: Run }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const own = Boolean(item.photo && !item.photo.credit);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    await run(() => api(`/api/staff/items/${item.id}/photo`, { method: 'PUT', raw: file, auth: true }));
    setBusy(false);
    if (input.current) input.current.value = '';
  }

  return (
    <div className="photo-field">
      <DishPhoto photo={item.photo} name={item.name} className="preview" large />
      <div className="photo-field-text">
        <strong>{own ? 'Your photo' : item.photo ? 'Representative photo' : 'No photo yet'}</strong>
        <p className="muted small">
          {own
            ? 'Guests see this photo on the menu.'
            : item.photo?.credit
              ? `Stock photo by ${item.photo.credit.creator || 'unknown'} (${item.photo.credit.license}). Replace it with a photo of your own dish.`
              : 'A square, well-lit photo works best. It’s cropped to fit automatically.'}
        </p>
        <div className="photo-actions">
          <input ref={input} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <button type="button" className="btn-ghost sm" disabled={busy} onClick={() => input.current?.click()}>
            <Icon name="camera" size={17} /> {busy ? 'Uploading…' : own ? 'Replace photo' : 'Upload photo'}
          </button>
          {own && (
            <button
              type="button"
              className="btn-ghost sm"
              disabled={busy}
              onClick={() => run(() => api(`/api/staff/items/${item.id}/photo`, { method: 'DELETE', auth: true }))}
            >
              <Icon name="undo" size={17} /> {item.stockPhoto ? 'Use stock photo' : 'Remove photo'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ItemForm({
  item,
  categories,
  cur,
  onSave,
  onDelete,
}: {
  item: Draft;
  categories: string[];
  cur: string;
  onSave: (d: Draft) => void;
  onDelete: (() => void) | null;
}) {
  const [form, setForm] = useState<Draft>(item);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(form);
      }}
    >
      <label className="field">
        <span>Name</span>
        <input required maxLength={80} value={form.name} onChange={set('name')} />
      </label>
      <div className="row">
        <label className="field">
          <span>Section</span>
          <input required list="cats" maxLength={40} value={form.category} onChange={set('category')} />
          <datalist id="cats">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>{form.halfPrice ? 'Full price' : 'Price'} ({cur})</span>
          <input required type="number" min="0" step="any" inputMode="decimal" value={form.price} onChange={set('price')} />
        </label>
        <label className="field">
          <span>Half portion price ({cur})</span>
          <input type="number" min="0" step="any" inputMode="decimal" value={form.halfPrice ?? ''} onChange={set('halfPrice')} placeholder="Leave empty if there’s no half" />
        </label>
      </div>
      <label className="field">
        <span>Description</span>
        <textarea rows={2} maxLength={240} value={form.description} onChange={set('description')} placeholder="What’s in it, how it’s cooked" />
      </label>
      <div className="checks">
        <label>
          <input type="checkbox" checked={form.drink} onChange={set('drink')} /> Drink (bar menu)
        </label>
        {!form.drink && (
          <label>
            <input type="checkbox" checked={form.veg} onChange={set('veg')} /> Vegetarian
          </label>
        )}
        <label>
          <input type="checkbox" checked={form.spicy} onChange={set('spicy')} /> Hot
        </label>
        <label>
          <input type="checkbox" checked={form.popular} onChange={set('popular')} /> House favourite
        </label>
        <label>
          <input type="checkbox" checked={form.available} onChange={set('available')} /> On menu
        </label>
      </div>
      <div className="form-actions">
        {onDelete && (
          <button type="button" className="btn-danger" onClick={onDelete}>
            Delete dish
          </button>
        )}
        <button className="btn-primary">Save dish</button>
      </div>
    </form>
  );
}

// ---------------- Tables & QR ----------------

function Tables({ data, run }: { data: Boot; run: Run }) {
  const [name, setName] = useState('');
  const [bust, setBust] = useState(0);
  const base = data.publicBase;
  const localOnly = /localhost|127\.0\.0\.1/.test(base);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api('/api/staff/tables', { method: 'POST', body: { name }, auth: true });
      setName('');
    });
  };

  const rotate = (t: Table) =>
    window.confirm(`Make a new QR for ${t.name}? Printed copies of the old one will stop working.`) &&
    run(async () => {
      await api(`/api/staff/tables/${t.id}`, { method: 'PUT', body: { rotate: true }, auth: true });
      setBust((b) => b + 1);
    });

  const remove = (t: Table) =>
    window.confirm(`Remove ${t.name}? Its QR code will stop working.`) &&
    run(() => api(`/api/staff/tables/${t.id}`, { method: 'DELETE', auth: true }));

  const rename = (t: Table) => {
    const next = window.prompt('Table name', t.name);
    if (next && next.trim() && next !== t.name) run(() => api(`/api/staff/tables/${t.id}`, { method: 'PUT', body: { name: next }, auth: true }));
  };

  return (
    <section className="a-section">
      <div className="a-bar no-print">
        <div>
          <p className="muted">
            Each table has its own QR. Codes link to <code>{base}/t/…</code>
          </p>
          {localOnly && (
            <p className="error small">
              This address only works on this computer. Set <code>PUBLIC_URL</code> so phones can reach it.
            </p>
          )}
        </div>
        <div className="a-bar-actions">
          <form onSubmit={add} className="inline-form">
            <input placeholder="e.g. Balcony 2" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="New table name" />
            <button className="btn-ghost sm">Add table</button>
          </form>
          <button className="btn-primary" onClick={() => window.print()}>
            <Icon name="print" size={18} /> Print all QR cards
          </button>
        </div>
      </div>

      <div className="qr-grid">
        {data.tables.map((t) => (
          <figure key={t.id} className="qr-card">
            <p className="qr-brand">{data.restaurant.name}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG generated per table by the API */}
            <img src={`/api/qr/${t.token}.svg?v=${bust}`} alt={`QR code for ${t.name}`} width={180} height={180} />
            <figcaption>
              <strong>{t.name}</strong>
              <span>Scan to see the menu and order</span>
            </figcaption>
            <div className="qr-actions no-print">
              <a href={`/t/${t.token}`} target="_blank" rel="noreferrer">
                Open
              </a>
              <button onClick={() => rename(t)}>Rename</button>
              <button onClick={() => rotate(t)}>New code</button>
              <button onClick={() => remove(t)} className="danger">
                Remove
              </button>
            </div>
          </figure>
        ))}
      </div>
    </section>
  );
}

// ---------------- Settings ----------------

type SettingsForm = Omit<Restaurant, 'gstRate' | 'serviceRate'> & { gstRate: number | string; serviceRate: number | string };

function Settings({ restaurant, run }: { restaurant: Restaurant; run: Run }) {
  const [form, setForm] = useState<SettingsForm>(restaurant);
  const [saved, setSaved] = useState(false);
  const set = (k: keyof SettingsForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <section className="a-section narrow">
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api('/api/staff/restaurant', { method: 'PUT', body: form, auth: true }))) {
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
          }
        }}
      >
        <label className="field">
          <span>Restaurant name</span>
          <input required maxLength={80} value={form.name} onChange={set('name')} />
        </label>
        <label className="field">
          <span>Line under the name</span>
          <input maxLength={240} value={form.tagline} onChange={set('tagline')} />
        </label>
        <label className="field">
          <span>Address</span>
          <input maxLength={240} value={form.address} onChange={set('address')} />
        </label>
        <label className="field short">
          <span>Currency symbol</span>
          <input maxLength={4} value={form.currency} onChange={set('currency')} />
        </label>
        <label className="field">
          <span>UPI ID for table bills</span>
          <input maxLength={80} value={form.upiId} onChange={set('upiId')} placeholder="e.g. vinanti@okicici" autoCapitalize="off" spellCheck={false} />
          <small className="muted">
            Guests see a Pay button and a QR for their exact bill. Leave empty to hide it. Always check the money has arrived before closing a table.
          </small>
        </label>

        <h2 className="a-form-head">Tax and service charge</h2>
        <div className="row">
          <label className="field">
            <span>GST %</span>
            <input type="number" min="0" max="28" step="any" inputMode="decimal" value={form.gstRate} onChange={set('gstRate')} />
            <small className="muted">5 for most restaurants. 0 if you’re on the composition scheme or not registered: then no GST appears on bills.</small>
          </label>
          <label className="field">
            <span>GSTIN</span>
            <input maxLength={20} value={form.gstin} onChange={set('gstin')} placeholder="15 characters" autoCapitalize="characters" spellCheck={false} />
            <small className="muted">Printed on bills. Leave empty if you don’t have one.</small>
          </label>
        </div>
        <div className="checks">
          <label>
            <input type="checkbox" checked={form.gstInclusive} onChange={set('gstInclusive')} /> Menu prices already include GST
          </label>
        </div>
        <label className="field short">
          <span>Service charge %</span>
          <input type="number" min="0" max="20" step="any" inputMode="decimal" value={form.serviceRate} onChange={set('serviceRate')} />
        </label>
        <small className="muted a-hint">
          Never added by default: Indian consumer rules say service charge must be the guest’s choice. Guests can tick it on their bill, and staff can
          add it in Bills when a guest asks. 0 hides it.
        </small>

        <h2 className="a-form-head">Orders</h2>
        <div className="checks">
          <label>
            <input type="checkbox" checked={form.confirmFirstOrder} onChange={set('confirmFirstOrder')} /> Check the first order from each table
          </label>
        </div>
        <small className="muted a-hint">
          A table’s first order waits on the kitchen board until staff tap Confirm table, so nobody can order from a photo of the QR code. The table
          stays confirmed until its bill is paid.
        </small>

        <div className="form-actions">
          <button className="btn-primary">{saved ? 'Saved' : 'Save'}</button>
        </div>
        <p className="muted small">
          PINs are set on the server: <code>STAFF_PIN</code> opens everything, and <code>KITCHEN_PIN</code>, if set, opens only the kitchen board and
          bills.
        </p>
      </form>
      <Backup />
    </section>
  );
}

const BACKUP_KEY = 'vinanti.backupAt';

function Backup() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => setLast(localStorage.getItem(BACKUP_KEY)), []);

  async function download() {
    setBusy(true);
    setError('');
    try {
      await downloadFile('/api/staff/backup', 'vinanti-backup.json');
      const now = new Date().toISOString();
      localStorage.setItem(BACKUP_KEY, now);
      setLast(now);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const days = last ? Math.floor((Date.now() - Date.parse(last)) / 86_400_000) : null;
  return (
    <div className="a-backup">
      <h2 className="a-form-head">Backup</h2>
      <p className="muted">
        One file with everything: settings, the menu and its photos, tables and their QR codes, every order and every paid bill. Download it at the
        end of each day and keep it somewhere safe, like Google Drive.
      </p>
      <div className="form-actions">
        <button className="btn-primary" onClick={download} disabled={busy}>
          {busy ? 'Preparing…' : 'Download everything'}
        </button>
      </div>
      <p className={`small ${days !== null && days >= 2 ? 'a-stale' : 'muted'}`}>
        {last === null
          ? 'Not downloaded on this device yet.'
          : days === 0
            ? `Last downloaded on this device today at ${clockTime(last)}.`
            : `Last downloaded on this device ${days === 1 ? 'yesterday' : `${days} days ago`}.`}
      </p>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

// ---------------- Sales ----------------

/** Calendar maths on YYYY-MM-DD strings, done in UTC so no timezone can shift the day. */
const shiftDay = (day: string, by: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
};
const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

function Sales({ today, cur }: { today: string; cur: string }) {
  const presets = [
    ['Today', today, today],
    ['Yesterday', shiftDay(today, -1), shiftDay(today, -1)],
    ['Last 7 days', shiftDay(today, -6), today],
    ['This month', `${today.slice(0, 8)}01`, today],
    ['Last 30 days', shiftDay(today, -29), today],
  ] as const;
  const [range, setRange] = useState({ from: shiftDay(today, -6), to: today });
  const [report, setReport] = useState<SalesReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const query = `from=${range.from}&to=${range.to}`;

  useEffect(() => {
    let stale = false;
    setError('');
    api<SalesReport>(`/api/staff/report?${query}`, { auth: true })
      .then((r) => !stale && setReport(r))
      .catch((e) => !stale && setError(e.message));
    return () => {
      stale = true;
    };
  }, [query]);

  async function download(kind: 'report' | 'bills') {
    setBusy(true);
    try {
      await downloadFile(`/api/staff/${kind}.csv?${query}`, `vinanti-${kind === 'report' ? 'sales' : 'bills'}-${range.from}-to-${range.to}.csv`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const peak = Math.max(1, ...(report?.days.map((d) => d.revenue) ?? [1]));

  return (
    <section className="a-section">
      <div className="a-bar">
        <div className="seg r-seg" role="radiogroup" aria-label="Period">
          {presets.map(([label, from, to]) => {
            const on = range.from === from && range.to === to;
            return (
              <button key={label} role="radio" aria-checked={on} className={on ? 'active' : ''} onClick={() => setRange({ from, to })}>
                {label}
              </button>
            );
          })}
        </div>
        <div className="a-bar-actions r-dates">
          <label>
            <span className="sr-only">From</span>
            <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
          </label>
          <span aria-hidden>to</span>
          <label>
            <span className="sr-only">To</span>
            <input type="date" value={range.to} min={range.from} max={today} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
          </label>
          <button className="btn-ghost sm" onClick={() => download('report')} disabled={busy} title="Every dish sold, one row each">
            Dishes CSV
          </button>
          <button className="btn-ghost sm" onClick={() => download('bills')} disabled={busy} title="Every paid bill with its GST split, for your accountant">
            Bills CSV
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      {report && (
        <>
          <div className="a-stats">
            <Stat label="Sales" value={money(report.revenue, cur)} />
            <Stat label="Orders" value={report.orders} />
            <Stat label="Average order" value={report.orders ? money(Math.round(report.average), cur) : '—'} />
            <Stat label="Items sold" value={report.items} />
          </div>
          {report.paid.bills > 0 && (
            <div className="a-stats">
              <Stat label={report.paid.bills === 1 ? 'Collected, 1 bill' : `Collected, ${report.paid.bills} bills`} value={money(report.paid.total, cur)} />
              <Stat label="GST collected" value={money(report.paid.gst, cur)} />
              {report.paid.service > 0 && <Stat label="Service charge" value={money(report.paid.service, cur)} />}
            </div>
          )}

          {report.orders === 0 ? (
            <p className="a-empty">No orders in this period.</p>
          ) : (
            <div className="r-grid">
              <div className="r-block">
                <h2>Best sellers</h2>
                <table className="a-table r-table">
                  <thead>
                    <tr>
                      <th>Dish</th>
                      <th className="num">Sold</th>
                      <th className="num">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.best.slice(0, 15).map((b) => (
                      <tr key={b.name}>
                        <td>{b.name}</td>
                        <td className="num">{b.qty}</td>
                        <td className="num">{money(b.revenue, cur)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="r-block">
                <h2>By day</h2>
                <table className="a-table r-table">
                  <thead>
                    <tr>
                      <th>Day</th>
                      <th className="num">Orders</th>
                      <th className="num">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...report.days].reverse().map((d) => (
                      <tr key={d.date}>
                        <td>{dayLabel(d.date)}</td>
                        <td className="num">{d.orders}</td>
                        <td className="num r-bar-cell">
                          <span className="r-bar" style={{ width: `${(d.revenue / peak) * 100}%` }} aria-hidden />
                          <span>{money(d.revenue, cur)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {report.methods.some((m) => m.bills > 0) && (
                  <>
                    <h2>Paid by</h2>
                    <table className="a-table r-table">
                      <tbody>
                        {report.methods.filter((m) => m.bills > 0).map((m) => (
                          <tr key={m.method}>
                            <td>{METHOD_LABEL[m.method]}</td>
                            <td className="num">{m.bills === 1 ? '1 bill' : `${m.bills} bills`}</td>
                            <td className="num">{money(m.total, cur)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </div>
            </div>
          )}
          <p className="muted small">
            Sales are menu prices, before GST and service charge. Collected is what paid bills came to, tax included. Cancelled orders are left out.
            Days follow the restaurant’s clock.
          </p>
        </>
      )}
    </section>
  );
}
