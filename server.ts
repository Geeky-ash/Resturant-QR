// One process serves everything: the Next.js app, the JSON API, uploaded photos and the
// Socket.IO channel that pushes new orders to the kitchen and status changes to guests.
import http from 'node:http';
import express from 'express';
import next from 'next';
import { Server } from 'socket.io';
import { createApi, isStaff, publicBase, STAFF_PIN } from './server/api';
import { getDb, flush, tableByToken, UPLOAD_DIR } from './server/store';

const dev = process.env.npm_lifecycle_event === 'dev';
const port = Number(process.env.PORT) || 3000;
// On a server behind Caddy or nginx set HOST=127.0.0.1 so only the proxy can reach the app.
const host = process.env.HOST || '0.0.0.0';

async function main() {
  const nextApp = next({ dev, hostname: 'localhost', port });
  const handle = nextApp.getRequestHandler();
  await nextApp.prepare();
  getDb(); // load or seed before the first request

  const app = express();
  app.disable('x-powered-by');
  // Behind a reverse proxy on the same machine, take the guest's address from X-Forwarded-For,
  // so the login rate limit counts each device separately instead of lumping everyone together.
  app.set('trust proxy', 'loopback');
  const server = http.createServer(app);
  // Leave upgrade requests that aren't ours (Next's dev reload socket) alone.
  const io = new Server(server, { destroyUpgrade: false });

  app.use('/api', createApi(io, port));
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', fallthrough: false }));
  app.use((req, res) => handle(req, res));

  io.on('connection', (socket) => {
    if (isStaff(socket.handshake.auth?.token)) socket.join('staff');
    socket.on('track', ({ orderId, tableToken } = {}) => {
      const order = getDb().orders.find((o) => o.id === orderId);
      const table = tableByToken(tableToken);
      if (order && table && order.tableId === table.id) socket.join(`order:${order.id}`);
    });
  });

  server.listen(port, host, () => {
    const base = publicBase(port);
    const pin = process.env.STAFF_PIN ? 'from STAFF_PIN' : `${STAFF_PIN}, set STAFF_PIN before going live`;
    console.log(`\n  Vinanti ordering ${dev ? '(dev)' : ''} on http://localhost:${port}`);
    console.log(`  Admin     ${base}/admin   (PIN ${pin})`);
    console.log(`  Kitchen   ${base}/kitchen`);
    console.log(`  QR codes point at ${base}/t/<table>\n`);
  });

  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => {
      flush();
      process.exit(0);
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
