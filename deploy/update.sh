#!/usr/bin/env bash
# Pull the latest code from GitHub, rebuild and restart. The menu, orders and photos are kept.
#   bash /opt/vinanti/app/deploy/update.sh
set -euo pipefail
APP_DIR=/opt/vinanti/app
BRANCH="${BRANCH:-main}"

echo "==> Downloading the latest code"
sudo -u vinanti -H git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
sudo -u vinanti -H git -C "$APP_DIR" reset --quiet --hard "origin/$BRANCH"

echo "==> Installing packages and building"
sudo -u vinanti -H bash -c "cd '$APP_DIR' && export NEXT_TELEMETRY_DISABLED=1 && npm ci --no-audit --no-fund && npm run build"

echo "==> Restarting"
sudo systemctl restart vinanti
for _ in $(seq 1 60); do
  curl -fs -o /dev/null http://127.0.0.1:3000/ && { echo "Updated to $(sudo -u vinanti git -C "$APP_DIR" log -1 --format='%h %s')"; exit 0; }
  sleep 2
done
echo "The app didn't come back. See: sudo journalctl -u vinanti -n 80" >&2
exit 1
