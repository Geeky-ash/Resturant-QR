# Resturant-QR

Table-side ordering for restaurants. Every table gets its own QR code. A guest scans it, browses the menu on their phone, picks dishes, and the order lands on the kitchen board straight away, with a chime. The guest's phone then shows live progress (sent → cooking → ready → served).

No app to install, no accounts for guests.

## What's inside

| Screen | URL | Who uses it |
| --- | --- | --- |
| Menu | `/t/<table-token>` (opened by the QR) | Guests, on their phone |
| Order tracker | `/t/<table-token>/order/<id>` | Guests, opens after ordering |
| Kitchen board | `/kitchen` | Kitchen screen or tablet |
| Admin | `/admin` | Owner / manager |

**Guests** can search, filter to veg only, add dishes with a quantity stepper, leave a note for the kitchen ("no onion"), call a server or ask for the bill, and track their order live. Sold-out dishes stay visible but can't be ordered.

**Kitchen** sees tickets in three columns (New, Cooking, Ready), each with the table, items, note and how long it has been waiting (amber after 10 min, red after 20). One tap moves a ticket on. Server calls from tables show up as a banner.

**Admin** has today's orders and revenue, a menu editor (add, edit, delete, mark sold out), tables with printable QR cards (rename, add, remove, or issue a new code so old printed ones stop working), and restaurant name, tagline and currency.

## Run it

Needs Node 20 or newer.

```bash
npm install
npm run dev
```

- Open `http://localhost:5173/admin`, PIN **1234** (dev default).
- Go to **Tables & QR** and scan a code with your phone. Your phone must be on the same Wi-Fi as this computer.
- Open `http://localhost:5173/kitchen` on another screen to watch orders arrive.

### Production

```bash
npm run build
STAFF_PIN=<your pin> PUBLIC_URL=https://your-domain.com npm start
```

The server serves both the API and the built site on `PORT` (default 3000).

| Variable | Default | Purpose |
| --- | --- | --- |
| `STAFF_PIN` | `1234` | PIN for the kitchen and admin screens. **Change it.** |
| `PUBLIC_URL` | `http://<this machine's LAN IP>:<port>` | The address printed into QR codes. Set it to your real domain before printing. |
| `PORT` | `3000` | Port for the server. |
| `DATA_DIR` | `./data` | Where `db.json` is stored. Use a persistent disk when deploying. |

`npm run reset-data` wipes the saved menu, tables and orders and starts again from the sample menu.

## How it works

- **Server**: Express + Socket.IO (`server/index.js`). Data lives in one JSON file (`data/db.json`), written atomically. That is plenty for one restaurant. Swap `server/store.js` for Postgres or SQLite if you outgrow it.
- **Frontend**: React + Vite (`src/`). One stylesheet (`src/styles.css`) with design tokens at the top.
- **Realtime**: kitchen and admin join a `staff` room; each guest joins a room for their own order only.

### Security notes

- Each table's QR holds a random token, not a table number, so guests can't order for other tables by editing the URL.
- Prices and totals are always calculated on the server from the menu. Whatever the phone sends is ignored.
- Staff endpoints need the PIN. Logins are rate-limited, and so are orders and server calls per table.
- If a QR code gets copied or misused, use **New code** on that table in the admin, then reprint it.
