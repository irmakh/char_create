#!/usr/bin/env bash
# Written by Irmak Hakman — 2026-11-19 15:30
# Dev container entrypoint: makes sure .venv (a Docker volume over /work/.venv) holds a Python
# venv with tools/requirements.txt, rebuilding it when that file changes, then runs the command.

set -euo pipefail

cd /work
REQ=tools/requirements.txt
if [ -f "$REQ" ]; then
    hash="$(sha256sum "$REQ" | cut -c1-16)"
    if [ ! -x .venv/bin/python ] || [ "$(cat .venv/.requirements-hash 2>/dev/null)" != "$hash" ]; then
        echo "cc-dev: setting up .venv from $REQ" >&2
        mkdir -p .venv
        find .venv -mindepth 1 -delete
        python3 -m venv .venv
        .venv/bin/pip install -q --disable-pip-version-check -r "$REQ"
        echo "$hash" > .venv/.requirements-hash
    fi
fi

exec "$@"
