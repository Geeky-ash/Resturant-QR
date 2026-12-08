# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Guests** at Vinanti Restaurant & Bar, Panjim (Goa). They scan the QR code on their table with their own phone, with no app and no login. Lunch and dinner matter equally, so the menu is read both in daylight and in dim bar lighting.
- **Kitchen staff** keep `/kitchen` open on a tablet or laptop. New tickets and guest calls arrive live, and staff move tickets from new → cooking → ready → served.
- **The owner or manager** uses `/admin` to edit the menu, prices and availability, upload dish photos, add tables and print their QR codes, and see today's orders.

## Product Purpose

Let a guest browse the full menu (119 dishes in 8 sections, most with photos), order from the table, call staff, ask for water or the bill, and follow the order live. The order goes straight to the kitchen board without a waiter writing it down. Success means guests order without help and the kitchen never misses a ticket.

## Positioning

Every table has its own QR token, so an order arrives already tagged with its table. Prices come from the server, never from the phone. The whole system runs for ₹0 a month on free hosting.

## Operating Context

- Guests are seated at a table, using one hand on a phone, often in conversation, sometimes in low light.
- They pay at the table when they're done; there is no online payment.
- The kitchen board must stay readable from a distance during a rush, and a chime announces new tickets.
- Hosting is Render's free plan: after 15 idle minutes the first visit can take about 50 seconds to wake the server.

## Capabilities and Constraints

- **Stack:** Next.js 16 + TypeScript behind a custom Express + Socket.IO server. Data lives in Neon Postgres in production and in a JSON file locally.
- **Live updates:** `order:new`, `order:update`, `waiter:call` and `menu:changed`.
- **Guest actions:** search, veg-only filter, section navigation, dish detail, cart with a kitchen note, place order, order tracker, call staff, request bill, request water.
- **Indian diners expect veg and non-veg marks.** The green-square and red-triangle marks must stay on every dish.
- **Prices are in ₹ and include taxes.**
- **$0 constraint:** no paid services, fonts or assets. The owner is a student with no card.
- **Fonts must be openly licensed.** The Runiga font the owner likes is licensed for personal use only, so it must not ship or be committed. Use an openly licensed face with a similar character instead.

## Brand Commitments

- **Name:** "Vinanti". Tagline: "Restaurant & Bar · Punjabi, Mughlai & Chinese". Address: La Capital Hotel, 1st floor, opposite the Ferry Point, M G Road, Panjim.
- **Owner's direction (binding):** elegant, with good scroll effects and animation, and refined display type in the spirit of Runiga. Runiga is a stylish ligature serif with high contrast, curling terminals and swash ligatures. The reference is for type character only.
- **Scope (binding):** the redesign covers every page — guest menu, order tracker, kitchen and admin.

## Evidence on Hand

- **Menu:** dishes and prices in `server/seed.ts`, sourced from the restaurant's public menu listing.
- **Photos:**
  - Dish photos are openly licensed Wikimedia Commons stock in `public/dishes/`, with credits in `public/dishes/credits.json` and the `/credits` page.
  - Many dishes share a representative photo until the restaurant uploads its own.
- **Missing assets:** no logo file and no photos of the restaurant itself.
- **No claims:** no testimonials, ratings, awards or press. Do not invent any.

## Product Principles

1. Ordering from the table must work in seconds, one-handed, in any light.
2. Elegance serves appetite: the food photos and dish names lead, and decoration never slows choosing.
3. Staff screens favour speed and legibility over flourish.
4. Never claim what is not true: photos are marked representative, and there are no invented reviews.
5. Everything stays free to run.

## Accessibility & Inclusion

- Text must stay readable in bright daylight and in dim light.
- Touch targets must work for one-handed use on a phone.
- Motion must respect reduced-motion settings.
- Veg and non-veg must be shown by shape as well as colour.
