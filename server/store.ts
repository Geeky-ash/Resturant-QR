import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Pool } from 'pg';
import type { Db, MenuPayload, Order, Table } from '../lib/types';
import { seed } from './seed';

// Two ways to keep data:
// - DATABASE_URL set (hosting with a throwaway disk, like Render's free plan): the menu, tables,
//   orders and uploaded photos live in Postgres. The app still works from an in-memory copy and
//   only writes what changed, so a free database that sleeps when idle is fine.
// - Otherwise: one JSON file in DATA_DIR, plus photo files in DATA_DIR/uploads.
const DATABASE_URL = process.env.DATABASE_URL?.trim() || '';
export const usingPostgres = Boolean(DATABASE_URL);

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const FILE = path.join(DATA_DIR, 'db.json');
const VERSION = 2;

export const newId = (bytes = 6) => crypto.randomBytes(bytes).toString('base64url');

/**
 * Fill in fields added after data was first saved (portions, drinks, bills, UPI, tax), so older
 * saved data keeps working. Orders placed before bills existed belong to no open bill.
 */
function normalize(db: Db): Db {
  const now = new Date().toISOString();
  const r = db.restaurant;
  r.upiId ??= '';
  r.gstRate ??= 0;
  r.gstInclusive ??= false;
  r.gstin ??= '';
  r.serviceRate ??= 0;
  r.confirmFirstOrder ??= true;
  db.bills ??= [];
  db.billCounter ??= 0;
  // Bills paid before tax and numbering existed: the total was the dishes alone.
  for (const b of db.bills) {
    b.number ??= 0;
    b.totals ??= { subtotal: b.total, serviceRate: 0, service: 0, gstRate: 0, gst: 0, gstInclusive: false, roundOff: 0, total: b.total };
  }
  for (const i of db.items) {
    i.halfPrice ??= null;
    i.drink ??= false;
  }
  for (const t of db.tables) {
    t.billId ??= newId(6);
    t.billOpenedAt ??= now;
  }
  for (const o of db.orders) o.billId ??= 'before-bills';
  return db;
}

// The custom server and Next's server bundle load this module separately; keeping the
// state on globalThis makes them share one in-memory copy.
type State = {
  db: Db;
  timer?: NodeJS.Timeout;
  pool?: Pool;
  saving?: Promise<void>;
  again?: boolean;
  /** What Postgres holds right now, to send only changes. */
  savedState?: string;
  savedOrders?: Map<string, string>;
  uploads?: Map<string, Buffer>;
};
const g = globalThis as typeof globalThis & { __vinantiStore?: State };

/* ---------- JSON file ---------- */

function writeFile(db: Db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

function loadFile(): Db {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Db;
    if (saved.version === VERSION) {
      const before = JSON.stringify(saved);
      normalize(saved);
      if (JSON.stringify(saved) !== before) writeFile(saved);
      return saved;
    }
    // Older layout from before the Vinanti rebuild: keep it next to the new file rather than delete it.
    fs.renameSync(FILE, path.join(DATA_DIR, `db.v${saved.version ?? 1}.backup.json`));
  }
  const db = normalize({ version: VERSION, ...seed(newId) });
  writeFile(db);
  return db;
}

/* ---------- Postgres ---------- */

const SCHEMA = `
  create table if not exists vinanti_state (
    id int primary key,
    data jsonb not null,
    updated_at timestamptz not null default now()
  );
  create table if not exists vinanti_orders (
    id text primary key,
    data jsonb not null,
    created_at timestamptz not null
  );
  create table if not exists vinanti_uploads (
    name text primary key,
    data bytea not null,
    created_at timestamptz not null default now()
  );`;

// pg treats sslmode=require/prefer/verify-ca as verify-full today (full certificate check) and
// warns that v9 will weaken them to libpq's meaning. Say verify-full explicitly to keep the check.
const withStrictSsl = (url: string) => url.replace(/([?&]sslmode=)(require|prefer|verify-ca)\b/, '$1verify-full');

function makePool() {
  const pool = new Pool({
    connectionString: withStrictSsl(DATABASE_URL),
    max: Number(process.env.PG_POOL_MAX) || 3,
    idleTimeoutMillis: 30_000,
    // A sleeping free database can take a few seconds to wake up.
    connectionTimeoutMillis: 20_000,
  });
  // An idle connection dropped by the database shouldn't crash the app; the next query reconnects.
  pool.on('error', (err) => console.error('Postgres connection error:', err.message));
  return pool;
}

const stateOf = (db: Db) => {
  const { orders: _orders, ...rest } = db;
  return JSON.stringify(rest);
};

async function loadPostgres(pool: Pool): Promise<State> {
  await pool.query(SCHEMA);
  const { rows } = await pool.query<{ data: Omit<Db, 'orders'> }>('select data from vinanti_state where id = 1');
  const saved = rows[0]?.data;
  let db: Db;
  if (saved && saved.version === VERSION) {
    const orders = await pool.query<{ data: Order }>('select data from vinanti_orders order by created_at, id');
    db = { ...saved, orders: orders.rows.map((r) => r.data) } as Db;
  } else {
    if (saved) console.warn(`Saved data is layout v${saved.version}; starting fresh. The old row stays in vinanti_state as id 0.`);
    if (saved) await pool.query('insert into vinanti_state (id, data) values (0, $1) on conflict (id) do update set data = excluded.data', [saved]);
    db = { version: VERSION, ...seed(newId) };
  }
  const state: State = { db, pool, savedOrders: new Map(), uploads: new Map() };
  if (saved && saved.version === VERSION) {
    // Remember what the database holds before filling in new fields, so the next save writes them.
    state.savedState = stateOf(db);
    for (const o of db.orders) state.savedOrders!.set(o.id, JSON.stringify(o));
  }
  normalize(db);
  return state;
}

async function writePostgres(state: State) {
  const { db, pool } = state;
  const nextState = stateOf(db);
  const changed = db.orders.map((o) => [o, JSON.stringify(o)] as const).filter(([o, json]) => state.savedOrders!.get(o.id) !== json);
  if (nextState === state.savedState && !changed.length) return;

  const client = await pool!.connect();
  try {
    await client.query('begin');
    if (nextState !== state.savedState) {
      await client.query(
        'insert into vinanti_state (id, data, updated_at) values (1, $1, now()) on conflict (id) do update set data = excluded.data, updated_at = now()',
        [nextState],
      );
    }
    if (changed.length) {
      await client.query(
        `insert into vinanti_orders (id, data, created_at)
         select * from unnest($1::text[], $2::jsonb[], $3::timestamptz[])
         on conflict (id) do update set data = excluded.data`,
        [changed.map(([o]) => o.id), changed.map(([, json]) => json), changed.map(([o]) => o.createdAt)],
      );
    }
    await client.query('commit');
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  state.savedState = nextState;
  for (const [o, json] of changed) state.savedOrders!.set(o.id, json);
}

/** Runs one save at a time; a change that arrives mid-save triggers another pass. */
function savePostgres(state: State): Promise<void> {
  if (state.saving) {
    state.again = true;
    return state.saving;
  }
  state.saving = (async () => {
    try {
      do {
        state.again = false;
        await writePostgres(state);
      } while (state.again);
    } catch (err) {
      console.error('Saving to Postgres failed, retrying in 5 s:', (err as Error).message);
      clearTimeout(state.timer);
      state.timer = setTimeout(() => void savePostgres(state), 5000);
    } finally {
      state.saving = undefined;
    }
  })();
  return state.saving;
}

/* ---------- Public API ---------- */

/**
 * Load the data before the server takes requests. Required with Postgres (loading is async);
 * with the JSON file it just loads early.
 */
export async function initStore(): Promise<void> {
  if (g.__vinantiStore) return;
  // Render's disk is wiped on every restart and sleep, so the JSON file would silently lose the
  // day's orders and photos. Refuse to start there without a database instead. (Render sets RENDER=true.)
  if (!usingPostgres && process.env.RENDER) {
    throw new Error(
      'DATABASE_URL is not set. On Render the disk is wiped on every restart, so the app needs a Postgres database: ' +
        'add DATABASE_URL (the Neon connection string) under the service’s Environment settings.',
    );
  }
  if (!usingPostgres) {
    g.__vinantiStore = { db: loadFile() };
    return;
  }
  const pool = makePool();
  const state = await loadPostgres(pool);
  g.__vinantiStore = state;
  // First run stores the seeded menu; an upgrade stores the newly filled-in fields.
  await savePostgres(state);
  console.log(`  Data: Postgres (${state.db.items.length} dishes, ${state.db.orders.length} orders)`);
}

export function getDb(): Db {
  if (g.__vinantiStore) return g.__vinantiStore.db;
  if (usingPostgres) throw new Error('The store is not loaded yet: call initStore() before handling requests.');
  g.__vinantiStore = { db: loadFile() };
  return g.__vinantiStore.db;
}

/** Debounced save after a change. */
export function persist() {
  const state = g.__vinantiStore;
  if (!state) return;
  clearTimeout(state.timer);
  state.timer = setTimeout(() => (state.pool ? void savePostgres(state) : writeFile(state.db)), state.pool ? 250 : 120);
}

/** Save now, e.g. before the process exits. */
export async function flush() {
  const state = g.__vinantiStore;
  if (!state) return;
  clearTimeout(state.timer);
  if (state.pool) {
    await savePostgres(state);
    await state.pool.end().catch(() => {});
  } else writeFile(state.db);
}

/* ---------- Uploaded photos ---------- */

export const UPLOAD_NAME = /^[A-Za-z0-9_-]+(\.sm)?\.webp$/;

export async function saveUpload(name: string, data: Buffer) {
  const state = g.__vinantiStore;
  if (state?.pool) {
    await state.pool.query(
      'insert into vinanti_uploads (name, data) values ($1, $2) on conflict (name) do update set data = excluded.data',
      [name, data],
    );
    state.uploads!.set(name, data);
  } else {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(UPLOAD_DIR, name), data);
  }
}

export async function readUpload(name: string): Promise<Buffer | null> {
  if (!UPLOAD_NAME.test(name)) return null;
  const state = g.__vinantiStore;
  if (state?.pool) {
    const cached = state.uploads!.get(name);
    if (cached) return cached;
    const { rows } = await state.pool.query<{ data: Buffer }>('select data from vinanti_uploads where name = $1', [name]);
    if (!rows[0]) return null;
    state.uploads!.set(name, rows[0].data);
    return rows[0].data;
  }
  return fs.promises.readFile(path.join(UPLOAD_DIR, name)).catch(() => null);
}

export async function deleteUploads(names: string[]) {
  const valid = names.filter((n) => UPLOAD_NAME.test(n));
  if (!valid.length) return;
  const state = g.__vinantiStore;
  if (state?.pool) {
    for (const n of valid) state.uploads!.delete(n);
    await state.pool.query('delete from vinanti_uploads where name = any($1::text[])', [valid]);
  } else {
    await Promise.all(valid.map((n) => fs.promises.rm(path.join(UPLOAD_DIR, n), { force: true })));
  }
}

/** Every uploaded photo, for the backup download. */
export async function listUploads(): Promise<{ name: string; data: Buffer }[]> {
  const state = g.__vinantiStore;
  if (state?.pool) {
    const { rows } = await state.pool.query<{ name: string; data: Buffer }>('select name, data from vinanti_uploads order by name');
    return rows;
  }
  const names = (await fs.promises.readdir(UPLOAD_DIR).catch(() => [] as string[])).filter((n) => UPLOAD_NAME.test(n)).sort();
  return Promise.all(names.map(async (name) => ({ name, data: await fs.promises.readFile(path.join(UPLOAD_DIR, name)) })));
}

/* ---------- Helpers ---------- */

export function categories(db = getDb()) {
  return [...new Set(db.items.map((i) => i.category))];
}

export function menuPayload(): MenuPayload {
  const db = getDb();
  return { restaurant: db.restaurant, categories: categories(db), items: db.items };
}

export const tableByToken = (token: unknown): Table | undefined =>
  typeof token === 'string' ? getDb().tables.find((t) => t.token === token) : undefined;
