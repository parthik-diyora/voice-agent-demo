#!/usr/bin/env bash
# Deploy the latest code on the server. Run from the project folder: bash deploy/update.sh
# With a git clone it pulls first; with an uploaded zip, unzip the new version over this folder first.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -d .git ]; then git pull --ff-only; fi
npm --prefix server ci --include=dev
npm --prefix client ci --include=dev
npm --prefix client run build
pm2 startOrReload deploy/ecosystem.config.cjs --update-env
pm2 save
