import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, connect, money, pad, clockTime, STATUS_LABEL } from '../lib.js';
import { StaffGate, DietMark, Sheet, logout } from '../ui.jsx';

const TABS = ['Orders', 'Menu', 'Tables & QR', 'Settings'];

export default function Admin() {
  return (
    <StaffGate title="Restaurant admin">
      <Dashboard />
    </StaffGate>
  );
}

function Dashboard() {
  const [tab, setTab] = useState('Orders');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = () =>
    api('/api/staff/bootstrap', { auth: true })
      .then(setData)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    const socket = connect({ asStaff: true });
    const upsert = (o) =>
      setData((d) => d && { ...d, orders: [...d.orders.filter((x) => x.id !== o.id), o] });
    socket.on('order:new', upsert);
    socket.on('order:update', upsert);
    return () => socket.disconnect();
  }, []);

  if (!data) {
    return <main className="a-shell">{error ? <p className="error">{error}</p> : <div className="loader" />}</main>;
  }

  const cur = data.restaurant.currency;
  const run = async (fn) => {
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="a-shell">
      <header className="a-head">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>{data.restaurant.name}</h1>
        </div>
        <nav className="a-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </nav>
        <div className="a-head-actions">
          <Link className="btn-ghost" to="/kitchen">Kitchen board</Link>
          <button className="btn-ghost" onClick={logout}>Lock</button>
        </div>
      </header>

      {error && <p className="error banner" role="alert">{error}</p>}

      {tab === 'Orders' && <Orders orders={data.orders} cur={cur} run={run} />}
      {tab === 'Menu' && <MenuEditor data={data} cur={cur} run={run} />}
      {tab === 'Tables & QR' && <Tables data={data} run={run} />}
      {tab === 'Settings' && <Settings restaurant={data.restaurant} run={run} />}
    </div>
  );
}

// ---------------- Orders ----------------

function Orders({ orders, cur, run }) {
  const [filter, setFilter] = useState('open');
  const sorted = [...orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const today = new Date().toDateString();
  const todays = orders.filter((o) => new Date(o.createdAt).toDateString() === today && o.status !== 'cancelled');
  const shown = sorted.filter((o) =>
    filter === 'open' ? ['new', 'preparing', 'ready'].includes(o.status) : filter === 'done' ? ['served', 'cancelled'].includes(o.status) : true,
  );

  const setStatus = (o, status) => run(() => api(`/api/staff/orders/${o.id}`, { method: 'PATCH', body: { status }, auth: true }));

  return (
    <section className="a-section">
      <div className="a-stats">
        <Stat label="Orders today" value={todays.length} />
        <Stat label="Revenue today" value={money(todays.reduce((s, o) => s + o.total, 0), cur)} />
        <Stat label="Open now" value={orders.filter((o) => ['new', 'preparing', 'ready'].includes(o.status)).length} />
        <Stat
          label="Average ticket"
          value={todays.length ? money(Math.round(todays.reduce((s, o) => s + o.total, 0) / todays.length), cur) : '—'}
        />
      </div>

      <div className="seg" role="radiogroup" aria-label="Filter orders">
        {[['open', 'Open'], ['done', 'Closed'], ['all', 'All']].map(([k, label]) => (
          <button key={k} role="radio" aria-checked={filter === k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="a-empty">No orders here yet. Scan a table QR from the “Tables & QR” tab to place a test order.</p>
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
                  <td className="mono">#{pad(o.number)}</td>
                  <td>{o.tableName}</td>
                  <td className="a-items">
                    {o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}
                    {o.note && <span className="a-note">“{o.note}”</span>}
                  </td>
                  <td className="mono muted">{clockTime(o.createdAt)}</td>
                  <td className="num mono">{money(o.total, cur)}</td>
                  <td>
                    <select
                      className={`status-select s-${o.status}`}
                      value={o.status}
                      onChange={(e) => setStatus(o, e.target.value)}
                      aria-label={`Status of order ${o.number}`}
                    >
                      {Object.entries(STATUS_LABEL).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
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

function Stat({ label, value }) {
  return (
    <div className="stat">
      <span className="muted">{label}</span>
      <strong className="mono">{value}</strong>
    </div>
  );
}

// ---------------- Menu ----------------

const EMPTY_ITEM = { name: '', category: '', price: '', description: '', veg: true, spicy: false, popular: false, available: true };

function MenuEditor({ data, cur, run }) {
  const [editing, setEditing] = useState(null);

  const save = (item) =>
    run(async () => {
      const body = { ...item, price: Number(item.price) };
      if (item.id) await api(`/api/staff/items/${item.id}`, { method: 'PUT', body, auth: true });
      else await api('/api/staff/items', { method: 'POST', body, auth: true });
      setEditing(null);
    });

  const toggle = (item) =>
    run(() => api(`/api/staff/items/${item.id}`, { method: 'PUT', body: { available: !item.available }, auth: true }));

  const remove = (item) =>
    window.confirm(`Delete “${item.name}” from the menu?`) &&
    run(async () => {
      await api(`/api/staff/items/${item.id}`, { method: 'DELETE', auth: true });
      setEditing(null);
    });

  return (
    <section className="a-section">
      <div className="a-bar">
        <p className="muted">
          {data.items.length} dishes in {data.categories.length} sections. Sold-out dishes stay visible to guests but can’t be ordered.
        </p>
        <button className="btn-primary" onClick={() => setEditing({ ...EMPTY_ITEM, category: data.categories[0] ?? '' })}>
          Add dish
        </button>
      </div>

      {data.categories.map((cat) => (
        <div key={cat} className="a-cat">
          <h2>{cat}</h2>
          <ul className="a-dishes">
            {data.items
              .filter((i) => i.category === cat)
              .map((item) => (
                <li key={item.id} className={item.available ? '' : 'off'}>
                  <button className="a-dish-main" onClick={() => setEditing({ ...item })}>
                    <DietMark veg={item.veg} />
                    <span className="a-dish-name">{item.name}</span>
                    <span className="mono muted">{money(item.price, cur)}</span>
                  </button>
                  <label className="switch">
                    <input type="checkbox" checked={item.available} onChange={() => toggle(item)} />
                    <span>{item.available ? 'On menu' : 'Sold out'}</span>
                  </label>
                </li>
              ))}
          </ul>
        </div>
      ))}

      <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? 'Edit dish' : 'New dish'}>
        {editing && (
          <ItemForm item={editing} categories={data.categories} cur={cur} onSave={save} onDelete={editing.id ? () => remove(editing) : null} />
        )}
      </Sheet>
    </section>
  );
}

function ItemForm({ item, categories, cur, onSave, onDelete }) {
  const [form, setForm] = useState(item);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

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
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
        </label>
        <label className="field">
          <span>Price ({cur})</span>
          <input required type="number" min="0" step="any" inputMode="decimal" value={form.price} onChange={set('price')} />
        </label>
      </div>
      <label className="field">
        <span>Description</span>
        <textarea rows={2} maxLength={200} value={form.description} onChange={set('description')} />
      </label>
      <div className="checks">
        <label><input type="checkbox" checked={form.veg} onChange={set('veg')} /> Vegetarian</label>
        <label><input type="checkbox" checked={form.spicy} onChange={set('spicy')} /> Hot</label>
        <label><input type="checkbox" checked={form.popular} onChange={set('popular')} /> House favourite</label>
        <label><input type="checkbox" checked={form.available} onChange={set('available')} /> On menu</label>
      </div>
      <div className="form-actions">
        {onDelete && <button type="button" className="btn-danger" onClick={onDelete}>Delete</button>}
        <button className="btn-primary">Save dish</button>
      </div>
    </form>
  );
}

// ---------------- Tables & QR ----------------

function Tables({ data, run }) {
  const [name, setName] = useState('');
  const [bust, setBust] = useState(0);
  const base = data.publicBase;

  const add = (e) => {
    e.preventDefault();
    run(async () => {
      await api('/api/staff/tables', { method: 'POST', body: { name }, auth: true });
      setName('');
    });
  };

  const rotate = (t) =>
    window.confirm(`Make a new QR for ${t.name}? Printed copies of the old one will stop working.`) &&
    run(async () => {
      await api(`/api/staff/tables/${t.id}`, { method: 'PUT', body: { rotate: true }, auth: true });
      setBust((b) => b + 1);
    });

  const remove = (t) =>
    window.confirm(`Remove ${t.name}? Its QR code will stop working.`) &&
    run(() => api(`/api/staff/tables/${t.id}`, { method: 'DELETE', auth: true }));

  const rename = (t) => {
    const next = window.prompt('Table name', t.name);
    if (next && next.trim() && next !== t.name) {
      run(() => api(`/api/staff/tables/${t.id}`, { method: 'PUT', body: { name: next }, auth: true }));
    }
  };

  const localhostWarning = useMemo(() => /localhost|127\.0\.0\.1/.test(base), [base]);

  return (
    <section className="a-section">
      <div className="a-bar no-print">
        <div>
          <p className="muted">
            Each table has its own QR. Codes link to <code>{base}/t/…</code>
          </p>
          {localhostWarning && (
            <p className="error small">
              This address only works on this computer. Set <code>PUBLIC_URL</code> so phones can reach it.
            </p>
          )}
        </div>
        <div className="a-bar-actions">
          <form onSubmit={add} className="inline-form">
            <input placeholder="e.g. Patio 2" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="New table name" />
            <button className="btn-ghost">Add table</button>
          </form>
          <button className="btn-primary" onClick={() => window.print()}>Print all QR cards</button>
        </div>
      </div>

      <div className="qr-grid">
        {data.tables.map((t) => (
          <figure key={t.id} className="qr-card">
            <p className="qr-brand">{data.restaurant.name}</p>
            <img src={`/api/qr/${t.token}.svg?v=${bust}`} alt={`QR code for ${t.name}`} width="180" height="180" />
            <figcaption>
              <strong>{t.name}</strong>
              <span>Scan to see the menu and order</span>
            </figcaption>
            <div className="qr-actions no-print">
              <a href={`/t/${t.token}`} target="_blank" rel="noreferrer">Open</a>
              <button onClick={() => rename(t)}>Rename</button>
              <button onClick={() => rotate(t)}>New code</button>
              <button onClick={() => remove(t)} className="danger">Remove</button>
            </div>
          </figure>
        ))}
      </div>
    </section>
  );
}

// ---------------- Settings ----------------

function Settings({ restaurant, run }) {
  const [form, setForm] = useState(restaurant);
  const [saved, setSaved] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <section className="a-section narrow">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api('/api/staff/restaurant', { method: 'PUT', body: form, auth: true });
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
          });
        }}
      >
        <label className="field">
          <span>Restaurant name</span>
          <input required maxLength={80} value={form.name} onChange={set('name')} />
        </label>
        <label className="field">
          <span>Line under the name</span>
          <input maxLength={200} value={form.tagline} onChange={set('tagline')} />
        </label>
        <label className="field short">
          <span>Currency symbol</span>
          <input maxLength={4} value={form.currency} onChange={set('currency')} />
        </label>
        <div className="form-actions">
          <button className="btn-primary">{saved ? 'Saved' : 'Save'}</button>
        </div>
        <p className="muted small">
          The staff PIN is set with the <code>STAFF_PIN</code> environment variable on the server.
        </p>
      </form>
    </section>
  );
}
