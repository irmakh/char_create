#!/usr/bin/env bash
# Written by Irmak Hakman — 2026-11-20 16:06
# Uploads the app (no GOTCHA files) to the production server next to char-sheet, with PuTTY's plink/pscp.
# Runs on the Windows host in Git Bash (PuTTY and the .ppk key live there), not in the dev container.
#   tools/deploy/upload.sh            stage + upload
#   tools/deploy/upload.sh --dry-run  stage only, list what would go up
# What goes up is exactly the last commit (git archive HEAD): server.js, server/, public/, package.json,
# package-lock.json, .npmrc, plus app.yaml (copy of args/app.yaml), env.production.example and cc.service. Uncommitted edits to
# those files stop the upload, so production always runs a commit. Never: .env, node_modules, the database,
# goals/context/memory/tools/args/hardprompts.
# After uploading it lists files on the server that the commit no longer has (for example a page that was removed):
# it never deletes them; removing them is the user's server step (context/deploy.md).
# Server-side steps (npm ci, .env, restart) are the user's: context/deploy.md.

set -euo pipefail

HOST="ubuntu@89.168.88.208"
KEY="C:\\Users\\irmak\\.ssh\\oracle.ppk"
PLINK="/c/Program Files/PuTTY/plink.exe"
PSCP="/c/Program Files/PuTTY/pscp.exe"
REMOTE="/home/ubuntu/hdd1/cc"
APP_PATHS=(server.js server public package.json package-lock.json .npmrc)

cd "$(dirname "$0")/../.."

# Production runs a commit: refuse when the app's files have uncommitted changes.
if [ -n "$(git status --porcelain -- "${APP_PATHS[@]}" args/app.yaml tools/deploy/env.production.example tools/deploy/cc.service)" ]; then
  echo "Refusing: these app files have uncommitted changes (commit them first, or leave them out):" >&2
  git status --short -- "${APP_PATHS[@]}" args/app.yaml tools/deploy/env.production.example tools/deploy/cc.service >&2
  exit 1
fi

STAGE=".tmp/deploy"
rm -rf "$STAGE"
mkdir -p "$STAGE"
git archive HEAD -- "${APP_PATHS[@]}" | tar -x -C "$STAGE"
git show HEAD:args/app.yaml > "$STAGE/app.yaml"
git show HEAD:tools/deploy/env.production.example > "$STAGE/env.production.example"
git show HEAD:tools/deploy/cc.service > "$STAGE/cc.service"

echo "Staged $(find "$STAGE" -type f | wc -l) files from commit $(git rev-parse --short HEAD) in $STAGE:"
find "$STAGE" -type f | sed "s#^$STAGE/#  #" | sort
if find "$STAGE" -name '.env' -o -name 'node_modules' -o -name '*.db' | grep -q .; then
  echo "Refusing: a secret, node_modules or a database is in the bundle." >&2
  exit 1
fi
[ "${1:-}" = "--dry-run" ] && exit 0

MSYS_NO_PATHCONV=1 "$PLINK" -i "$KEY" -batch "$HOST" "mkdir -p $REMOTE /home/ubuntu/hdd1/cc-data"
MSYS_NO_PATHCONV=1 "$PSCP" -i "$KEY" -batch -r -q "$STAGE"/* "$STAGE"/.npmrc "$HOST:$REMOTE/"
echo "Uploaded commit $(git rev-parse --short HEAD) to $HOST:$REMOTE"

# Files on the server that this commit does not have any more (listed only, never deleted).
LOCAL_LIST="$(cd "$STAGE" && find server public -type f | sort)"
REMOTE_LIST="$(MSYS_NO_PATHCONV=1 "$PLINK" -i "$KEY" -batch "$HOST" "cd $REMOTE && find server public -type f | sort")"
STALE="$(comm -13 <(echo "$LOCAL_LIST") <(echo "$REMOTE_LIST") || true)"
if [ -n "$STALE" ]; then
  echo "On the server but no longer in Character Creator (remove them on the server when convenient):"
  echo "$STALE" | sed 's#^#  #'
fi
