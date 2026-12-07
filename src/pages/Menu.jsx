import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, connect, money } from '../lib.js';
import { DietMark, Stepper, Sheet, Notice, Icon } from '../ui.jsx';

const cartKey = (token) => `rqr.cart.${token}`;
const ordersKey = (token) => `rqr.orders.${token}`;

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export default function Menu() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cart, setCart] = useState(() => readJson(cartKey(token), {}));
  const [note, setNote] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState('');
  const [activeCat, setActiveCat] = useState('');
  const [toast, setToast] = useState('');
  const [attempt, setAttempt] = useState(0);
  const sectionRefs = useRef({});
  const pastOrders = readJson(ordersKey(token), []);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api(`/api/public/table/${token}`)
        .then((d) => alive && (setData(d), setError('')))
        .catch((e) => alive && setError(e.message));
    load();
    const socket = connect();
    socket.on('menu:changed', load);
    return () => {
      alive = false;
      socket.disconnect();
    };
  }, [token, attempt]);

  useEffect(() => localStorage.setItem(cartKey(token), JSON.stringify(cart)), [cart, token]);

  const itemsById = useMemo(() => Object.fromEntries((data?.items ?? []).map((i) => [i.id, i])), [data]);

  // Drop anything from the cart that vanished or sold out since it was added.
  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ item: itemsById[id], qty }))
    .filter((l) => l.item && l.item.available && l.qty > 0);
  const soldOut = Object.keys(cart)
    .map((id) => itemsById[id])
    .filter((item) => item && !item.available);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + l.qty * l.item.price, 0);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.items ?? []).filter(
      (i) => (!vegOnly || i.veg) && (!q || `${i.name} ${i.description}`.toLowerCase().includes(q)),
    );
  }, [data, vegOnly, query]);

  const sections = (data?.categories ?? [])
    .map((c) => ({ name: c, items: visible.filter((i) => i.category === c) }))
    .filter((s) => s.items.length);

  // Highlight the category chip for whichever section is under the sticky header.
  useEffect(() => {
    const els = Object.values(sectionRefs.current).filter(Boolean);
    if (!els.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActiveCat(hit.target.dataset.cat);
      },
      { rootMargin: '-120px 0px -60% 0px' },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [sections.length, vegOnly, query]);

  const setQty = (id, qty) =>
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(qty, 20);
      return next;
    });

  async function placeOrder() {
    setPlacing(true);
    setPlaceError('');
    try {
      const order = await api('/api/public/orders', {
        method: 'POST',
        body: { tableToken: token, note, lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty })) },
      });
      localStorage.setItem(ordersKey(token), JSON.stringify([order.id, ...pastOrders].slice(0, 10)));
      setCart({});
      setNote('');
      navigate(`/t/${token}/order/${order.id}`);
    } catch (e) {
      setPlaceError(e.message);
    } finally {
      setPlacing(false);
    }
  }

  async function callWaiter(reason) {
    try {
      await api(`/api/public/table/${token}/call`, { method: 'POST', body: { reason } });
      setToast(reason === 'bill' ? 'Your bill is on its way.' : 'A server is on the way.');
    } catch (e) {
      setToast(e.message);
    }
    setTimeout(() => setToast(''), 3200);
  }

  if (error && !data) {
    return (
      <main className="c-shell c-center">
        <Notice title="We couldn’t open this menu" body={error}>
          <button className="btn-primary" onClick={() => (setError(''), setAttempt((n) => n + 1))}>
            Try again
          </button>
        </Notice>
      </main>
    );
  }
  if (!data) return <main className="c-shell c-center"><div className="loader" role="status" aria-label="Loading menu" /></main>;

  const cur = data.restaurant.currency;

  return (
    <div className="c-shell">
      <header className="c-head">
        <h1 className="c-title">{data.restaurant.name}</h1>
        {data.restaurant.tagline && <p className="c-tagline">{data.restaurant.tagline}</p>}
        <div className="c-head-row">
          <span className="table-chip">Ordering for <strong>{data.table.name}</strong></span>
          <div className="c-head-actions">
            <button className="btn-ghost sm" onClick={() => callWaiter('assist')}>
              <Icon name="bell" size={17} /> Call server
            </button>
            <button className="btn-ghost sm" onClick={() => callWaiter('bill')}>
              <Icon name="receipt" size={17} /> Bill
            </button>
          </div>
        </div>
      </header>

      {pastOrders.length > 0 && (
        <Link className="c-track" to={`/t/${token}/order/${pastOrders[0]}`}>
          <span className="pulse" aria-hidden /> Track your last order <Icon name="arrow" size={18} />
        </Link>
      )}

      <div className="c-sticky">
        <div className="c-tools">
          <label className="search">
            <span className="sr-only">Search the menu</span>
            <Icon name="search" size={18} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes" type="search" />
          </label>
          <button className={`toggle ${vegOnly ? 'on' : ''}`} aria-pressed={vegOnly} onClick={() => setVegOnly((v) => !v)}>
            <DietMark veg /> Veg only
          </button>
        </div>
        <nav className="c-cats" aria-label="Menu sections">
          {sections.map((s) => (
            <button
              key={s.name}
              className={activeCat === s.name ? 'active' : ''}
              aria-current={activeCat === s.name ? 'true' : undefined}
              onClick={() => sectionRefs.current[s.name]?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >
              {s.name}
            </button>
          ))}
        </nav>
      </div>

      <main className="c-menu">
        {sections.length === 0 && <p className="muted c-empty">Nothing matches “{query}”.</p>}
        {sections.map((s) => (
          <section key={s.name} data-cat={s.name} ref={(el) => (sectionRefs.current[s.name] = el)} className="c-section">
            <h2>
              {s.name} <span className="count">{s.items.length}</span>
            </h2>
            <ul>
              {s.items.map((item) => (
                <li key={item.id} className={`dish ${item.available ? '' : 'soldout'}`}>
                  <div className="dish-text">
                    <h3>
                      <DietMark veg={item.veg} />
                      {item.name}
                      {item.spicy && <span className="tag spicy">Hot</span>}
                      {item.popular && <span className="tag">House favourite</span>}
                    </h3>
                    {item.description && <p>{item.description}</p>}
                    <span className="price">{money(item.price, cur)}</span>
                  </div>
                  {item.available ? (
                    <Stepper value={cart[item.id] ?? 0} onChange={(q) => setQty(item.id, q)} label={item.name} />
                  ) : (
                    <span className="soldout-label">Sold out</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="c-foot muted">Prices include taxes. Tell your server about any allergies.</p>
      </main>

      {count > 0 && (
        <button className="cartbar" onClick={() => setOpen(true)}>
          <span className="cartbar-count">{count}</span>
          <span>{count === 1 ? 'item' : 'items'} · {money(total, cur)}</span>
          <span className="cartbar-cta">Review order <Icon name="arrow" size={18} /></span>
        </button>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title={`Your order · ${data.table.name}`}>
        {soldOut.length > 0 && (
          <p className="inline-alert" role="status">
            {soldOut.map((i) => i.name).join(', ')} {soldOut.length === 1 ? 'has' : 'have'} just sold out and won’t be
            included.
          </p>
        )}
        {lines.length === 0 ? (
          <p className="muted">Your order is empty.</p>
        ) : (
          <>
            <ul className="sheet-lines">
              {lines.map(({ item, qty }) => (
                <li key={item.id}>
                  <div className="sheet-line-text">
                    <strong><DietMark veg={item.veg} />{item.name}</strong>
                    <span className="muted mono">{money(item.price * qty, cur)}</span>
                  </div>
                  <Stepper value={qty} onChange={(q) => setQty(item.id, q)} label={item.name} />
                </li>
              ))}
            </ul>
            <label className="field">
              <span>Note for the kitchen</span>
              <textarea
                rows={2}
                maxLength={280}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Less spicy, no onion, nut allergy…"
              />
            </label>
            <div className="sheet-total">
              <span>Total</span>
              <span className="mono">{money(total, cur)}</span>
            </div>
            {placeError && <p className="error" role="alert">{placeError}</p>}
            <button className="btn-primary block" disabled={placing} onClick={placeOrder}>
              {placing ? 'Sending to kitchen…' : `Place order · ${money(total, cur)}`}
            </button>
            <p className="muted small center">Pay at the table when you’re done.</p>
          </>
        )}
      </Sheet>

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
