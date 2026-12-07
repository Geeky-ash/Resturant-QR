import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { load, persist, flush, newId } from './store.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// `npm run dev` serves the UI from Vite on 5173 (proxying to the API on 3000), so QR codes point at 5173.
const IS_DEV = process.env.npm_lifecycle_event === 'dev';
const PORT = IS_DEV ? 3000 : Number(process.env.PORT) || 3000;
const STAFF_PIN = String(process.env.STAFF_PIN || '1234');
const UI_PORT = IS_DEV ? 5173 : PORT;

const STATUSES = ['new', 'preparing', 'ready', 'served', 'cancelled'];
const LIMITS = { lines: 40, qty: 20, note: 280, name: 80, desc: 200 };

const db = load();
const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// ---------- helpers ----------

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return 'localhost';
}

const publicBase = () => (process.env.PUBLIC_URL || `http://${lanAddress()}:${UI_PORT}`).replace(/\/+$/, '');

const staffToken = () =>
  crypto.createHmac('sha256', db.secret).update(`staff:${STAFF_PIN}`).digest('base64url');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const isStaff = (token) => Boolean(token) && safeEqual(token, staffToken());

function requireStaff(req, res, next) {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!isStaff(token)) return res.status(401).json({ error: 'Staff login required' });
  next();
}

const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const tableByToken = (token) => db.tables.find((t) => t.token === token);

function categories() {
  return [...new Set(db.items.map((i) => i.category))];
}

function menuPayload() {
  return { restaurant: db.restaurant, categories: categories(), items: db.items };
}

function bad(res, message, code = 400) {
  return res.status(code).json({ error: message });
}

// Very small fixed-window limiter, keyed by whatever the caller passes.
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || now - entry.start > windowMs) {
    hits.set(key, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

function broadcastOrder(order) {
  io.to('staff').emit('order:update', order);
  io.to(`order:${order.id}`).emit('order:update', order);
}

const menuChanged = () => io.emit('menu:changed');

// ---------- customer API (no login; the table token in the QR is the key) ----------

app.get('/api/public/table/:token', (req, res) => {
  const table = tableByToken(req.params.token);
  if (!table) return bad(res, 'This QR code is no longer valid. Please ask a staff member.', 404);
  res.json({ table: { name: table.name }, ...menuPayload() });
});

app.post('/api/public/orders', (req, res) => {
  const { tableToken, lines, note } = req.body ?? {};
  const table = tableByToken(tableToken);
  if (!table) return bad(res, 'This table is not recognised. Please rescan the QR code.', 404);
  if (limited(`order:${table.id}`, 10, 5 * 60_000)) {
    return bad(res, 'Too many orders from this table. Please ask a staff member.', 429);
  }
  if (!Array.isArray(lines) || lines.length === 0) return bad(res, 'Your order is empty.');
  if (lines.length > LIMITS.lines) return bad(res, 'That order has too many lines.');

  const merged = new Map();
  for (const line of lines) {
    const qty = Number(line?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > LIMITS.qty) return bad(res, 'Each dish can be ordered 1 to 20 times.');
    const item = db.items.find((i) => i.id === line?.itemId);
    if (!item) return bad(res, 'One of the dishes is no longer on the menu. Please refresh.', 409);
    if (!item.available) return bad(res, `${item.name} just sold out. Please remove it and try again.`, 409);
    merged.set(item.id, Math.min((merged.get(item.id) ?? 0) + qty, LIMITS.qty));
  }

  // Prices come from the server's menu, never from the phone.
  const orderLines = [...merged].map(([itemId, qty]) => {
    const item = db.items.find((i) => i.id === itemId);
    return { itemId, name: item.name, price: item.price, veg: item.veg, qty };
  });
  const now = new Date().toISOString();
  const order = {
    id: newId(9),
    number: ++db.counter,
    tableId: table.id,
    tableName: table.name,
    lines: orderLines,
    note: clean(note, LIMITS.note),
    currency: db.restaurant.currency,
    total: orderLines.reduce((sum, l) => sum + l.price * l.qty, 0),
    status: 'new',
    createdAt: now,
    updatedAt: now,
    history: [{ status: 'new', at: now }],
  };
  db.orders.push(order);
  persist();
  io.to('staff').emit('order:new', order);
  res.status(201).json(order);
});

app.get('/api/public/orders/:id', (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  const table = tableByToken(req.query.t);
  if (!order || !table || order.tableId !== table.id) return bad(res, 'Order not found.', 404);
  res.json(order);
});

app.post('/api/public/table/:token/call', (req, res) => {
  const table = tableByToken(req.params.token);
  if (!table) return bad(res, 'Table not found.', 404);
  if (limited(`call:${table.id}`, 1, 30_000)) return res.json({ ok: true, repeated: true });
  const reason = ['assist', 'bill', 'water'].includes(req.body?.reason) ? req.body.reason : 'assist';
  io.to('staff').emit('waiter:call', { id: newId(6), tableName: table.name, reason, at: new Date().toISOString() });
  res.json({ ok: true });
});

// QR images are addressed by table token, which only staff can list.
app.get('/api/qr/:token.svg', async (req, res) => {
  const table = tableByToken(req.params.token);
  if (!table) return res.status(404).end();
  const svg = await QRCode.toString(`${publicBase()}/t/${table.token}`, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#1c1a17', light: '#ffffff00' },
  });
  res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
});

// ---------- staff API ----------

app.post('/api/staff/login', (req, res) => {
  if (limited(`login:${req.ip}`, 8, 10 * 60_000)) return bad(res, 'Too many attempts. Wait a few minutes.', 429);
  if (!safeEqual(String(req.body?.pin ?? ''), STAFF_PIN)) return bad(res, 'Wrong PIN.', 401);
  res.json({ token: staffToken() });
});

app.use('/api/staff', requireStaff);

app.get('/api/staff/bootstrap', (_req, res) => {
  const since = Date.now() - 36 * 3600_000;
  res.json({
    ...menuPayload(),
    tables: db.tables,
    orders: db.orders.filter((o) => Date.parse(o.createdAt) > since || ['new', 'preparing', 'ready'].includes(o.status)),
    publicBase: publicBase(),
  });
});

app.patch('/api/staff/orders/:id', (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return bad(res, 'Order not found.', 404);
  const { status } = req.body ?? {};
  if (!STATUSES.includes(status)) return bad(res, 'Unknown status.');
  const now = new Date().toISOString();
  order.status = status;
  order.updatedAt = now;
  order.history.push({ status, at: now });
  persist();
  broadcastOrder(order);
  res.json(order);
});

app.put('/api/staff/restaurant', (req, res) => {
  const name = clean(req.body?.name, LIMITS.name);
  if (!name) return bad(res, 'The restaurant needs a name.');
  db.restaurant = {
    ...db.restaurant,
    name,
    tagline: clean(req.body?.tagline, LIMITS.desc),
    currency: clean(req.body?.currency, 4) || db.restaurant.currency,
  };
  persist();
  menuChanged();
  res.json(db.restaurant);
});

function readItem(body) {
  const name = clean(body?.name, LIMITS.name);
  const category = clean(body?.category, 40);
  const price = Number(body?.price);
  if (!name) return { error: 'Give the dish a name.' };
  if (!category) return { error: 'Pick or type a category.' };
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000) return { error: 'Enter a valid price.' };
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
    },
  };
}

app.post('/api/staff/items', (req, res) => {
  const { error, value } = readItem(req.body);
  if (error) return bad(res, error);
  const item = { id: newId(5), ...value };
  db.items.push(item);
  persist();
  menuChanged();
  res.status(201).json(item);
});

app.put('/api/staff/items/:id', (req, res) => {
  const item = db.items.find((i) => i.id === req.params.id);
  if (!item) return bad(res, 'Dish not found.', 404);
  const { error, value } = readItem({ ...item, ...req.body });
  if (error) return bad(res, error);
  Object.assign(item, value);
  persist();
  menuChanged();
  res.json(item);
});

app.delete('/api/staff/items/:id', (req, res) => {
  const before = db.items.length;
  db.items = db.items.filter((i) => i.id !== req.params.id);
  if (db.items.length === before) return bad(res, 'Dish not found.', 404);
  persist();
  menuChanged();
  res.status(204).end();
});

app.post('/api/staff/tables', (req, res) => {
  const name = clean(req.body?.name, 40) || `Table ${db.tables.length + 1}`;
  const table = { id: newId(5), name, token: newId(9) };
  db.tables.push(table);
  persist();
  res.status(201).json(table);
});

app.put('/api/staff/tables/:id', (req, res) => {
  const table = db.tables.find((t) => t.id === req.params.id);
  if (!table) return bad(res, 'Table not found.', 404);
  const name = clean(req.body?.name, 40);
  if (name) table.name = name;
  // A new token makes every printed copy of the old QR stop working.
  if (req.body?.rotate) table.token = newId(9);
  persist();
  res.json(table);
});

app.delete('/api/staff/tables/:id', (req, res) => {
  const before = db.tables.length;
  db.tables = db.tables.filter((t) => t.id !== req.params.id);
  if (db.tables.length === before) return bad(res, 'Table not found.', 404);
  persist();
  res.status(204).end();
});

app.use('/api', (_req, res) => bad(res, 'Not found.', 404));

// ---------- realtime ----------

io.on('connection', (socket) => {
  if (isStaff(socket.handshake.auth?.token)) socket.join('staff');

  socket.on('track', ({ orderId, tableToken } = {}) => {
    const order = db.orders.find((o) => o.id === orderId);
    const table = tableByToken(tableToken);
    if (order && table && order.tableId === table.id) socket.join(`order:${order.id}`);
  });
});

// ---------- built UI ----------

const dist = path.join(root, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  const base = publicBase();
  console.log(`\n  Resturant QR API on http://localhost:${PORT}`);
  console.log(`  Admin     ${base}/admin   (PIN ${process.env.STAFF_PIN ? 'from STAFF_PIN' : '1234 — set STAFF_PIN in production'})`);
  console.log(`  Kitchen   ${base}/kitchen`);
  console.log(`  QR codes point at ${base}/t/<table>\n`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    flush();
    process.exit(0);
  });
}
