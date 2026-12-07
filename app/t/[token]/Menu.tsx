'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, connect, money, readJson } from '@/lib/client';
import type { Item, MenuPayload, Order } from '@/lib/types';
import { DietMark, DishPhoto, Icon, Notice, Sheet, SheetHead, Stepper } from '@/components/ui';

type Data = MenuPayload & { table: { name: string } };
type Cart = Record<string, number>;

const cartKey = (token: string) => `vinanti.cart.${token}`;
const ordersKey = (token: string) => `vinanti.orders.${token}`;

export default function Menu({ token, initial }: { token: string; initial: Data }) {
  const router = useRouter();
  const [data, setData] = useState<Data>(initial);
  const [cart, setCart] = useState<Cart>({});
  const [pastOrders, setPastOrders] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [detail, setDetail] = useState<Item | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState('');
  const [activeCat, setActiveCat] = useState('');
  const [toast, setToast] = useState('');
  const [gone, setGone] = useState('');
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  // Cart and past orders live in this phone's storage, so a refresh or a second scan keeps them.
  useEffect(() => {
    setCart(readJson<Cart>(cartKey(token), {}));
    setPastOrders(readJson<string[]>(ordersKey(token), []));
  }, [token]);

  useEffect(() => {
    const socket = connect();
    const refresh = () =>
      api<Data>(`/api/public/table/${token}`)
        .then((d) => (setData(d), setGone('')))
        .catch((e) => e.status === 404 && setGone(e.message));
    socket.on('menu:changed', refresh);
    socket.on('connect', refresh);
    return () => {
      socket.disconnect();
    };
  }, [token]);

  const saveCart = (next: Cart) => {
    setCart(next);
    localStorage.setItem(cartKey(token), JSON.stringify(next));
  };

  const setQty = (id: string, qty: number) => {
    const next = { ...cart };
    if (qty <= 0) delete next[id];
    else next[id] = Math.min(qty, 20);
    saveCart(next);
  };

  const itemsById = useMemo(() => Object.fromEntries(data.items.map((i) => [i.id, i])), [data]);
  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ item: itemsById[id], qty }))
    .filter((l): l is { item: Item; qty: number } => Boolean(l.item?.available) && l.qty > 0);
  const soldOut = Object.keys(cart).map((id) => itemsById[id]).filter((i) => i && !i.available);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + l.qty * l.item.price, 0);
  const cur = data.restaurant.currency;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.items.filter((i) => (!vegOnly || i.veg) && (!q || `${i.name} ${i.description}`.toLowerCase().includes(q)));
  }, [data, vegOnly, query]);

  const sections = data.categories
    .map((c) => ({ name: c, items: visible.filter((i) => i.category === c) }))
    .filter((s) => s.items.length);
  const favourites = visible.filter((i) => i.popular && i.available);
  const hero = data.items.find((i) => i.photo && i.available) ?? null;

  useEffect(() => {
    const els = Object.values(sectionRefs.current).filter(Boolean) as HTMLElement[];
    if (!els.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const hit = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActiveCat((hit.target as HTMLElement).dataset.cat ?? '');
      },
      { rootMargin: '-140px 0px -55% 0px' },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [sections.length, vegOnly, query]);

  // Keep the active chip in view as the guest scrolls through a long menu.
  useEffect(() => {
    document.querySelector(`.c-cats [data-chip="${CSS.escape(activeCat)}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [activeCat]);

  async function placeOrder() {
    setPlacing(true);
    setPlaceError('');
    try {
      const order = await api<Order>('/api/public/orders', {
        method: 'POST',
        body: { tableToken: token, note, lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty })) },
      });
      localStorage.setItem(ordersKey(token), JSON.stringify([order.id, ...pastOrders].slice(0, 10)));
      saveCart({});
      setNote('');
      router.push(`/t/${token}/order/${order.id}`);
    } catch (e) {
      setPlaceError((e as Error).message);
      setPlacing(false);
    }
  }

  async function callStaff(reason: 'assist' | 'bill') {
    try {
      await api(`/api/public/table/${token}/call`, { method: 'POST', body: { reason } });
      setToast(reason === 'bill' ? 'Your bill is on its way.' : 'Someone will be with you shortly.');
    } catch (e) {
      setToast((e as Error).message);
    }
    setTimeout(() => setToast(''), 3200);
  }

  if (gone) {
    return (
      <main className="guest c-center">
        <Notice title="This QR code isn’t active" body={gone} />
      </main>
    );
  }

  return (
    <div className="guest">
      <header className="hero">
        {hero && <DishPhoto photo={hero.photo} name="" className="hero-photo" eager large />}
        <div className="hero-body">
          <h1 className="hero-name">{data.restaurant.name}</h1>
          {data.restaurant.tagline && <p className="hero-tagline">{data.restaurant.tagline}</p>}
          {data.restaurant.address && (
            <p className="hero-address">
              <Icon name="pin" size={16} /> {data.restaurant.address}
            </p>
          )}
        </div>
      </header>

      <div className="table-bar">
        <p className="table-chip">
          Ordering for <strong>{data.table.name}</strong>
        </p>
        <div className="table-actions">
          <button className="btn-ghost sm" onClick={() => callStaff('assist')}>
            <Icon name="bell" size={17} /> Call staff
          </button>
          <button className="btn-ghost sm" onClick={() => callStaff('bill')}>
            <Icon name="receipt" size={17} /> Bill
          </button>
        </div>
      </div>

      {pastOrders.length > 0 && (
        <Link className="c-track" href={`/t/${token}/order/${pastOrders[0]}`}>
          <span className="pulse" aria-hidden /> Track your last order <Icon name="arrow" size={18} />
        </Link>
      )}

      <div className="c-sticky">
        <div className="c-tools">
          <label className="search">
            <span className="sr-only">Search the menu</span>
            <Icon name="search" size={18} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${data.items.length} dishes`} type="search" />
          </label>
          <button className={`toggle ${vegOnly ? 'on' : ''}`} aria-pressed={vegOnly} onClick={() => setVegOnly((v) => !v)}>
            <DietMark veg /> Veg
          </button>
        </div>
        <nav className="c-cats" aria-label="Menu sections">
          {sections.map((s) => (
            <button
              key={s.name}
              data-chip={s.name}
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
        {favourites.length > 0 && !query && (
          <section className="favs" aria-labelledby="favs-title">
            <h2 id="favs-title">House favourites</h2>
            <ul className="fav-rail">
              {favourites.map((item) => (
                <li key={item.id}>
                  <button className="fav-card" onClick={() => setDetail(item)}>
                    <DishPhoto photo={item.photo} name={item.name} />
                    <span className="fav-name">
                      <DietMark veg={item.veg} />
                      {item.name}
                    </span>
                    <span className="price">{money(item.price, cur)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {sections.length === 0 && (
          <div className="c-empty">
            <p>Nothing matches “{query}”{vegOnly ? ' in veg dishes' : ''}.</p>
            <button className="btn-ghost sm" onClick={() => (setQuery(''), setVegOnly(false))}>
              Show the full menu
            </button>
          </div>
        )}

        {sections.map((s) => (
          <section
            key={s.name}
            data-cat={s.name}
            ref={(el) => {
              sectionRefs.current[s.name] = el;
            }}
            className="c-section"
          >
            <h2>
              {s.name} <span className="count">{s.items.length}</span>
            </h2>
            <ul>
              {s.items.map((item) => (
                <li key={item.id} className={`dish ${item.available ? '' : 'soldout'}`}>
                  <button className="dish-text" onClick={() => setDetail(item)} aria-label={`${item.name}, ${money(item.price, cur)}. More about this dish`}>
                    <span className="dish-name">
                      <DietMark veg={item.veg} />
                      {item.name}
                    </span>
                    <span className="price">{money(item.price, cur)}</span>
                    {item.description && <span className="dish-desc">{item.description}</span>}
                    {(item.spicy || item.popular) && (
                      <span className="tags">
                        {item.popular && <span className="tag">House favourite</span>}
                        {item.spicy && <span className="tag hot">Hot</span>}
                      </span>
                    )}
                  </button>
                  <div className="dish-media">
                    <button className="dish-photo-btn" onClick={() => setDetail(item)} tabIndex={-1} aria-hidden="true">
                      <DishPhoto photo={item.photo} name={item.name} />
                    </button>
                    {item.available ? (
                      <Stepper value={cart[item.id] ?? 0} onChange={(q) => setQty(item.id, q)} label={item.name} />
                    ) : (
                      <span className="soldout-label">Sold out</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <footer className="c-foot">
          <p>Prices include taxes. Please tell us about any allergies before you order.</p>
          <p>
            Some dish photos are representative. <Link href="/credits">Photo credits</Link>
          </p>
        </footer>
      </main>

      {count > 0 && (
        <button className="cartbar" onClick={() => setCartOpen(true)}>
          <span className="cartbar-count">{count}</span>
          <span>
            {count === 1 ? 'item' : 'items'} · {money(total, cur)}
          </span>
          <span className="cartbar-cta">
            View order <Icon name="arrow" size={18} />
          </span>
        </button>
      )}

      <Sheet open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.name ?? ''} className="detail">
        {detail && (
          <div className="detail-body">
            <div className="detail-media">
              <DishPhoto photo={detail.photo} name={detail.name} eager large />
              <button className="icon-btn on-photo" onClick={() => setDetail(null)} aria-label="Close">
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="detail-text">
              <h2>
                <DietMark veg={detail.veg} />
                {detail.name}
              </h2>
              <p className="price lg">{money(detail.price, cur)}</p>
              {detail.description && <p className="dish-desc">{detail.description}</p>}
              <p className="muted small">
                {detail.category}
                {detail.photo?.credit ? ' · Representative photo' : ''}
              </p>
              {detail.available ? (
                <div className="detail-action">
                  <Stepper value={cart[detail.id] ?? 0} onChange={(q) => setQty(detail.id, q)} label={detail.name} size="lg" />
                  {(cart[detail.id] ?? 0) > 0 && (
                    <button className="btn-primary" onClick={() => setDetail(null)}>
                      Done
                    </button>
                  )}
                </div>
              ) : (
                <p className="inline-alert">Sold out for now.</p>
              )}
            </div>
          </div>
        )}
      </Sheet>

      <Sheet open={cartOpen} onClose={() => setCartOpen(false)} title={`Your order · ${data.table.name}`}>
        <div className="sheet-body">
          <SheetHead title={`Your order · ${data.table.name}`} onClose={() => setCartOpen(false)} />
          {soldOut.length > 0 && (
            <p className="inline-alert" role="status">
              {soldOut.map((i) => i.name).join(', ')} {soldOut.length === 1 ? 'has' : 'have'} just sold out and won’t be included.
            </p>
          )}
          {lines.length === 0 ? (
            <p className="muted">Your order is empty.</p>
          ) : (
            <>
              <ul className="sheet-lines">
                {lines.map(({ item, qty }) => (
                  <li key={item.id}>
                    <DishPhoto photo={item.photo} name={item.name} className="thumb" />
                    <div className="sheet-line-text">
                      <strong>
                        <DietMark veg={item.veg} />
                        {item.name}
                      </strong>
                      <span className="muted">{money(item.price * qty, cur)}</span>
                    </div>
                    <Stepper value={qty} onChange={(q) => setQty(item.id, q)} label={item.name} />
                  </li>
                ))}
              </ul>
              <label className="field">
                <span>Note for the kitchen</span>
                <textarea rows={2} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Less spicy, no onion, nut allergy…" />
              </label>
              <div className="sheet-total">
                <span>Total</span>
                <span>{money(total, cur)}</span>
              </div>
              {placeError && (
                <p className="error" role="alert">
                  {placeError}
                </p>
              )}
              <button className="btn-primary block" disabled={placing} onClick={placeOrder}>
                {placing ? 'Sending to the kitchen…' : `Place order · ${money(total, cur)}`}
              </button>
              <p className="muted small center">You pay at the table when you’re done.</p>
            </>
          )}
        </div>
      </Sheet>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
