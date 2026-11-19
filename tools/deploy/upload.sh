#!/usr/bin/env bash
# Written by Irmak Hakman — 2026-11-19 20:50
# Uploads the app (no GOTCHA files) to the production server next to char-sheet, with PuTTY's plink/pscp.
# Runs on the Windows host in Git Bash (PuTTY and the .ppk key live there), not in the dev container.
#   tools/deploy/upload.sh            stage + upload
#   tools/deploy/upload.sh --dry-run  stage only, list what would go up
# Goes up: server.js, server/, public/, package.json, package-lock.json, .npmrc, app.yaml (copy of args/app.yaml)
# and env.production.example. Never: .env, node_modules, the database, goals/context/memory/tools/args/hardprompts.
# Server-side steps (npm ci, certificate, start) are the user's: context/deploy.md.

set -euo pipefail

HOST="ubuntu@89.168.88.208"
KEY="C:\\Users\\irmak\\.ssh\\oracle.ppk"
PLINK="/c/Program Files/PuTTY/plink.exe"
PSCP="/c/Program Files/PuTTY/pscp.exe"
REMOTE="/home/ubuntu/hdd1/cc"

cd "$(dirname "$0")/../.."
STAGE=".tmp/deploy"
rm -rf "$STAGE"
mkdir -p "$STAGE"

# Only files git tracks, so nothing local or secret slips in.
git ls-files -z server.js server public package.json package-lock.json .npmrc | xargs -0 -I{} cp --parents "{}" "$STAGE/"
cp args/app.yaml "$STAGE/app.yaml"
cp tools/deploy/env.production.example "$STAGE/env.production.example"

echo "Staged $(find "$STAGE" -type f | wc -l) files in $STAGE:"
find "$STAGE" -type f | sed "s#^$STAGE/#  #" | sort
if find "$STAGE" -name '.env' -o -name 'node_modules' -o -name '*.db' | grep -q .; then
  echo "Refusing: a secret, node_modules or a database is in the bundle." >&2
  exit 1
fi
[ "${1:-}" = "--dry-run" ] && exit 0

MSYS_NO_PATHCONV=1 "$PLINK" -i "$KEY" -batch "$HOST" "mkdir -p $REMOTE /home/ubuntu/hdd1/cc-data"
MSYS_NO_PATHCONV=1 "$PSCP" -i "$KEY" -batch -r -q "$STAGE"/* "$STAGE"/.npmrc "$HOST:$REMOTE/"
echo "Uploaded to $HOST:$REMOTE"
