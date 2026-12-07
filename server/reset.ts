import './env'; // must stay first
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, usingPostgres } from './store';

if (usingPostgres) {
  console.log('DATABASE_URL is set, so the data lives in Postgres and this script leaves it alone.');
  console.log('To start over there, delete the rows of vinanti_state, vinanti_orders and vinanti_uploads');
  console.log('(for example in the Neon SQL editor), then restart the app.');
  process.exit(0);
}

const file = path.join(DATA_DIR, 'db.json');
if (fs.existsSync(file)) {
  const backup = path.join(DATA_DIR, `db.${Date.now()}.backup.json`);
  fs.renameSync(file, backup);
  console.log(`Moved the saved menu, tables and orders to ${backup}.`);
}
console.log('The Vinanti sample menu and fresh tables are created on the next start.');
