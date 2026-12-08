import os from 'node:os';
import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import QRCode from 'qrcode';
import sharp from 'sharp';
import type { Server } from 'socket.io';
import type { Bill, BillSlip, Item, LineState, OpenBill, Order, OrderStatus, PayMethod, Portion, SalesReport, StaffRole, Table, TableBill, Totals, WaiterCall } from '../lib/types';
import { thumbSrc } from '../lib/photo';
import { getDb, persist, newId, menuPayload, tableByToken, saveUpload, deleteUploads, listUploads } from './store';

/** The owner's PIN: opens everything. */
export const STAFF_PIN = String(process.env.STAFF_PIN || '1234');
/** Optional second PIN that opens only the kitchen board (orders, waiter calls, bills). */
export const KITCHEN_PIN = String(process.env.KITCHEN_PIN || '').trim();
/** Days and times in reports follow the restaurant's clock, not the server's. */
const TIME_ZONE = process.env.RESTAURANT_TIMEZONE || 'Asia/Kolkata';
const METHODS: PayMethod[] = ['cash', 'upi', 'card'];
const STATUSES: OrderStatus[] = ['new', 'preparing', 'ready', 'served', 'cancelled'];
const LIMITS = { lines: 40, qty: 20, note: 280, name: 80, desc: 240 };

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return 'localhost';
}

// RENDER_EXTERNAL_URL is set by Render to the service's https://….onrender.com address.
export const publicBase = (port: number) =>
  (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `http://${lanAddress()}:${port}`).replace(/\/+$/, '');

export const staffToken = (role: StaffRole) =>
  crypto
    .createHmac('sha256', getDb().secret)
    .update(`staff:${role}:${role === 'admin' ? STAFF_PIN : KITCHEN_PIN}`)
    .digest('base64url');

function safeEqual(a: unknown, b: string) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function staffRole(token: unknown): StaffRole | null {
  if (!token) return null;
  if (safeEqual(token, staffToken('admin'))) return 'admin';
  if (KITCHEN_PIN && safeEqual(token, staffToken('kitchen'))) return 'kitchen';
  return null;
}

export const isStaff = (token: unknown) => staffRole(token) !== null;

/** YYYY-MM-DD in the restaurant's time zone. */
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });
export const dayKey = (iso: string | Date) => dayFormat.format(new Date(iso));

const portionLabel = (p?: Portion) => (p === 'half' ? ' (half)' : p === 'full' ? ' (full)' : '');

const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const bad = (res: Response, message: string, code = 400) => res.status(code).json({ error: message });

// Small fixed-window limiter, keyed by whatever the caller passes.
const hits = new Map<string, { start: number; count: number }>();
function limited(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || now - entry.start > windowMs) {
    hits.set(key, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

function requireStaff(req: Request, res: Response, next: NextFunction) {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const role = staffRole(token);
  if (!role) return bad(res, 'Staff login required', 401);
  res.locals.role = role;
  next();
}

function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.role !== 'admin') return bad(res, 'This needs the owner’s PIN.', 403);
  next();
}

/* ---------- bills ---------- */

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Orders that count: not cancelled, and not waiting for staff to confirm the table. */
const counts = (o: Order) => o.status !== 'cancelled' && !o.held;

const billOrders = (table: Table) => getDb().orders.filter((o) => o.tableId === table.id && o.billId === table.billId && counts(o));

const sum = (orders: Order[]) => round2(orders.reduce((s, o) => s + o.total, 0));

/**
 * Service charge (only when the guest chose it), then GST on the dishes and the service charge,
 * then the total rounded to the rupee. With GST-inclusive prices the GST is shown, not added.
 */
export function billTotals(subtotal: number, withService: boolean): Totals {
  const { gstRate, gstInclusive, serviceRate: rate } = getDb().restaurant;
  const serviceRate = withService ? rate : 0;
  const service = round2((subtotal * serviceRate) / 100);
  const base = subtotal + service;
  const gst = gstRate ? round2(gstInclusive ? base - base / (1 + gstRate / 100) : (base * gstRate) / 100) : 0;
  const exact = round2(gstInclusive ? base : base + gst);
  const total = Math.round(exact);
  return { subtotal, serviceRate, service, gstRate, gst, gstInclusive, roundOff: round2(total - exact), total };
}

const tableTotals = (table: Table) => billTotals(sum(billOrders(table)), Boolean(table.service));

/** One line per dish, portion and price across all the rounds of a bill. */
function slipLines(orders: Order[]): BillSlip['lines'] {
  const merged = new Map<string, BillSlip['lines'][number]>();
  for (const o of orders) {
    for (const l of o.lines) {
      const name = l.name + portionLabel(l.portion);
      const key = `${name}|${l.price}`;
      const line = merged.get(key) ?? { name, qty: 0, price: l.price, amount: 0 };
      line.qty += l.qty;
      line.amount = round2(line.amount + l.price * l.qty);
      merged.set(key, line);
    }
  }
  return [...merged.values()];
}

function slipRestaurant(): BillSlip['restaurant'] {
  const { name, address, gstin, currency } = getDb().restaurant;
  return { name, address, gstin, currency };
}

function upiLink(table: Table, total: number) {
  const { upiId, name } = getDb().restaurant;
  if (!upiId || total <= 0) return null;
  const q = new URLSearchParams({ pa: upiId, pn: name, am: total.toFixed(2), cu: 'INR', tn: `${name} ${table.name}` });
  return `upi://pay?${q.toString().replace(/\+/g, '%20')}`;
}

export function tableBill(table: Table): TableBill {
  const { restaurant } = getDb();
  const orders = billOrders(table);
  const totals = tableTotals(table);
  const total = totals.total;
  return {
    table: { name: table.name },
    restaurant: { name: restaurant.name, currency: restaurant.currency, serviceRate: restaurant.serviceRate },
    billId: table.billId,
    openedAt: table.billOpenedAt,
    orders,
    total,
    totals,
    service: Boolean(table.service),
    upiLink: upiLink(table, total),
  };
}

function openBills(): OpenBill[] {
  return getDb()
    .tables.map((t) => {
      const orders = billOrders(t);
      const totals = tableTotals(t);
      return {
        tableId: t.id,
        tableName: t.name,
        billId: t.billId,
        openedAt: orders[0]?.createdAt ?? t.billOpenedAt,
        total: totals.total,
        totals,
        service: Boolean(t.service),
        orders: orders.length,
        cooking: orders.filter((o) => ['new', 'preparing', 'ready'].includes(o.status)).length,
      };
    })
    .filter((b) => b.orders > 0);
}

const csvCell = (v: unknown) => {
  const text = String(v ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Every calendar day from one YYYY-MM-DD to another, at most 400. */
function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`) && out.length < 400; t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/** Delete a dish's own uploaded photo (both sizes). Stock photos in /dishes are never touched. */
function removeUpload(item: Item) {
  const src = item.photo?.src;
  if (!src?.startsWith('/uploads/')) return;
  const name = src.slice('/uploads/'.length);
  deleteUploads([name, thumbSrc(name)]).catch((err) => console.error('Deleting an old photo failed:', err.message));
}

export function createApi(io: Server, port: number) {
  const api = express.Router();
  const broadcastOrder = (order: Order) => {
    io.to('staff').emit('order:update', order);
    io.to(`order:${order.id}`).emit('order:update', order);
  };
  const menuChanged = () => io.emit('menu:changed');
  const billChanged = (tableId: string) => {
    io.to(`table:${tableId}`).emit('bill:changed');
    io.to('staff').emit('bills:changed');
  };
  // Waiter calls stay open until a member of staff taps Done, so a reloaded board still shows them.
  const openCalls = new Map<string, WaiterCall>();
  const pruneCalls = () => {
    for (const [id, c] of openCalls) if (Date.now() - Date.parse(c.at) > 3 * 3600_000) openCalls.delete(id);
  };

  api.use(express.json({ limit: '64kb' }));

  // ---------- guests: the table token printed in the QR is the key ----------

  api.get('/public/table/:token', (req, res) => {
    const table = tableByToken(req.params.token);
    if (!table) return bad(res, 'This QR code is no longer valid. Please ask a member of staff.', 404);
    res.json({ table: { name: table.name }, ...menuPayload() });
  });

  api.post('/public/orders', (req, res) => {
    const db = getDb();
    const { tableToken, lines, note } = req.body ?? {};
    const table = tableByToken(tableToken);
    if (!table) return bad(res, 'This table isn’t recognised. Please scan the QR code again.', 404);
    if (limited(`order:${table.id}`, 10, 5 * 60_000)) {
      return bad(res, 'Too many orders from this table. Please ask a member of staff.', 429);
    }
    if (!Array.isArray(lines) || lines.length === 0) return bad(res, 'Your order is empty.');
    if (lines.length > LIMITS.lines) return bad(res, 'That order has too many lines.');

    const merged = new Map<string, { item: Item; portion?: Portion; qty: number }>();
    for (const line of lines) {
      const qty = Number(line?.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > LIMITS.qty) return bad(res, 'Each dish can be ordered 1 to 20 times.');
      const item = db.items.find((i) => i.id === line?.itemId);
      if (!item) return bad(res, 'One of the dishes is no longer on the menu. Please refresh.', 409);
      if (!item.available) return bad(res, `${item.name} just sold out. Please remove it and try again.`, 409);
      if (line?.portion === 'half' && item.halfPrice === null) {
        return bad(res, `${item.name} no longer comes as a half portion. Please refresh.`, 409);
      }
      const portion: Portion | undefined = item.halfPrice === null ? undefined : line?.portion === 'half' ? 'half' : 'full';
      const key = `${item.id}:${portion ?? ''}`;
      const prev = merged.get(key);
      merged.set(key, { item, portion, qty: Math.min((prev?.qty ?? 0) + qty, LIMITS.qty) });
    }

    // Prices always come from the server's menu, never from the phone.
    const orderLines = [...merged.values()].map(({ item, portion, qty }) => ({
      itemId: item.id,
      name: item.name,
      price: portion === 'half' ? item.halfPrice! : item.price,
      veg: item.veg,
      qty,
      ...(portion ? { portion } : {}),
      ...(item.drink ? { drink: true } : {}),
    }));
    const now = new Date().toISOString();
    // Someone with a photo of the QR could order from anywhere. Until staff confirm the table's
    // first order, its orders wait on the kitchen board instead of going straight to the cooks.
    const held = db.restaurant.confirmFirstOrder && table.trustedBill !== table.billId;
    const order: Order = {
      id: newId(9),
      number: ++db.counter,
      tableId: table.id,
      tableName: table.name,
      billId: table.billId,
      lines: orderLines,
      note: clean(note, LIMITS.note),
      currency: db.restaurant.currency,
      total: orderLines.reduce((sum, l) => sum + l.price * l.qty, 0),
      status: 'new',
      createdAt: now,
      updatedAt: now,
      history: [{ status: 'new', at: now }],
      ...(held ? { held: true } : {}),
    };
    db.orders.push(order);
    persist();
    io.to('staff').emit('order:new', order);
    billChanged(table.id);
    res.status(201).json(order);
  });

  api.get('/public/orders/:id', (req, res) => {
    const order = getDb().orders.find((o) => o.id === req.params.id);
    const table = tableByToken(req.query.t);
    if (!order || !table || order.tableId !== table.id) return bad(res, 'Order not found.', 404);
    res.json(order);
  });

  api.post('/public/table/:token/call', (req, res) => {
    const table = tableByToken(req.params.token);
    if (!table) return bad(res, 'Table not found.', 404);
    if (limited(`call:${table.id}`, 1, 30_000)) return res.json({ ok: true, repeated: true });
    const reason: WaiterCall['reason'] = ['assist', 'bill', 'water'].includes(req.body?.reason) ? req.body.reason : 'assist';
    const call: WaiterCall = { id: newId(6), tableId: table.id, tableName: table.name, reason, at: new Date().toISOString() };
    pruneCalls();
    openCalls.set(call.id, call);
    io.to('staff').emit('waiter:call', call);
    res.json({ ok: true });
  });

  api.get('/public/table/:token/bill', (req, res) => {
    const table = tableByToken(req.params.token);
    if (!table) return bad(res, 'Table not found.', 404);
    res.json(tableBill(table));
  });

  // Service charge is the guest's choice (Indian consumer rules forbid adding it by default).
  api.post('/public/table/:token/service', (req, res) => {
    const table = tableByToken(req.params.token);
    if (!table) return bad(res, 'Table not found.', 404);
    if (!getDb().restaurant.serviceRate) return bad(res, 'There’s no service charge here.', 409);
    if (limited(`service:${table.id}`, 20, 60_000)) return bad(res, 'Please wait a moment and try again.', 429);
    table.service = req.body?.on === true;
    persist();
    billChanged(table.id);
    res.json(tableBill(table));
  });

  // The same UPI link as a QR, for paying from a second phone.
  api.get('/public/table/:token/upi.svg', async (req, res) => {
    const table = tableByToken(req.params.token);
    const link = table && upiLink(table, tableTotals(table).total);
    if (!link) return res.status(404).end();
    const svg = await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#17120d', light: '#ffffffff' } });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  });

  // QR images are addressed by table token, which only staff can list.
  api.get('/qr/:token.svg', async (req, res) => {
    const table = tableByToken(req.params.token);
    if (!table) return res.status(404).end();
    const svg = await QRCode.toString(`${publicBase(port)}/t/${table.token}`, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#17120d', light: '#ffffff00' },
    });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  });

  // ---------- staff ----------

  // Wrong PINs from all devices together. If a proxy hides real addresses (or someone fakes
  // them), the per-device limit can't stop guessing, but this cap still does. Staff who are
  // already logged in stay logged in, so it only blocks new logins for a few minutes.
  const wrongPins: number[] = [];
  const WRONG_PIN_CAP = 30;
  const WINDOW = 10 * 60_000;

  api.post('/staff/login', (req, res) => {
    const now = Date.now();
    while (wrongPins.length && now - wrongPins[0] > WINDOW) wrongPins.shift();
    if (wrongPins.length >= WRONG_PIN_CAP || limited(`login:${req.ip}`, 8, WINDOW)) {
      return bad(res, 'Too many attempts. Wait a few minutes.', 429);
    }
    const pin = String(req.body?.pin ?? '');
    const role: StaffRole | null = safeEqual(pin, STAFF_PIN) ? 'admin' : KITCHEN_PIN && safeEqual(pin, KITCHEN_PIN) ? 'kitchen' : null;
    if (!role) {
      wrongPins.push(now);
      return bad(res, 'Wrong PIN.', 401);
    }
    res.json({ token: staffToken(role), role });
  });

  api.use('/staff', requireStaff);

  api.get('/staff/bootstrap', (_req, res) => {
    const db = getDb();
    const since = Date.now() - 36 * 3600_000;
    const admin = res.locals.role === 'admin';
    pruneCalls();
    res.json({
      ...menuPayload(),
      role: res.locals.role,
      today: dayKey(new Date()),
      calls: [...openCalls.values()],
      // Table QR tokens only go to the owner; the kitchen has no use for them.
      tables: admin ? db.tables : db.tables.map(({ token: _t, ...t }) => t),
      orders: db.orders.filter(
        (o) => Date.parse(o.createdAt) > since || ['new', 'preparing', 'ready'].includes(o.status),
      ),
      publicBase: publicBase(port),
    });
  });

  api.patch('/staff/orders/:id', (req, res) => {
    const order = getDb().orders.find((o) => o.id === req.params.id);
    if (!order) return bad(res, 'Order not found.', 404);
    const status = req.body?.status as OrderStatus;
    if (!STATUSES.includes(status)) return bad(res, 'Unknown status.');
    if (order.held && status !== 'cancelled') return bad(res, `Confirm ${order.tableName} first: this order is waiting for staff.`, 409);
    const now = new Date().toISOString();
    if (status === 'cancelled') delete order.held;
    order.status = status;
    order.updatedAt = now;
    order.history.push({ status, at: now });
    persist();
    broadcastOrder(order);
    billChanged(order.tableId);
    res.json(order);
  });

  // Staff saw guests at the table: release its waiting orders to the kitchen and trust the
  // table until its bill is paid. Rejecting is cancelling the order.
  api.post('/staff/orders/:id/confirm', (req, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) return bad(res, 'Order not found.', 404);
    if (!order.held) return res.json(order); // another screen got there first
    const table = db.tables.find((t) => t.id === order.tableId);
    const now = new Date().toISOString();
    const waiting = db.orders.filter((o) => o.held && o.tableId === order.tableId && o.billId === order.billId);
    for (const o of waiting) {
      delete o.held;
      // If the bill was paid while this waited, it joins the table's new bill.
      if (table) o.billId = table.billId;
      o.updatedAt = now;
    }
    if (table) table.trustedBill = table.billId;
    persist();
    waiting.forEach(broadcastOrder);
    billChanged(order.tableId);
    res.json(order);
  });

  // Move one dish on a ticket between waiting, cooking and ready (or back, to undo a slip).
  // Starting any dish puts the order in the kitchen's Cooking column; the last dish ready
  // makes the whole order ready. The other dishes keep their own state.
  api.patch('/staff/orders/:id/lines/:n', (req, res) => {
    const order = getDb().orders.find((o) => o.id === req.params.id);
    if (!order) return bad(res, 'Order not found.', 404);
    const line = order.lines[Number(req.params.n)];
    if (!line || !/^\d+$/.test(req.params.n)) return bad(res, 'That dish isn’t on this order.', 404);
    if (order.held) return bad(res, `Confirm ${order.tableName} first: this order is waiting for staff.`, 409);
    if (!['new', 'preparing'].includes(order.status)) {
      return bad(res, `Order #${String(order.number).padStart(3, '0')} is already ${order.status === 'cancelled' ? 'cancelled' : 'done'}.`, 409);
    }
    // `done: true/false` is what the first version of the board sent; keep it working.
    const raw = req.body?.state ?? (typeof req.body?.done === 'boolean' ? (req.body.done ? 'ready' : 'queued') : undefined);
    if (!['queued', 'cooking', 'ready'].includes(raw)) return bad(res, 'Say whether the dish is queued, cooking or ready.');
    const state = raw as LineState;
    const now = new Date().toISOString();
    if (state === 'queued') delete line.cookingAt;
    if (state === 'cooking') line.cookingAt ??= now;
    if (state === 'ready') line.doneAt = now;
    else delete line.doneAt;
    const move = (status: OrderStatus) => {
      order.status = status;
      order.history.push({ status, at: now });
    };
    if (state !== 'queued' && order.status === 'new') move('preparing');
    if (order.lines.every((l) => l.doneAt)) move('ready');
    order.updatedAt = now;
    persist();
    broadcastOrder(order);
    billChanged(order.tableId);
    res.json(order);
  });

  api.post('/staff/calls/:id/done', (req, res) => {
    const call = openCalls.get(req.params.id);
    openCalls.delete(req.params.id);
    io.to('staff').emit('call:done', { id: req.params.id });
    // Let the table know someone is coming. Another screen may have answered it already.
    if (call) io.to(`table:${call.tableId}`).emit('call:ack', { reason: call.reason });
    res.json({ ok: true });
  });

  api.get('/staff/bills', (_req, res) => {
    const since = Date.now() - 36 * 3600_000;
    res.json({
      open: openBills(),
      closed: getDb().bills.filter((b) => Date.parse(b.closedAt) > since).reverse(),
      serviceRate: getDb().restaurant.serviceRate,
    });
  });

  api.post('/staff/tables/:id/service', (req, res) => {
    const table = getDb().tables.find((t) => t.id === req.params.id);
    if (!table) return bad(res, 'Table not found.', 404);
    if (!getDb().restaurant.serviceRate) return bad(res, 'Set a service charge in Settings first.', 409);
    table.service = req.body?.on === true;
    persist();
    billChanged(table.id);
    res.json({ ok: true });
  });

  // The open bill, itemised, for printing. The first print gives it its bill number.
  api.get('/staff/tables/:id/slip', (req, res) => {
    const db = getDb();
    const table = db.tables.find((t) => t.id === req.params.id);
    if (!table) return bad(res, 'Table not found.', 404);
    const orders = billOrders(table);
    if (!orders.length) return bad(res, `${table.name} has nothing on its bill.`, 409);
    if (!table.billNumber) {
      table.billNumber = ++db.billCounter;
      persist();
    }
    const slip: BillSlip = {
      number: table.billNumber,
      restaurant: slipRestaurant(),
      tableName: table.name,
      openedAt: orders[0].createdAt,
      lines: slipLines(orders),
      totals: tableTotals(table),
    };
    res.json(slip);
  });

  // A paid bill, to print again.
  api.get('/staff/bills/:id/slip', (req, res) => {
    const db = getDb();
    const bill = db.bills.find((b) => b.id === req.params.id);
    if (!bill) return bad(res, 'Bill not found.', 404);
    const orders = db.orders.filter((o) => o.billId === bill.id && o.tableId === bill.tableId && counts(o));
    const slip: BillSlip = {
      number: bill.number,
      restaurant: slipRestaurant(),
      tableName: bill.tableName,
      openedAt: bill.openedAt,
      closedAt: bill.closedAt,
      method: bill.method,
      lines: slipLines(orders),
      totals: bill.totals,
    };
    res.json(slip);
  });

  api.post('/staff/tables/:id/close', (req, res) => {
    const db = getDb();
    const table = db.tables.find((t) => t.id === req.params.id);
    if (!table) return bad(res, 'Table not found.', 404);
    const method = req.body?.method as PayMethod;
    if (!METHODS.includes(method)) return bad(res, 'Choose cash, UPI or card.');
    const orders = billOrders(table);
    if (!orders.length) return bad(res, `${table.name} has nothing to pay.`, 409);
    const now = new Date().toISOString();
    const totals = tableTotals(table);
    const bill: Bill = {
      id: table.billId,
      number: table.billNumber ?? ++db.billCounter,
      tableId: table.id,
      tableName: table.name,
      openedAt: orders[0].createdAt,
      closedAt: now,
      total: totals.total,
      totals,
      orders: orders.length,
      method,
    };
    db.bills.push(bill);
    // The next guests at this table start a fresh bill, which staff confirm again.
    table.billId = newId(6);
    table.billOpenedAt = now;
    delete table.service;
    delete table.billNumber;
    persist();
    io.to(`table:${table.id}`).emit('bill:closed', { billId: bill.id, method });
    billChanged(table.id);
    res.json(bill);
  });

  // ---------- owner only ----------

  api.get('/staff/report', requireAdmin, (req, res) => {
    const r = report(req.query.from, req.query.to);
    if (r.error !== undefined) return bad(res, r.error);
    res.json(r.report);
  });

  api.get('/staff/report.csv', requireAdmin, (req, res) => {
    const r = report(req.query.from, req.query.to);
    if (r.error !== undefined) return bad(res, r.error);
    const { from, to, orders } = r;
    const paidBy = new Map(getDb().bills.map((b) => [b.id, b.method]));
    const rows = [['Date', 'Time', 'Order', 'Table', 'Item', 'Qty', 'Price', 'Line total', 'Order status', 'Paid by']];
    for (const o of orders) {
      for (const l of o.lines) {
        rows.push([
          dayKey(o.createdAt),
          timeFormat.format(new Date(o.createdAt)),
          String(o.number),
          o.tableName,
          l.name + portionLabel(l.portion),
          String(l.qty),
          String(l.price),
          String(Math.round(l.price * l.qty * 100) / 100),
          o.status,
          paidBy.get(o.billId) ?? '',
        ]);
      }
    }
    // The byte-order mark lets Excel read ₹ and accented names correctly.
    const csv = '\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
    res
      .type('text/csv; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="vinanti-sales-${from}-to-${to}.csv"`)
      .send(csv);
  });

  // One row per paid bill with its tax split, for the accountant's GST return.
  api.get('/staff/bills.csv', requireAdmin, (req, res) => {
    const r = report(req.query.from, req.query.to);
    if (r.error !== undefined) return bad(res, r.error);
    const rows = [['Bill no.', 'Date', 'Time', 'Table', 'Orders', 'Dishes', 'Service charge', 'GST rate %', 'CGST', 'SGST', 'GST in prices', 'Round off', 'Total', 'Paid by']];
    for (const b of r.paidBills) {
      const t = b.totals;
      const cgst = round2(t.gst / 2);
      rows.push([
        b.number ? String(b.number) : '',
        dayKey(b.closedAt),
        timeFormat.format(new Date(b.closedAt)),
        b.tableName,
        String(b.orders),
        String(t.subtotal),
        String(t.service),
        String(t.gstRate),
        String(cgst),
        String(round2(t.gst - cgst)),
        t.gstInclusive ? 'yes' : 'no',
        String(t.roundOff),
        String(b.total),
        b.method,
      ]);
    }
    const csv = '\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
    res
      .type('text/csv; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="vinanti-bills-${r.from}-to-${r.to}.csv"`)
      .send(csv);
  });

  // Everything the app keeps, in one file: a copy that doesn't depend on the free database.
  api.get('/staff/backup', requireAdmin, async (_req, res) => {
    const { secret: _secret, ...data } = getDb();
    let photos: Record<string, string>;
    try {
      photos = Object.fromEntries((await listUploads()).map((u) => [u.name, u.data.toString('base64')]));
    } catch (err) {
      console.error('Reading photos for a backup failed:', (err as Error).message);
      return bad(res, 'Couldn’t read the photos for the backup. Try again in a moment.', 503);
    }
    const backup = {
      about:
        'Vinanti backup: settings, menu, tables (with their QR tokens), every order and paid bill, and uploaded dish photos (WebP, base64). Staff PINs are not included.',
      exportedAt: new Date().toISOString(),
      ...data,
      photos,
    };
    res
      .type('application/json')
      .set('Cache-Control', 'no-store')
      .set('Content-Disposition', `attachment; filename="vinanti-backup-${dayKey(new Date())}.json"`)
      .send(JSON.stringify(backup));
  });

  function report(fromQ: unknown, toQ: unknown) {
    const today = dayKey(new Date());
    const ok = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const from = ok(fromQ) ? (fromQ as string) : today;
    const to = ok(toQ) ? (toQ as string) : from;
    if (from > to) return { error: 'The start date is after the end date.', report: undefined, from, to, orders: [] as Order[], paidBills: [] as Bill[] };
    const days = daysBetween(from, to);
    const db = getDb();
    const orders = db.orders.filter((o) => {
      const d = dayKey(o.createdAt);
      return counts(o) && d >= from && d <= to;
    });
    const byDay = new Map(days.map((d) => [d, { date: d, orders: 0, revenue: 0 }]));
    const byDish = new Map<string, { name: string; qty: number; revenue: number }>();
    let items = 0;
    for (const o of orders) {
      const day = byDay.get(dayKey(o.createdAt));
      if (day) {
        day.orders += 1;
        day.revenue += o.total;
      }
      for (const l of o.lines) {
        const name = l.name + portionLabel(l.portion);
        const dish = byDish.get(name) ?? { name, qty: 0, revenue: 0 };
        dish.qty += l.qty;
        dish.revenue += l.price * l.qty;
        byDish.set(name, dish);
        items += l.qty;
      }
    }
    const revenue = sum(orders);
    const paidBills = db.bills.filter((b) => dayKey(b.closedAt) >= from && dayKey(b.closedAt) <= to);
    const add = (list: Bill[], pick: (b: Bill) => number) => round2(list.reduce((s, b) => s + pick(b), 0));
    const methods = METHODS.map((method) => {
      const bills = paidBills.filter((b) => b.method === method);
      return { method, bills: bills.length, total: add(bills, (b) => b.total) };
    });
    const result: SalesReport = {
      from,
      to,
      revenue,
      orders: orders.length,
      items,
      average: orders.length ? Math.round(revenue / orders.length) : 0,
      days: [...byDay.values()],
      best: [...byDish.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 15),
      methods,
      paid: {
        bills: paidBills.length,
        total: add(paidBills, (b) => b.total),
        gst: add(paidBills, (b) => b.totals.gst),
        service: add(paidBills, (b) => b.totals.service),
      },
    };
    return { error: undefined, report: result, from, to, orders, paidBills };
  }

  api.put('/staff/restaurant', requireAdmin, (req, res) => {
    const db = getDb();
    const body = req.body ?? {};
    const prev = db.restaurant;
    const name = clean(body.name, LIMITS.name);
    if (!name) return bad(res, 'The restaurant needs a name.');
    const upiId = clean(body.upiId, 80).replace(/\s+/g, '');
    if (upiId && !/^[\w.-]{2,}@[\w.-]{2,}$/.test(upiId)) {
      return bad(res, 'That doesn’t look like a UPI ID. It should look like name@bank.');
    }
    // Fields an older admin screen doesn't send keep their saved value.
    const percent = (v: unknown, fallback: number) => (v === undefined ? fallback : v === '' || v === null ? 0 : round2(Number(v)));
    const gstRate = percent(body.gstRate, prev.gstRate);
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 28) return bad(res, 'GST must be between 0 and 28 percent.');
    const serviceRate = percent(body.serviceRate, prev.serviceRate);
    if (!Number.isFinite(serviceRate) || serviceRate < 0 || serviceRate > 20) return bad(res, 'Service charge must be between 0 and 20 percent.');
    const gstin = String(body.gstin ?? prev.gstin).replace(/\s+/g, '').toUpperCase().slice(0, 20);
    if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
      return bad(res, 'That doesn’t look like a GSTIN. It has 15 characters, like 30ABCDE1234F1Z5.');
    }
    db.restaurant = {
      name,
      tagline: clean(body.tagline, LIMITS.desc),
      address: clean(body.address, LIMITS.desc),
      currency: clean(body.currency, 4) || prev.currency,
      upiId,
      gstRate,
      gstInclusive: body.gstInclusive === undefined ? prev.gstInclusive : body.gstInclusive === true,
      gstin,
      serviceRate,
      confirmFirstOrder: body.confirmFirstOrder === undefined ? prev.confirmFirstOrder : body.confirmFirstOrder === true,
    };
    persist();
    menuChanged();
    res.json(db.restaurant);
  });

  function readItem(body: Record<string, unknown>) {
    const name = clean(body?.name, LIMITS.name);
    const category = clean(body?.category, 40);
    const price = Number(body?.price);
    const rawHalf = body?.halfPrice;
    const halfPrice = rawHalf === null || rawHalf === undefined || rawHalf === '' ? null : Number(rawHalf);
    if (!name) return { error: 'Give the dish a name.' } as const;
    if (!category) return { error: 'Pick or type a section.' } as const;
    if (!Number.isFinite(price) || price < 0 || price > 1_000_000) return { error: 'Enter a valid price.' } as const;
    if (halfPrice !== null && (!Number.isFinite(halfPrice) || halfPrice <= 0 || halfPrice > 1_000_000)) {
      return { error: 'Enter a valid half-portion price, or leave it empty.' } as const;
    }
    return {
      value: {
        name,
        category,
        price: Math.round(price * 100) / 100,
        description: clean(body?.description, LIMITS.desc),
        veg: Boolean(body?.veg),
        spicy: Boolean(body?.spicy),
        popular: Boolean(body?.popular),
        available: body?.available !== false,
        halfPrice: halfPrice === null ? null : Math.round(halfPrice * 100) / 100,
        drink: Boolean(body?.drink),
      },
    } as const;
  }

  api.post('/staff/items', requireAdmin, (req, res) => {
    const result = readItem(req.body);
    if ('error' in result) return bad(res, result.error!);
    const item: Item = { id: newId(5), ...result.value, photo: null, stockPhoto: null };
    getDb().items.push(item);
    persist();
    menuChanged();
    res.status(201).json(item);
  });

  api.put('/staff/items/:id', requireAdmin, (req, res) => {
    const item = getDb().items.find((i) => i.id === req.params.id);
    if (!item) return bad(res, 'Dish not found.', 404);
    const result = readItem({ ...item, ...req.body });
    if ('error' in result) return bad(res, result.error!);
    Object.assign(item, result.value);
    persist();
    menuChanged();
    res.json(item);
  });

  api.delete('/staff/items/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const item = db.items.find((i) => i.id === req.params.id);
    if (!item) return bad(res, 'Dish not found.', 404);
    removeUpload(item);
    db.items = db.items.filter((i) => i !== item);
    persist();
    menuChanged();
    res.status(204).end();
  });

  // The phone or laptop sends the picked file as the raw body. sharp re-encodes it, which
  // also rejects anything that isn't really an image and strips location metadata.
  api.put(
    '/staff/items/:id/photo',
    requireAdmin,
    express.raw({ type: ['image/*', 'application/octet-stream'], limit: '12mb' }),
    async (req, res) => {
      const item = getDb().items.find((i) => i.id === req.params.id);
      if (!item) return bad(res, 'Dish not found.', 404);
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) return bad(res, 'Choose a photo to upload.');
      const file = `${item.id}-${newId(4)}.webp`;
      let large: Buffer, small: Buffer;
      try {
        const { data, info } = await sharp(req.body)
          .rotate()
          .resize(960, 960, { fit: 'cover', position: sharp.strategy.attention })
          .raw()
          .toBuffer({ resolveWithObject: true });
        const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
        // A large copy for the dish sheet and a small one for menu rows (see thumbSrc).
        large = await sharp(data, raw).webp({ quality: 80 }).toBuffer();
        small = await sharp(data, raw).resize(360, 360).webp({ quality: 74 }).toBuffer();
      } catch {
        return bad(res, 'That file isn’t a photo we can read. Try a JPG or PNG.');
      }
      try {
        await saveUpload(file, large);
        await saveUpload(thumbSrc(file), small);
      } catch (err) {
        console.error('Saving a photo failed:', (err as Error).message);
        return bad(res, 'Couldn’t save the photo. Try again in a moment.', 503);
      }
      removeUpload(item);
      item.photo = { src: `/uploads/${file}`, credit: null };
      persist();
      menuChanged();
      res.json(item);
    },
  );

  api.delete('/staff/items/:id/photo', requireAdmin, (req, res) => {
    const item = getDb().items.find((i) => i.id === req.params.id);
    if (!item) return bad(res, 'Dish not found.', 404);
    removeUpload(item);
    item.photo = item.stockPhoto;
    persist();
    menuChanged();
    res.json(item);
  });

  api.post('/staff/tables', requireAdmin, (req, res) => {
    const db = getDb();
    const name = clean(req.body?.name, 40) || `Table ${db.tables.length + 1}`;
    const table: Table = { id: newId(5), name, token: newId(9), billId: newId(6), billOpenedAt: new Date().toISOString() };
    db.tables.push(table);
    persist();
    res.status(201).json(table);
  });

  api.put('/staff/tables/:id', requireAdmin, (req, res) => {
    const table = getDb().tables.find((t) => t.id === req.params.id);
    if (!table) return bad(res, 'Table not found.', 404);
    const name = clean(req.body?.name, 40);
    if (name) table.name = name;
    // A new token makes every printed copy of the old QR stop working.
    if (req.body?.rotate) table.token = newId(9);
    persist();
    res.json(table);
  });

  api.delete('/staff/tables/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const before = db.tables.length;
    db.tables = db.tables.filter((t) => t.id !== req.params.id);
    if (db.tables.length === before) return bad(res, 'Table not found.', 404);
    persist();
    res.status(204).end();
  });

  api.use((_req, res) => bad(res, 'Not found.', 404));
  return api;
}
