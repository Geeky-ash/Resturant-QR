#!/usr/bin/env bash
# One-time setup of the Vinanti ordering app on a fresh Ubuntu 24.04 server
# (written for an Oracle Cloud Always Free VM, works on any Ubuntu VM).
#
#   bash setup.sh your-name.duckdns.org
#
# Installs Node.js 22 and Caddy, opens ports 80/443 in the server's firewall,
# downloads and builds the app, runs it as the "vinanti" service and serves it
# over HTTPS at the address you give. It asks for the staff PIN while it runs.
# Safe to run again: it keeps the saved menu, orders and photos.
set -euo pipefail

DOMAIN="${1:-}"
REPO="${REPO:-https://github.com/Geeky-ash/Resturant-QR.git}"
BRANCH="${BRANCH:-main}"
APP_DIR=/opt/vinanti/app
DATA_DIR=/var/lib/vinanti/data
ENV_FILE=/etc/vinanti.env

say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mError: %s\033[0m\n' "$*" >&2; exit 1; }

[[ -n "$DOMAIN" ]] || die "Give the web address, for example: bash setup.sh vinanti-panjim.duckdns.org"
[[ "$DOMAIN" =~ ^[a-zA-Z0-9.-]+$ ]] || die "\"$DOMAIN\" doesn't look like a web address. Leave out https:// and any slashes."
[[ $EUID -ne 0 ]] || die "Run this as the normal ubuntu user, not as root. It uses sudo when it needs to."
sudo -v || die "This user needs sudo rights."

# Staff PIN: keep the existing one on re-runs unless a new one is typed.
OLD_PIN=""
if sudo test -f "$ENV_FILE"; then OLD_PIN="$(sudo sed -n 's/^STAFF_PIN=//p' "$ENV_FILE")"; fi
while true; do
  if [[ -n "$OLD_PIN" ]]; then
    read -r -s -p "New staff PIN (press Enter to keep the current one): " PIN </dev/tty; echo
    PIN="${PIN:-$OLD_PIN}"
  else
    read -r -s -p "Choose a staff PIN for the kitchen and admin screens (4-12 digits): " PIN </dev/tty; echo
  fi
  if [[ ! "$PIN" =~ ^[0-9]{4,12}$ ]]; then echo "Use 4 to 12 digits."; continue; fi
  if [[ "$PIN" == "1234" ]]; then echo "1234 is the public default. Pick another PIN."; continue; fi
  if [[ "$PIN" != "$OLD_PIN" ]]; then
    read -r -s -p "Type the PIN again: " PIN2 </dev/tty; echo
    [[ "$PIN" == "$PIN2" ]] || { echo "The PINs didn't match."; continue; }
  fi
  break
done

say "Updating Ubuntu packages (this can take a few minutes)"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y git curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https iptables-persistent

if ! swapon --show | grep -q .; then
  say "Adding 2 GB of swap so the build doesn't run out of memory"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]]; then
  say "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node -v

if ! command -v caddy >/dev/null; then
  say "Installing Caddy (web server with automatic HTTPS)"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

say "Opening ports 80 and 443 in the server's firewall"
# Oracle's Ubuntu images block everything except SSH with iptables, on top of the cloud security list.
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null ||
    sudo iptables -I INPUT -p tcp --dport "$port" -m conntrack --ctstate NEW -j ACCEPT
done
sudo netfilter-persistent save

say "Creating the vinanti service user and folders"
id vinanti >/dev/null 2>&1 || sudo useradd --system --create-home --home-dir /var/lib/vinanti --shell /usr/sbin/nologin vinanti
sudo mkdir -p /opt/vinanti "$DATA_DIR"
sudo chown -R vinanti:vinanti /opt/vinanti /var/lib/vinanti
sudo chmod 750 /var/lib/vinanti

say "Downloading the app"
if sudo test -d "$APP_DIR/.git"; then
  sudo -u vinanti -H git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
  sudo -u vinanti -H git -C "$APP_DIR" checkout --quiet "$BRANCH"
  sudo -u vinanti -H git -C "$APP_DIR" reset --quiet --hard "origin/$BRANCH"
else
  sudo -u vinanti -H git clone --quiet --branch "$BRANCH" "$REPO" "$APP_DIR"
fi

say "Installing packages and building (about 2-5 minutes)"
sudo -u vinanti -H bash -c "cd '$APP_DIR' && export NEXT_TELEMETRY_DISABLED=1 && npm ci --no-audit --no-fund && npm run build"

say "Writing settings to $ENV_FILE"
sudo tee "$ENV_FILE" >/dev/null <<EOF
NODE_ENV=production
NEXT_TELEMETRY_DISABLED=1
HOST=127.0.0.1
PORT=3000
PUBLIC_URL=https://$DOMAIN
DATA_DIR=$DATA_DIR
STAFF_PIN=$PIN
EOF
sudo chown root:vinanti "$ENV_FILE"
sudo chmod 640 "$ENV_FILE"

say "Installing the vinanti service"
sudo tee /etc/systemd/system/vinanti.service >/dev/null <<EOF
[Unit]
Description=Vinanti table ordering
After=network-online.target
Wants=network-online.target

[Service]
User=vinanti
Group=vinanti
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=$APP_DIR/node_modules/.bin/tsx server.ts
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable vinanti >/dev/null
sudo systemctl restart vinanti

say "Configuring Caddy for https://$DOMAIN"
sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
$DOMAIN {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000
}
EOF
sudo systemctl enable caddy >/dev/null
sudo systemctl reload caddy 2>/dev/null || sudo systemctl restart caddy

say "Waiting for the app to start"
for _ in $(seq 1 60); do
  curl -fs -o /dev/null http://127.0.0.1:3000/ && break
  sleep 2
done
curl -fs -o /dev/null http://127.0.0.1:3000/ || die "The app didn't start. See: sudo journalctl -u vinanti -n 80"

PUBLIC_IP="$(curl -fs4 --max-time 5 https://api.ipify.org || true)"
DNS_IP="$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)"
if [[ -n "$PUBLIC_IP" && "$DNS_IP" != "$PUBLIC_IP" ]]; then
  printf '\n\033[1;31mWarning:\033[0m %s points at "%s" but this server is %s.\n' "$DOMAIN" "${DNS_IP:-nothing}" "$PUBLIC_IP"
  echo "Fix the IP on duckdns.org. HTTPS starts working a minute after it matches."
fi

say "Done"
cat <<EOF
  Admin    https://$DOMAIN/admin
  Kitchen  https://$DOMAIN/kitchen
  Guests reach the menu through the QR codes in Admin > Tables & QR.

  Saved data and photos:  $DATA_DIR
  App logs:               sudo journalctl -u vinanti -f
  Update to the latest:   bash $APP_DIR/deploy/update.sh
EOF
