# Put Vinanti online for free (Render + Neon), no card needed

This puts the app online for ₹0, with nothing to install and no card:

- **Render** (free web service) runs the app and gives it an address like `https://resturant-qr.onrender.com`, with HTTPS.
- **Neon** (free Postgres database) keeps the menu, tables, orders and uploaded photos. Render's free plan wipes its own disk every time the app restarts or sleeps, so the data can't live there.

**Time:** about 20 minutes. **You need:** your GitHub account (the code is already there).

Both sites change their screens now and then, so button names may differ slightly. Look for the closest match.

### Know this first: the free app sleeps

- **When it sleeps:** after **15 minutes with no visitors**, Render puts the app to sleep. The next visitor waits **about a minute** while it wakes up. After that it's fast again.
- **How to keep it awake:** **keep the kitchen board (`/kitchen`) open on the kitchen tablet or a PC during opening hours.** It holds a live connection, which keeps the app awake. Open it a few minutes before opening so it's awake when the first guest scans.
- **Overnight:** it will sleep when nobody is using it. That's fine, and nothing is lost.
- **Hours:** Render gives **750 free hours a month**, enough to run around the clock.

---

## Step 1. Create the free database (Neon)

1. Go to **https://neon.com** and click **Sign up**. Choose **Continue with GitHub** (or Google). No card is asked for.
2. Neon asks you to create a project:
   - **Project name:** `Resturant-QR` (any name works)
   - **Postgres version:** leave the default.
   - **Cloud provider / Region:** **AWS**, **Asia Pacific (Singapore)**. It's the closest to India and next to the Render server.
   - Click **Create project**.
3. On the project dashboard, click **Connect** (or **Connection string**).
4. Copy the connection string. It looks like this:

   ```
   postgresql://neondb_owner:AbC123xyz@ep-cool-name-123456-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```

   Keep it somewhere private for Step 3. **It includes the database password**, so don't share it or put it in GitHub.

The app creates its own tables the first time it starts, so there's nothing else to do in Neon.

## Step 2. Create the Render account

1. Go to **https://render.com** and click **Get Started** (or **Sign up**).
2. Choose **GitHub** and allow Render to sign you in.
3. If Render asks which repositories it may see, allow **Geeky-ash/Resturant-QR** (either "All repositories" or select just that one).

> **If Render asks for a card:** Render says free web services don't need one, but it sometimes asks as an extra check on new accounts. If you can't get past that screen, stop here and tell me. We'll pick another option.

## Step 3. Deploy the app with the Blueprint

The repo has a `render.yaml` file that tells Render how to build and run the app, so it's mostly clicking.

1. In the Render dashboard, click **New +**, then **Blueprint**.
2. Pick the **Resturant-QR** repository and click **Connect**.
3. **Blueprint Name:** `Resturant QR` (any name works). Branch: `main`.
4. Render reads `render.yaml` and shows one web service called **resturant-qr** on the **Free** plan. It asks for two values:
   - **DATABASE_URL:** paste the Neon connection string from Step 1.
   - **STAFF_PIN:** choose the PIN for the kitchen and admin screens.
     - Use **6 or more digits**. Not 1234, and not a birthday.
     - Write it down. The staff will type it on each device once.
5. Click **Apply** (or **Deploy Blueprint**).
6. Click the **resturant-qr** service and open **Logs**. The first build takes **about 5–10 minutes**. It's ready when you see:

   ```
   Data: Postgres (119 dishes, 0 orders)
   ...
   Vinanti ordering  on http://localhost:10000
   ```

   and the top of the page says **Live**.
7. At the top of the service page, copy its address, like **`https://resturant-qr.onrender.com`** (yours may have extra letters if the name was taken).

The QR codes automatically use this address. Render tells the app its own address, so you don't need to set it.

## Step 4. Check it and print the QR codes

1. Open **`https://<your-address>/admin`** and enter your PIN.
2. Go to **Tables & QR**. Rename or add tables to match the restaurant, then click **Print** to print the QR cards.
3. Scan one QR with your phone **on mobile data, not Wi-Fi**, and place a test order.
4. Open **`https://<your-address>/kitchen`** on another screen. The test order should appear with a chime. Move it to Cooking, Ready, then Served, and watch your phone update.
5. In **Admin → Menu**, upload a photo for one dish. Then in Render, click **Manual Deploy → Restart service** (or **Deploy latest commit**). When it's back, the photo and your test order should still be there. That proves the database is working.
6. In **Admin → Orders**, set the test order to **Cancelled** so it doesn’t count towards the day’s revenue.

You're live. 🎉

---

## Everyday tasks

| To… | Do this |
| --- | --- |
| Install a new version | Push to `main` on GitHub. Render rebuilds and redeploys by itself (about 5 minutes). |
| See what the app is doing | Render → resturant-qr → **Logs** |
| Change the staff PIN | Render → resturant-qr → **Environment** → edit `STAFF_PIN` → **Save changes**. The app restarts, and every device has to log in again with the new PIN. |
| Look at the saved data | Neon → your project → **Tables** (`vinanti_state`, `vinanti_orders`, `vinanti_uploads`) |
| Back up | Neon keeps a short restore history on the free plan (**Backup & Restore** / **Branches**). For your own copy, ask me for a backup script. |

## If something goes wrong

| Problem | What to do |
| --- | --- |
| Build fails | Open **Logs** and look at the last red lines. Send them to me. |
| Log says `password authentication failed` or `getaddrinfo ENOTFOUND` | `DATABASE_URL` is wrong. Copy it again from Neon → **Connect** and paste it in Render → **Environment**. |
| Log says `Saving to Postgres failed, retrying` | Neon was briefly unreachable. The app keeps working and retries by itself. If it keeps repeating, check that the Neon project still exists. |
| First page load takes a minute | The free app was asleep. Keep `/kitchen` open during opening hours. |
| "Too many attempts" at login | Wait 10 minutes. Devices that are already logged in aren't affected. |
| Render emails about free hours running out | Only if another free service in the same Render account also uses hours. Keep this as the only free web service. |

## What lives where

- **Code:** GitHub `Geeky-ash/Resturant-QR` (`main`). Render redeploys on every push.
- **App:** Render web service `resturant-qr`, Free plan, Singapore. Settings are in **Environment**: `DATABASE_URL`, `STAFF_PIN`, `TRUST_PROXY`, `NODE_VERSION`.
- **Data:** Neon project `Resturant-QR`, Singapore. The tables hold the menu, settings and tables (`vinanti_state`), orders (`vinanti_orders`), and the restaurant's uploaded dish photos (`vinanti_uploads`).
- **Stock dish photos:** shipped with the code in `public/dishes`.
