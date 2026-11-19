# Goal: Dev Setup

## Objective

A machine that can run every cc tool (and later the app) with only Docker installed. Done when the memory read
works in the `dev` container.

## Inputs

- The repo (`E:\cc` on the Windows PC; no remote yet).
- Docker Desktop (Windows) or Docker Engine (Linux).

## Steps

1. **Secrets.** Copy `.env.example` to `.env` if you need to override the timezone or port. `.env` is git-ignored.
2. **The dev image.** `docker build -t cc-dev docker/dev`
   - Prefer this over `docker compose build`: on this PC compose's bake has failed before (seen in Cardi).
   - Build again after any change under `docker/dev/`.
3. **Start the container.** `docker compose up -d --wait dev`. The first start creates `.venv` from
   `tools/requirements.txt`; `--wait` returns once it is ready. A changed requirements file rebuilds the venv on the
   next start.
4. **Memory.** `docker compose exec dev .venv/bin/python tools/memory/memory_read.py --format markdown` must print the
   memory.

## Tools

| Tool | Use |
|---|---|
| `tools/memory/*` | Session memory (CLAUDE.md, Memory Protocol) |

## Edge cases and lessons

- **Line endings.** The image sets `core.autocrlf false` and `.gitattributes` keeps text files LF. Never rewrite line
  endings with scripts.
- **node_modules lives in a Docker volume**, not on the Windows disk: run `npm install` inside the container so native
  modules (SQLite bindings) are built for Linux.
- **npm install** runs inside the container (`docker compose exec dev npm install`). `.npmrc` sets
  `legacy-peer-deps=true`: without it npm 10.9 and 11.4 crash with `Cannot read properties of null (reading 'edgesOut')`
  while resolving Vitest 4's peer dependencies (2026-11-19).
- **Tests:** `docker compose exec dev npm test` (Vitest + Supertest, in-memory SQLite).
