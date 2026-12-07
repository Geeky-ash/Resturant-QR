import os from 'node:os';
import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import QRCode from 'qrcode';
import sharp from 'sharp';
import type { Server } from 'socket.io';
import type { Item, Order, OrderStatus, WaiterCall } from '../lib/types';
import { thumbSrc } from '../lib/photo';
import { getDb, persist, newId, menuPayload, tableByToken, saveUpload, deleteUploads } from './store';

export const STAFF_PIN = String(process.env.STAFF_PIN || '1234');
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

export const staffToken = () =>
  crypto.createHmac('sha256', getDb().secret).update(`staff:${STAFF_PIN}`).digest('base64url');

function safeEqual(a: unknown, b: string) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export const isStaff = (token: unknown) => Boolean(token) && safeEqual(token, staffToken());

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
  if (!isStaff(token)) return bad(res, 'Staff login required', 401);
  next();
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

    const merged = new Map<string, number>();
    for (const line of lines) {
      const qty = Number(line?.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > LIMITS.qty) return bad(res, 'Each dish can be ordered 1 to 20 times.');
      const item = db.items.find((i) => i.id === line?.itemId);
      if (!item) return bad(res, 'One of the dishes is no longer on the menu. Please refresh.', 409);
      if (!item.available) return bad(res, `${item.name} just sold out. Please remove it and try again.`, 409);
      merged.set(item.id, Math.min((merged.get(item.id) ?? 0) + qty, LIMITS.qty));
    }

    // Prices always come from the server's menu, never from the phone.
    const orderLines = [...merged].map(([itemId, qty]) => {
      const item = db.items.find((i) => i.id === itemId)!;
      return { itemId, name: item.name, price: item.price, veg: item.veg, qty };
    });
    const now = new Date().toISOString();
    const order: Order = {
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
    const call: WaiterCall = { id: newId(6), tableName: table.name, reason, at: new Date().toISOString() };
    io.to('staff').emit('waiter:call', call);
    res.json({ ok: true });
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
    if (!safeEqual(String(req.body?.pin ?? ''), STAFF_PIN)) {
      wrongPins.push(now);
      return bad(res, 'Wrong PIN.', 401);
    }
    res.json({ token: staffToken() });
  });

  api.use('/staff', requireStaff);

  api.get('/staff/bootstrap', (_req, res) => {
    const db = getDb();
    const since = Date.now() - 36 * 3600_000;
    res.json({
      ...menuPayload(),
      tables: db.tables,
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
    const now = new Date().toISOString();
    order.status = status;
    order.updatedAt = now;
    order.history.push({ status, at: now });
    persist();
    broadcastOrder(order);
    res.json(order);
  });

  api.put('/staff/restaurant', (req, res) => {
    const db = getDb();
    const name = clean(req.body?.name, LIMITS.name);
    if (!name) return bad(res, 'The restaurant needs a name.');
    db.restaurant = {
      name,
      tagline: clean(req.body?.tagline, LIMITS.desc),
      address: clean(req.body?.address, LIMITS.desc),
      currency: clean(req.body?.currency, 4) || db.restaurant.currency,
    };
    persist();
    menuChanged();
    res.json(db.restaurant);
  });

  function readItem(body: Record<string, unknown>) {
    const name = clean(body?.name, LIMITS.name);
    const category = clean(body?.category, 40);
    const price = Number(body?.price);
    if (!name) return { error: 'Give the dish a name.' } as const;
    if (!category) return { error: 'Pick or type a section.' } as const;
    if (!Number.isFinite(price) || price < 0 || price > 1_000_000) return { error: 'Enter a valid price.' } as const;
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
    } as const;
  }

  api.post('/staff/items', (req, res) => {
    const result = readItem(req.body);
    if ('error' in result) return bad(res, result.error!);
    const item: Item = { id: newId(5), ...result.value, photo: null, stockPhoto: null };
    getDb().items.push(item);
    persist();
    menuChanged();
    res.status(201).json(item);
  });

  api.put('/staff/items/:id', (req, res) => {
    const item = getDb().items.find((i) => i.id === req.params.id);
    if (!item) return bad(res, 'Dish not found.', 404);
    const result = readItem({ ...item, ...req.body });
    if ('error' in result) return bad(res, result.error!);
    Object.assign(item, result.value);
    persist();
    menuChanged();
    res.json(item);
  });

  api.delete('/staff/items/:id', (req, res) => {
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

  api.delete('/staff/items/:id/photo', (req, res) => {
    const item = getDb().items.find((i) => i.id === req.params.id);
    if (!item) return bad(res, 'Dish not found.', 404);
    removeUpload(item);
    item.photo = item.stockPhoto;
    persist();
    menuChanged();
    res.json(item);
  });

  api.post('/staff/tables', (req, res) => {
    const db = getDb();
    const name = clean(req.body?.name, 40) || `Table ${db.tables.length + 1}`;
    const table = { id: newId(5), name, token: newId(9) };
    db.tables.push(table);
    persist();
    res.status(201).json(table);
  });

  api.put('/staff/tables/:id', (req, res) => {
    const table = getDb().tables.find((t) => t.id === req.params.id);
    if (!table) return bad(res, 'Table not found.', 404);
    const name = clean(req.body?.name, 40);
    if (name) table.name = name;
    // A new token makes every printed copy of the old QR stop working.
    if (req.body?.rotate) table.token = newId(9);
    persist();
    res.json(table);
  });

  api.delete('/staff/tables/:id', (req, res) => {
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
