#!/usr/bin/env bash
# First-time setup on a fresh Ubuntu EC2 instance. Run from the repository folder:
#   bash deploy/setup-ec2.sh your-domain.com you@example.com
# The email is for the Let's Encrypt certificate. Leave it out to skip HTTPS for now
# (the microphone only works over HTTPS).
set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-}"
if [ -z "$DOMAIN" ]; then
  echo "Usage: bash deploy/setup-ec2.sh <domain> [email-for-https-certificate]"
  exit 1
fi

REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"

if [ ! -f server/.env ]; then
  echo "server/.env is missing. Create it first:"
  echo "  cp server/.env.example server/.env && nano server/.env"
  exit 1
fi

echo "==> System packages"
sudo apt-get update -y
sudo apt-get install -y curl nginx certbot python3-certbot-nginx

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "==> Node.js 24"
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
command -v pm2 >/dev/null || sudo npm install -g pm2

# Small instances run out of memory while building the frontend; swap prevents that.
if [ "$(swapon --show | wc -l)" -eq 0 ]; then
  echo "==> 2 GB swap file"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> Install and build"
chmod 600 server/.env
npm --prefix server ci --include=dev
npm --prefix client ci --include=dev
npm --prefix client run build

echo "==> nginx"
sed "s/__DOMAIN__/$DOMAIN/g" deploy/nginx.conf | sudo tee /etc/nginx/sites-available/docvoice >/dev/null
sudo ln -sf /etc/nginx/sites-available/docvoice /etc/nginx/sites-enabled/docvoice
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx

echo "==> Start the app (pm2)"
pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save
sudo env PATH="$PATH" pm2 startup systemd -u "$USER" --hp "$HOME" >/dev/null

if [ -n "$EMAIL" ]; then
  echo "==> HTTPS certificate"
  sudo certbot --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos --no-eff-email --redirect -n
  echo "Done: https://$DOMAIN"
else
  echo "Done: http://$DOMAIN  (no HTTPS yet, so the microphone will not work)"
  echo "Add HTTPS with: sudo certbot --nginx -d $DOMAIN"
fi
