import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './store';

const file = path.join(DATA_DIR, 'db.json');
if (fs.existsSync(file)) {
  const backup = path.join(DATA_DIR, `db.${Date.now()}.backup.json`);
  fs.renameSync(file, backup);
  console.log(`Moved the saved menu, tables and orders to ${backup}.`);
}
console.log('The Vinanti sample menu and fresh tables are created on the next start.');
