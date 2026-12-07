# Put Vinanti online for free (Oracle Cloud Always Free)

This puts the whole app online for ₹0 a month, with everything working: live kitchen board, saved menu and orders, photo uploads, and HTTPS QR codes.

**What you get:** a small Linux server from Oracle's Always Free tier, a free web address from DuckDNS (for example `vinanti-panjim.duckdns.org`), and a free HTTPS certificate that renews itself.

**Time:** about 45 minutes. Most of it is Oracle's sign-up.

**You need:** a debit or credit card for Oracle's identity check (Always Free resources aren't charged), a phone number, and this Windows PC.

Oracle's screens change often, so button names below may differ slightly. Look for the closest match.

---

## Step 1. Create the Oracle Cloud account

1. Go to **https://www.oracle.com/cloud/free/** and click **Start for free**.
2. Enter your country (India), name and email. Verify the email.
3. Choose a password and a **Cloud Account Name** (any short name, like `vinanti`). You'll need this name to sign in, so note it down.
4. **Home Region: choose `India West (Mumbai)`** (or `India South (Hyderabad)`).
   - This can't be changed later, and free servers only run in your home region.
   - Mumbai is closest to Goa, so the menu loads fastest for guests.
5. Enter your address and phone number, verify the phone, then add your card.
   - Oracle may place a small temporary hold to check the card. It isn't a charge.
6. Accept the agreement and click **Start my free trial**. Setting up the account can take from a few minutes to an hour. Wait for the "Your account is ready" email.

> The account starts with a 30-day trial credit. When it ends, the account becomes **Always Free** by itself. **Don't click "Upgrade to Pay As You Go"**. As long as you only create resources marked **Always Free-eligible**, nothing is charged, during the trial or after.

## Step 2. Create the server

1. Sign in at **https://cloud.oracle.com** with your Cloud Account Name, email and password.
2. Open the menu (☰, top left), then **Compute → Instances**, then click **Create instance**.
3. **Name:** `vinanti`.
4. **Image and shape**, click **Edit**:
   - **Image**: click **Change image**, choose **Ubuntu**, then **Canonical Ubuntu 24.04**, and click **Select image**.
   - **Shape**: click **Change shape**, choose **Ampere**, then **VM.Standard.A1.Flex**. Set **1 OCPU** and **6 GB** memory and click **Select shape**.
   - Check that the shape shows the **Always Free-eligible** label.
5. **Networking:**
   - Keep **Create new virtual cloud network** and **Create new public subnet**.
   - Make sure **Assign a public IPv4 address** is **on**.
6. **Add SSH keys:** choose **Generate a key pair for me**, then click **Save private key**. A file like `ssh-key-2026-12-07.key` downloads. **Keep this file safe.** It's the only way into the server.
7. **Boot volume:** leave the defaults (about 47 GB, which is inside the free 200 GB).
8. Click **Create**. After 1–2 minutes the state turns green: **Running**.
9. On the instance page, copy the **Public IP address** (like `140.238.xx.xx`). You'll use it below.

**If you see "Out of capacity for shape VM.Standard.A1.Flex":** Oracle has no free Ampere servers in that zone right now.
- Go back and, under **Placement**, pick a different **Availability domain** (if your region has more than one).
- Or try again a few hours later. Early morning usually works.
- Last resort: use shape **VM.Standard.E2.1.Micro** (also Always Free). It has only 1 GB of memory, but the setup script adds swap, so it still works, just with a slower build.

## Step 3. Open the web ports in Oracle's network firewall

By default Oracle only lets SSH (port 22) through. HTTPS needs ports 80 and 443.

1. On the instance page, under **Instance details**, click the **Virtual cloud network** link (like `vcn-2026…`).
2. Click **Subnets** (or the **Subnets** tab) and click the public subnet.
3. Click **Security** (or **Security Lists**) and open **Default Security List for vcn-…**.
4. Click **Add Ingress Rules** and fill in:
   - **Source CIDR:** `0.0.0.0/0`
   - **IP Protocol:** TCP
   - **Destination Port Range:** `80,443`
   - **Description:** `Web`
5. Click **Add Ingress Rules**. The list should now include rules for 22 and 80,443.

(The server has its own firewall as well. The setup script opens 80 and 443 there.)

## Step 4. Get a free web address (DuckDNS)

1. Go to **https://www.duckdns.org** and sign in with Google, GitHub or another listed account.
2. In **sub domain**, type a name, for example `vinanti-panjim`, and click **add domain**.
3. In the **current ip** box next to it, paste the server's **Public IP** from Step 2 and click **update ip**.
4. Your address is now `vinanti-panjim.duckdns.org`. Wait a couple of minutes for it to take effect.

The QR codes will contain this address, so pick a name you're happy to print.

> The page also shows a **token**. You don't need it for this setup. Keep it private, because it lets anyone change where your address points.

## Step 5. Connect to the server from your PC

Open **PowerShell** on your PC.

1. Move the key into your SSH folder (change the file name to match yours):

   ```powershell
   New-Item -ItemType Directory -Force "$HOME\.ssh" | Out-Null
   Move-Item "$HOME\Downloads\ssh-key-2026-12-07.key" "$HOME\.ssh\vinanti.key"
   ```

2. Windows' SSH refuses keys that other users can read. Lock it to your user:

   ```powershell
   icacls "$HOME\.ssh\vinanti.key" /inheritance:r /grant:r "$($env:USERNAME):(R)"
   ```

3. Connect (use your server's IP):

   ```powershell
   ssh -i "$HOME\.ssh\vinanti.key" ubuntu@140.238.xx.xx
   ```

   The first time, it asks `Are you sure you want to continue connecting?`. Type `yes`. You're in when the prompt looks like `ubuntu@vinanti:~$`.

## Step 6. Run the setup script

On the server (the `ubuntu@vinanti:~$` prompt), run these two lines, with your own DuckDNS address in the second:

```bash
curl -fsSL https://raw.githubusercontent.com/Geeky-ash/Resturant-QR/main/deploy/setup.sh -o setup.sh
bash setup.sh vinanti-panjim.duckdns.org
```

- It asks you to **choose a staff PIN** (4–12 digits, typed twice). This PIN opens the kitchen and admin screens. Don't use 1234.
- It then runs for **5–10 minutes**. It updates Ubuntu, installs Node.js and Caddy, opens the server firewall, downloads and builds the app, and starts it.
- At the end it prints your admin and kitchen links. If it warns that the address points at the wrong IP, fix the IP on duckdns.org (Step 4).

## Step 7. Check it and print the QR codes

1. On your PC, open **https://vinanti-panjim.duckdns.org/admin** and enter your PIN. The padlock in the address bar means HTTPS is working.
   - If the page doesn't load yet, wait a minute. Caddy gets the certificate the first time someone visits.
2. Go to **Tables & QR**. Rename or add tables to match the restaurant, then click **Print** to print the QR cards.
3. Scan one QR with your phone **using mobile data, not Wi-Fi**. That proves it works from outside. Place a test order.
4. Open **/kitchen** on the kitchen tablet or screen and keep it open during service. New orders appear there with a chime.
5. In **Admin → Menu**, upload real photos of Vinanti's dishes when you have them.

You're live. 🎉

---

## Everyday tasks

All of these run on the server, after connecting as in Step 5.

| To… | Run |
| --- | --- |
| Install the latest version from GitHub | `bash /opt/vinanti/app/deploy/update.sh` |
| See live app logs (Ctrl+C to stop) | `sudo journalctl -u vinanti -f` |
| Restart the app | `sudo systemctl restart vinanti` |
| Check the app is running | `systemctl status vinanti` |
| Change the staff PIN | `bash setup.sh vinanti-panjim.duckdns.org` again and type a new PIN |

Updating, restarting and re-running setup all keep the menu, orders and photos. They live in `/var/lib/vinanti/data`, separate from the code.

### Back up the menu, orders and photos

Do this every week or two, and before big changes. On the server:

```bash
sudo tar czf /tmp/vinanti-backup.tgz -C /var/lib/vinanti data && sudo chown ubuntu /tmp/vinanti-backup.tgz
```

Then on your PC, in PowerShell:

```powershell
scp -i "$HOME\.ssh\vinanti.key" ubuntu@140.238.xx.xx:/tmp/vinanti-backup.tgz "$HOME\Documents\vinanti-backup-$(Get-Date -Format yyyy-MM-dd).tgz"
```

## If something goes wrong

| Problem | What to do |
| --- | --- |
| Browser says the site can't be reached | Check the Step 3 rule exists (80,443 from `0.0.0.0/0`). Check the DuckDNS IP matches the server's public IP. |
| Certificate or "not secure" warning | Usually DNS or ports. Run `sudo journalctl -u caddy -n 50` and read the last lines. Once DNS and ports are right, Caddy retries by itself. |
| "502 Bad Gateway" | The app isn't running. Run `sudo journalctl -u vinanti -n 80` for the error, then `sudo systemctl restart vinanti`. |
| Forgot the staff PIN | Run `sudo grep STAFF_PIN /etc/vinanti.env` on the server. |
| Server IP changed (you recreated the server) | Update the IP on duckdns.org. The QR codes keep working because they use the name, not the IP. |
| Email from Oracle about an **idle instance** | Oracle may stop Always Free servers it considers idle for 7 days. It emails a warning first. If it's stopped, open **Compute → Instances → vinanti** and click **Start**. Everything on the disk is kept. Keeping regular backups (above) covers the worst case. |

## What the setup script changes on the server

So you know what's installed and where:

- **Packages:** Node.js 22 (NodeSource), Caddy (official repository), git, and a 2 GB swap file if there's none.
- **Server firewall:** ports 80 and 443 opened in iptables and saved.
- **App code:** `/opt/vinanti/app`, a copy of the GitHub repo, run by a locked-down `vinanti` user.
- **Data:** `/var/lib/vinanti/data` (the `db.json` file and uploaded photos).
- **Settings:** `/etc/vinanti.env` (PIN, public URL), readable only by root and the app.
- **Service:** `vinanti` (systemd). It starts at boot and restarts if it crashes. The app only listens on 127.0.0.1:3000.
- **Web server:** Caddy, in `/etc/caddy/Caddyfile`. It serves `https://your-address`, renews the certificate and passes traffic (including the live updates) to the app.
