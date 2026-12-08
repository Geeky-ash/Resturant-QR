'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { api, connect, money, pad, readJson } from '@/lib/client';
import type { Item, MenuPayload, Order } from '@/lib/types';
import { DietMark, DishPhoto, Icon, Notice, Seal, Sheet, SheetHead, Stepper } from '@/components/ui';

type Data = MenuPayload & { table: { name: string } };
/** Keyed by item id, or `id~half` for a half portion. */
type Cart = Record<string, number>;
type Line = { key: string; item: Item; half: boolean; qty: number; price: number };

const halfKey = (id: string) => `${id}~half`;
const splitKey = (key: string) => {
  const [id, p] = key.split('~');
  return { id, half: p === 'half' };
};
const hasPortions = (i: Item) => i.halfPrice !== null && i.halfPrice !== undefined;

const cartKey = (token: string) => `vinanti.cart.${token}`;
const ordersKey = (token: string) => `vinanti.orders.${token}`;
const placeKey = (token: string) => `vinanti.at.${token}`;

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** "Restaurant & Bar · Punjabi, Mughlai & Chinese" → ribbon and cuisine line; the town comes from the address. */
function labelLines(tagline: string, address: string) {
  const [kind, ...rest] = tagline.split('·').map((s) => s.trim());
  const town = address.split(',').pop()?.trim();
  return { ribbon: [kind, town].filter(Boolean).join(' · '), cuisine: rest.join(' · ') };
}

/** "Table 12" → "Table" over a large "12"; any other name is shown whole. */
function tableParts(name: string) {
  const m = name.match(/^(.*?)\s*(\d+)$/);
  return m ? { word: m[1] || 'Table', no: m[2] } : { word: '', no: name };
}

export default function Menu({ token, initial }: { token: string; initial: Data }) {
  const router = useRouter();
  const [data, setData] = useState<Data>(initial);
  const [cart, setCart] = useState<Cart>({});
  const [pastOrders, setPastOrders] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [detail, setDetail] = useState<Item | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState('');
  const [sealed, setSealed] = useState<Order | null>(null);
  const [activeCat, setActiveCat] = useState('');
  const [toast, setToast] = useState('');
  const [gone, setGone] = useState('');
  const [calling, setCalling] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = (text: string, ms = 3600) => {
    clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(''), ms);
  };
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const heroRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Cart and past orders live in this phone's storage, so a refresh or a second scan keeps them.
  useEffect(() => {
    setCart(readJson<Cart>(cartKey(token), {}));
    setPastOrders(readJson<string[]>(ordersKey(token), []));
  }, [token]);

  useEffect(() => {
    const socket = connect();
    socket.on('connect', () => socket.emit('table', { tableToken: token }));
    // Staff tapped Done on this table's call.
    socket.on('call:ack', ({ reason }: { reason: string }) => {
      setCalling(false);
      flash(reason === 'bill' ? 'Your bill is on its way.' : 'Someone is on the way to your table.', 6000);
    });
    socket.on('bill:closed', () => {
      localStorage.removeItem(ordersKey(token));
      setPastOrders([]);
      flash('Your bill is settled. Thank you for dining with us.', 6000);
    });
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

  // The label recedes as the guest scrolls: one CSS variable, written once per frame.
  useEffect(() => {
    const root = document.documentElement;
    if (prefersReducedMotion()) return;
    root.classList.add('motion');
    let raf = 0;
    const update = () => {
      raf = 0;
      const h = heroRef.current?.offsetHeight || 1;
      root.style.setProperty('--hero-p', Math.min(1, Math.max(0, window.scrollY / (h * 0.8))).toFixed(3));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      root.classList.remove('motion');
      root.style.removeProperty('--hero-p');
    };
  }, []);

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
  const lines: Line[] = Object.entries(cart).flatMap(([key, qty]) => {
    const { id, half } = splitKey(key);
    const item = itemsById[id];
    // A half portion the owner has since taken off the menu drops out quietly.
    if (!item?.available || qty <= 0 || (half && !hasPortions(item))) return [];
    return [{ key, item, half, qty, price: half ? item.halfPrice! : item.price }];
  });
  const soldOut = [...new Set(Object.keys(cart).map((k) => itemsById[splitKey(k).id]))].filter((i) => i && !i.available);
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + l.qty * l.price, 0);
  /** Everything of one dish in the order, both portions together. */
  const inOrder = (id: string) => (cart[id] ?? 0) + (cart[halfKey(id)] ?? 0);
  const cur = data.restaurant.currency;
  const priceText = (i: Item) => (hasPortions(i) ? `${money(i.halfPrice!, cur)} half · ${money(i.price, cur)} full` : money(i.price, cur));
  const { ribbon, cuisine } = labelLines(data.restaurant.tagline, data.restaurant.address);
  const table = tableParts(data.table.name);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.items.filter((i) => (!vegOnly || i.veg || i.drink) && (!q || `${i.name} ${i.description}`.toLowerCase().includes(q)));
  }, [data, vegOnly, query]);

  // Drinks follow the food, as the bar's own part of the menu.
  const allSections = data.categories
    .map((c) => ({ name: c, items: visible.filter((i) => i.category === c) }))
    .filter((s) => s.items.length)
    .map((s) => ({ ...s, bar: s.items.every((i) => i.drink) }));
  const sections = [...allSections.filter((s) => !s.bar), ...allSections.filter((s) => s.bar)];
  const firstBar = sections.find((s) => s.bar)?.name;
  const favourites = visible.filter((i) => i.popular && i.available);
  const hero = data.items.find((i) => i.popular && i.photo && i.available) ?? data.items.find((i) => i.photo && i.available) ?? null;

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
      { rootMargin: '-150px 0px -55% 0px' },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [sections.length, vegOnly, query]);

  // Each section label settles onto the glass the first time it comes into view.
  useEffect(() => {
    if (!document.documentElement.classList.contains('motion')) return;
    const obs = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            obs.unobserve(e.target);
          }
        }),
      { rootMargin: '0px 0px -8% 0px' },
    );
    document.querySelectorAll('.g-settle:not(.is-in)').forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [sections.length, vegOnly, query]);

  // Keep the active section in view in the neck strip, and remember it for when the guest comes back.
  useEffect(() => {
    if (!activeCat) return;
    document.querySelector(`.g-cats [data-chip="${CSS.escape(activeCat)}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
    sessionStorage.setItem(placeKey(token), activeCat);
  }, [activeCat, token]);

  // Coming back from the order tracker: reopen at the section the guest left.
  useEffect(() => {
    const at = sessionStorage.getItem(placeKey(token));
    if (!at || window.scrollY > 0) return;
    const el = sectionRefs.current[at];
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  async function placeOrder() {
    setPlacing(true);
    setPlaceError('');
    try {
      const order = await api<Order>('/api/public/orders', {
        method: 'POST',
        body: {
          tableToken: token,
          note,
          lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty, ...(hasPortions(l.item) ? { portion: l.half ? 'half' : 'full' } : {}) })),
        },
      });
      localStorage.setItem(ordersKey(token), JSON.stringify([order.id, ...pastOrders].slice(0, 10)));
      saveCart({});
      setNote('');
      setCartOpen(false);
      // The one irreversible moment: the seal presses, then the tracker opens.
      setSealed(order);
      setTimeout(() => router.push(`/t/${token}/order/${order.id}`), prefersReducedMotion() ? 600 : 1500);
    } catch (e) {
      setPlaceError((e as Error).message);
      setPlacing(false);
    }
  }

  async function callStaff(reason: 'assist' | 'bill') {
    try {
      await api(`/api/public/table/${token}/call`, { method: 'POST', body: { reason } });
      setCalling(true);
      flash(reason === 'bill' ? 'We’ve asked for your bill. We’ll tell you when it’s coming.' : 'We’ve called the staff. We’ll tell you when someone’s coming.', 5000);
    } catch (e) {
      flash((e as Error).message);
    }
  }

  function closeSearch() {
    setQuery('');
    setSearchOpen(false);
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
      <header className="g-hero" ref={heroRef}>
        <div className="g-stage">
          <div className="g-label paper">
            <p className="g-ribbon caps">{ribbon}</p>
            <h1 className="g-name">{data.restaurant.name}</h1>
            {cuisine && <p className="g-cuisine">{cuisine}</p>}
            <div className="rule g-label-rule" aria-hidden />
            {hero && (
              <figure className="g-vignette">
                <DishPhoto photo={hero.photo} name="" eager large />
              </figure>
            )}
            {data.restaurant.address && <p className="g-address">{data.restaurant.address}</p>}
          </div>
          <Seal className="g-seal">
            {table.word && <span className="caps">{table.word}</span>}
            <b className={table.no.length > 3 ? 'long' : ''}>{table.no}</b>
          </Seal>
        </div>

        <div className="g-service">
          <button className={`g-tag ${calling ? 'waiting' : ''}`} onClick={() => callStaff('assist')}>
            <Icon name="bell" size={17} /> {calling ? 'Staff called' : 'Call staff'}
          </button>
          {pastOrders.length > 0 ? (
            <Link className="g-tag" href={`/t/${token}/bill`}>
              <Icon name="receipt" size={17} /> Your bill
            </Link>
          ) : (
            <button className="g-tag" onClick={() => callStaff('bill')}>
              <Icon name="receipt" size={17} /> Ask for the bill
            </button>
          )}
          {pastOrders.length > 0 && (
            <Link className="g-tag track" href={`/t/${token}/order/${pastOrders[0]}`}>
              <span className="pulse" aria-hidden /> Track your order
            </Link>
          )}
        </div>
      </header>

      <div className="g-neck">
        <div className="g-neck-row">
          {searchOpen ? (
            <label className="search g-search">
              <span className="sr-only">Search the menu</span>
              <Icon name="search" size={18} />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && closeSearch()}
                placeholder={`Search ${data.items.length} dishes`}
                type="search"
              />
              <button className="g-search-close" onClick={closeSearch} aria-label="Close search">
                <Icon name="close" size={16} />
              </button>
            </label>
          ) : (
            <>
              <p className="g-neck-brand" aria-hidden>
                <span className="g-neck-name">{data.restaurant.name}</span>
                <span className="g-neck-table">{data.table.name}</span>
              </p>
              <button className="g-icon" onClick={() => setSearchOpen(true)} aria-label="Search the menu">
                <Icon name="search" size={19} />
              </button>
            </>
          )}
          <button className={`g-veg ${vegOnly ? 'on' : ''}`} aria-pressed={vegOnly} onClick={() => setVegOnly((v) => !v)}>
            <DietMark veg /> Veg only
          </button>
        </div>
        <nav className="g-cats" aria-label="Menu sections">
          {sections.map((s) => (
            <button
              key={s.name}
              data-chip={s.name}
              className={activeCat === s.name ? 'active' : ''}
              aria-current={activeCat === s.name ? 'true' : undefined}
              onClick={() => sectionRefs.current[s.name]?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })}
            >
              {s.name}
            </button>
          ))}
        </nav>
      </div>

      <main className="g-menu">
        {favourites.length > 0 && !query && (
          <section className="g-favs g-settle" aria-labelledby="favs-title">
            <h2 id="favs-title">House favourites</h2>
            <ul className="g-shelf">
              {favourites.map((item) => (
                <li key={item.id}>
                  <button className="g-bottle" onClick={() => setDetail(item)}>
                    <span className="g-bottle-photo">
                      <DishPhoto photo={item.photo} name={item.name} />
                    </span>
                    <span className="g-bottle-name">
                      {!item.drink && <DietMark veg={item.veg} />}
                      {item.name}
                    </span>
                    <span className="g-bottle-price">{priceText(item)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {sections.length === 0 && (
          <div className="g-empty paper">
            <p>Nothing matches “{query}”{vegOnly ? ' in veg dishes' : ''}.</p>
            <button className="btn-ghost sm" onClick={() => (closeSearch(), setVegOnly(false))}>
              Show the full menu
            </button>
          </div>
        )}

        {sections.map((s) => (
          <Fragment key={s.name}>
          {s.name === firstBar && (
            <div className="g-bar-head g-settle">
              <div className="rule" aria-hidden />
              <h2>From the bar</h2>
              <div className="rule" aria-hidden />
            </div>
          )}
          <section
            data-cat={s.name}
            ref={(el) => {
              sectionRefs.current[s.name] = el;
            }}
            className="g-section g-settle paper"
            aria-labelledby={`sec-${s.name}`}
          >
            <header className="g-section-head">
              <h2 id={`sec-${s.name}`}>{s.name}</h2>
              <p className="caps">
                {s.items.length} {s.bar ? (s.items.length === 1 ? 'drink' : 'drinks') : s.items.length === 1 ? 'dish' : 'dishes'}
              </p>
              <div className="rule g-section-rule" aria-hidden />
            </header>
            <ul className="g-dishes">
              {s.items.map((item) => {
                const qty = inOrder(item.id);
                const portions = hasPortions(item);
                return (
                  <li key={item.id} className={`g-dish ${item.available ? '' : 'soldout'} ${qty && item.available ? 'in-order' : ''}`}>
                    {qty > 0 && item.available && (
                      <span className="g-tab" aria-hidden>
                        {qty}×
                      </span>
                    )}
                    <button className="g-dish-text" onClick={() => setDetail(item)} aria-label={`${item.name}, ${priceText(item)}. More about this ${item.drink ? 'drink' : 'dish'}`}>
                      <span className="g-dish-name">
                        {!item.drink && <DietMark veg={item.veg} />}
                        {item.name}
                      </span>
                      <span className="g-dish-price">{priceText(item)}</span>
                      {item.description && <span className="g-dish-desc">{item.description}</span>}
                      {(item.spicy || item.popular) && (
                        <span className="g-marks">
                          {item.popular && <span className="g-mark">House favourite</span>}
                          {item.spicy && <span className="g-mark hot">Hot</span>}
                        </span>
                      )}
                    </button>
                    <div className="g-dish-media">
                      <button className="g-dish-photo" onClick={() => setDetail(item)} tabIndex={-1} aria-hidden="true">
                        <DishPhoto photo={item.photo} name={item.name} />
                      </button>
                      {item.available && portions ? (
                        <button className="add md" onClick={() => setDetail(item)} aria-label={`Choose a half or full ${item.name}`}>
                          {qty ? 'Change' : 'Add'} <Icon name="plus" size={16} />
                        </button>
                      ) : item.available ? (
                        <Stepper value={qty} onChange={(q) => setQty(item.id, q)} label={item.name} />
                      ) : (
                        <span className="g-overprint">Sold out</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
          </Fragment>
        ))}

        <footer className="g-foot">
          <div className="rule" aria-hidden />
          <p className="g-foot-name">{data.restaurant.name}</p>
          {data.restaurant.address && <p>{data.restaurant.address}</p>}
          <p>Prices include taxes. Please tell us about any allergies before you order.</p>
          <p>
            Some dish photos are representative. <Link href="/credits">Photo credits</Link>
          </p>
        </footer>
      </main>

      {count > 0 && (
        <button className="g-cartbar" onClick={() => setCartOpen(true)}>
          <Seal tone="ox" className="g-cartbar-seal" key={count}>
            <b>{count}</b>
          </Seal>
          <span className="g-cartbar-text">
            <strong>{money(total, cur)}</strong>
            <span>{count === 1 ? '1 item in your order' : `${count} items in your order`}</span>
          </span>
          <span className="g-cartbar-cta">
            Review <Icon name="arrow" size={18} />
          </span>
        </button>
      )}

      <Sheet open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.name ?? ''} className="detail paper">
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
                {!detail.drink && <DietMark veg={detail.veg} />}
                {detail.name}
              </h2>
              <p className="detail-price">{priceText(detail)}</p>
              <p className="detail-cat">
                {detail.category}
                {detail.photo?.credit ? ' · representative photo' : ''}
              </p>
              {detail.description && <p className="detail-desc">{detail.description}</p>}
              {(detail.spicy || detail.popular) && (
                <p className="g-marks">
                  {detail.popular && <span className="g-mark">House favourite</span>}
                  {detail.spicy && <span className="g-mark hot">Hot</span>}
                </p>
              )}
              {detail.available && hasPortions(detail) ? (
                <div className="detail-portions">
                  {([
                    ['Half', halfKey(detail.id), detail.halfPrice!],
                    ['Full', detail.id, detail.price],
                  ] as const).map(([label, key, price]) => (
                    <div key={key} className="detail-portion">
                      <p>
                        <strong>{label}</strong> <span>{money(price, cur)}</span>
                      </p>
                      <Stepper value={cart[key] ?? 0} onChange={(q) => setQty(key, q)} label={`${label.toLowerCase()} ${detail.name}`} />
                    </div>
                  ))}
                  {inOrder(detail.id) > 0 && (
                    <button className="btn-ghost" onClick={() => setDetail(null)}>
                      Done
                    </button>
                  )}
                </div>
              ) : detail.available ? (
                <div className="detail-action">
                  <Stepper value={cart[detail.id] ?? 0} onChange={(q) => setQty(detail.id, q)} label={detail.name} size="lg" />
                  {(cart[detail.id] ?? 0) > 0 && (
                    <button className="btn-ghost" onClick={() => setDetail(null)}>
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

      <Sheet open={cartOpen} onClose={() => setCartOpen(false)} title={`Your order · ${data.table.name}`} className="paper">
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
                {lines.map(({ key, item, half, qty, price }) => (
                  <li key={key}>
                    <span className="sheet-thumb">
                      <DishPhoto photo={item.photo} name={item.name} />
                    </span>
                    <div className="sheet-line-text">
                      <strong>
                        {!item.drink && <DietMark veg={item.veg} />}
                        {item.name}
                        {hasPortions(item) && <span className="portion"> {half ? 'Half' : 'Full'}</span>}
                      </strong>
                      <span className="muted">{money(price * qty, cur)}</span>
                    </div>
                    <Stepper value={qty} onChange={(q) => setQty(key, q)} label={item.name} />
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
              <p className="muted small center">
                You pay at the table when you’re done.
                {data.restaurant.gstRate > 0 && !data.restaurant.gstInclusive && ` GST of ${data.restaurant.gstRate}% is added to the bill.`}
              </p>
            </>
          )}
        </div>
      </Sheet>

      {sealed && (
        <div className="g-press" role="status">
          <div className="g-press-label paper">
            <p className="g-press-title">{sealed.held ? 'Order placed' : 'Sent to the kitchen'}</p>
            <p className="g-press-sub">
              Order {pad(sealed.number)} · {sealed.tableName} · {money(sealed.total, sealed.currency)}
            </p>
            <Seal tone="ox" className="g-press-seal">
              <Icon name="check" size={34} strokeWidth={2.2} />
            </Seal>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
