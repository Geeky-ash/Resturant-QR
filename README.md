# Resturant-QR · Vinanti

Table-side ordering for **Vinanti Restaurant & Bar** (La Capital Hotel, opposite the Ferry Point, Panjim). Every table gets its own QR code. A guest scans it, browses the full menu with dish photos on their phone, and the order lands on the kitchen board straight away, with a chime. The guest's phone then shows live progress (sent → cooking → ready → served).

No app to install, no accounts for guests.

The menu (119 dishes in 8 sections, with prices) comes from the restaurant's public Justdial listing. Change anything from the admin screen.

## What's inside

| Screen | URL | Who uses it |
| --- | --- | --- |
| Menu | `/t/<table-token>` (opened by the QR) | Guests, on their phone |
| Order tracker | `/t/<table-token>/order/<id>` | Guests, opens after ordering |
| Kitchen board | `/kitchen` | Kitchen screen or tablet |
| Admin | `/admin` | Owner / manager |
| Photo credits | `/credits` | Linked from the menu footer |

**Guests** see a photo for each dish, can open any dish for a larger photo, search, filter to veg only, jump between sections, add dishes with a quantity stepper, leave a note for the kitchen ("no onion"), call a server or ask for the bill, and track their order live. Sold-out dishes stay visible but can't be ordered. Dishes the admin marks as popular appear in a "House favourites" row at the top.

**Kitchen** sees tickets in three columns (New, Cooking, Ready), each with the table, items, note and how long it has been waiting (amber after 10 min, red after 20). One tap moves a ticket on. Server calls from tables show up as a banner.

**Admin** has today's orders and revenue, a menu editor (add, edit, delete, mark sold out or a house favourite, **upload a dish photo**), tables with printable QR cards (rename, add, remove, or issue a new code so old printed ones stop working), and the restaurant's name, tagline, address and currency.

## Dish photos

The menu starts with representative photos from Wikimedia Commons under Creative Commons licenses (`public/dishes/`, credits in `public/dishes/credits.json` and on `/credits`). Similar dishes share a photo. They show what kind of dish it is, not Vinanti's own plating.

To use the restaurant's own photos, open a dish in **Admin → Menu** and upload a picture. It's straightened, cropped to a square and saved as WebP in `DATA_DIR/uploads`. **Use stock photo** puts the representative photo back.

## Run it

Needs Node 20.9 or newer.

```bash
npm install
npm run dev
```

- Open `http://localhost:3000/admin`, PIN **1234** (dev default).
- Go to **Tables & QR** and scan a code with your phone. Your phone must be on the same Wi-Fi as this computer.
- Open `http://localhost:3000/kitchen` on another screen to watch orders arrive.

### Production

**Free hosting:** [deploy/ORACLE.md](deploy/ORACLE.md) walks through putting it online for ₹0 on an Oracle Cloud Always Free server with a DuckDNS address and HTTPS. `deploy/setup.sh` does the server setup and `deploy/update.sh` installs new versions.

To run it on any other server:

```bash
npm run build
STAFF_PIN=<your pin> PUBLIC_URL=https://your-domain.com npm start
```

One Node process serves the pages, the API, uploads and the live updates on `PORT` (default 3000). It needs a long-running server with a persistent disk (Railway, Render, Fly.io or a VPS), not a serverless host.

| Variable | Default | Purpose |
| --- | --- | --- |
| `STAFF_PIN` | `1234` | PIN for the kitchen and admin screens. **Change it.** |
| `PUBLIC_URL` | `http://<this machine's LAN IP>:<port>` | The address printed into QR codes. Set it to your real domain before printing. |
| `PORT` | `3000` | Port for the server. |
| `HOST` | `0.0.0.0` | Address to listen on. Use `127.0.0.1` behind a reverse proxy on the same machine. |
| `DATA_DIR` | `./data` | Where `db.json` and uploaded photos are stored. Use a persistent disk when deploying. |

`npm run reset-data` moves the saved menu, tables and orders to a backup file and starts again from the Vinanti menu on the next start. `npm run typecheck` checks the TypeScript.

## How it works

- **Stack**: Next.js (app router) + TypeScript + React, run by a small custom server (`server.ts`) that also mounts Express for `/api` and `/uploads` and Socket.IO for live updates.
- **Data**: one JSON file (`data/db.json`), written atomically (`server/store.ts`). That's plenty for one restaurant. Swap the store for Postgres or SQLite if you outgrow it. The first menu comes from `server/seed.ts`.
- **Pages**: the guest menu and order tracker are rendered on the server, so they show up fast on a phone, then connect for live updates. Kitchen and admin are client pages behind the PIN.
- **Realtime**: kitchen and admin join a `staff` room. Each guest joins a room for their own order only.
- **Styles**: one stylesheet (`app/globals.css`). The guest and kitchen screens are dark, admin is light. Fonts are Gloock and Figtree, bundled with the app.

### Security notes

- Each table's QR holds a random token, not a table number, so guests can't order for other tables by editing the URL.
- Prices and totals are always calculated on the server from the menu. Whatever the phone sends is ignored.
- Staff endpoints need the PIN. Logins are rate-limited, and so are orders and server calls per table.
- Uploaded photos are re-encoded on the server, which removes anything other than the image (including location data).
- If a QR code gets copied or misused, use **New code** on that table in the admin, then reprint it.
