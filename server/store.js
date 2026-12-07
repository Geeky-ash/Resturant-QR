import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { seed } from './seed.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data');
const FILE = path.join(DATA_DIR, 'db.json');

export const newId = (bytes = 6) => crypto.randomBytes(bytes).toString('base64url');

let db;
let timer;

export function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } else {
    db = seed(newId);
    writeNow();
  }
  return db;
}

function writeNow() {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

/** Debounced write; the whole db is small enough to rewrite on each change. */
export function persist() {
  clearTimeout(timer);
  timer = setTimeout(writeNow, 120);
}

export function flush() {
  clearTimeout(timer);
  if (db) writeNow();
}

export function resetData() {
  if (fs.existsSync(FILE)) fs.rmSync(FILE);
}
