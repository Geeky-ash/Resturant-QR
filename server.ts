// One process serves everything: the Next.js app, the JSON API, uploaded photos and the
// Socket.IO channel that pushes new orders to the kitchen and status changes to guests.
import './server/env'; // must stay first
import http from 'node:http';
import express from 'express';
import next from 'next';
import { Server } from 'socket.io';
import { createApi, isStaff, publicBase, STAFF_PIN, KITCHEN_PIN } from './server/api';
import { initStore, getDb, flush, tableByToken, readUpload, usingPostgres } from './server/store';

const dev = process.env.npm_lifecycle_event === 'dev';
const port = Number(process.env.PORT) || 3000;
// On a server behind Caddy or nginx set HOST=127.0.0.1 so only the proxy can reach the app.
const host = process.env.HOST || '0.0.0.0';

// Which proxies to believe about the visitor's address (X-Forwarded-For), so the login rate
// limit counts each device instead of the proxy. "loopback" fits Caddy on the same machine;
// on Render set TRUST_PROXY to the number of proxy hops in front of the app.
function trustProxy(): string | number | boolean {
  const v = (process.env.TRUST_PROXY || 'loopback').trim();
  if (/^\d+$/.test(v)) return Number(v);
  if (v === 'true' || v === 'false') return v === 'true';
  return v;
}

async function main() {
  await initStore(); // load or seed the menu before the first request
  const nextApp = next({ dev, hostname: 'localhost', port });
  const handle = nextApp.getRequestHandler();
  await nextApp.prepare();
  getDb();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy());
  const server = http.createServer(app);
  // Leave upgrade requests that aren't ours (Next's dev reload socket) alone.
  const io = new Server(server, { destroyUpgrade: false });

  app.use('/api', createApi(io, port));
  // Uploaded dish photos. Names are random and never reused, so browsers may cache them for good.
  app.get('/uploads/:name', async (req, res) => {
    try {
      const data = await readUpload(req.params.name);
      if (!data) return res.status(404).end();
      res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' }).send(data);
    } catch (err) {
      console.error('Reading a photo failed:', (err as Error).message);
      res.status(503).end();
    }
  });
  app.use((req, res) => handle(req, res));

  io.on('connection', (socket) => {
    if (isStaff(socket.handshake.auth?.token)) socket.join('staff');
    socket.on('track', ({ orderId, tableToken } = {}) => {
      const order = getDb().orders.find((o) => o.id === orderId);
      const table = tableByToken(tableToken);
      if (order && table && order.tableId === table.id) socket.join(`order:${order.id}`);
    });
    // A guest's phone hears about its own table only: the bill, and staff answering a call.
    socket.on('table', ({ tableToken } = {}) => {
      const table = tableByToken(tableToken);
      if (table) socket.join(`table:${table.id}`);
    });
  });

  server.listen(port, host, () => {
    const base = publicBase(port);
    const pin = process.env.STAFF_PIN ? 'from STAFF_PIN' : `${STAFF_PIN}, set STAFF_PIN before going live`;
    console.log(`\n  Vinanti ordering ${dev ? '(dev)' : ''} on http://localhost:${port}`);
    console.log(`  Admin     ${base}/admin   (PIN ${pin})`);
    console.log(`  Kitchen   ${base}/kitchen   (${KITCHEN_PIN ? 'its own PIN from KITCHEN_PIN' : 'owner PIN; set KITCHEN_PIN for a kitchen-only PIN'})`);
    console.log(`  QR codes point at ${base}/t/<table>`);
    console.log(`  Data      ${usingPostgres ? 'Postgres (DATABASE_URL)' : 'JSON file in DATA_DIR'}\n`);
  });

  let stopping = false;
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => {
      if (stopping) return;
      stopping = true;
      // Save anything pending, but don't hang if the database is unreachable.
      const timeout = setTimeout(() => process.exit(1), 10_000);
      flush()
        .catch((err) => console.error('Final save failed:', err.message))
        .finally(() => {
          clearTimeout(timeout);
          process.exit(0);
        });
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
