import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Db, MenuPayload, Table } from '../lib/types';
import { seed } from './seed';

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const FILE = path.join(DATA_DIR, 'db.json');
const VERSION = 2;

export const newId = (bytes = 6) => crypto.randomBytes(bytes).toString('base64url');

// The custom server and Next's server bundle load this module separately; keeping the
// state on globalThis makes them share one in-memory copy instead of racing on the file.
type State = { db: Db; timer?: NodeJS.Timeout };
const g = globalThis as typeof globalThis & { __vinantiStore?: State };

function writeNow(db: Db) {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

export function getDb(): Db {
  if (g.__vinantiStore) return g.__vinantiStore.db;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  let db: Db | null = null;
  if (fs.existsSync(FILE)) {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Db;
    if (saved.version === VERSION) db = saved;
    else {
      // Older layout from before the Vinanti rebuild: keep it next to the new file rather than delete it.
      fs.renameSync(FILE, path.join(DATA_DIR, `db.v${saved.version ?? 1}.backup.json`));
    }
  }
  if (!db) {
    db = { version: VERSION, ...seed(newId) };
    writeNow(db);
  }
  g.__vinantiStore = { db };
  return db;
}

/** Debounced write; the whole file is small enough to rewrite on each change. */
export function persist() {
  const state = g.__vinantiStore;
  if (!state) return;
  clearTimeout(state.timer);
  state.timer = setTimeout(() => writeNow(state.db), 120);
}

export function flush() {
  const state = g.__vinantiStore;
  if (!state) return;
  clearTimeout(state.timer);
  writeNow(state.db);
}

export function categories(db = getDb()) {
  return [...new Set(db.items.map((i) => i.category))];
}

export function menuPayload(): MenuPayload {
  const db = getDb();
  return { restaurant: db.restaurant, categories: categories(db), items: db.items };
}

export const tableByToken = (token: unknown): Table | undefined =>
  typeof token === 'string' ? getDb().tables.find((t) => t.token === token) : undefined;
