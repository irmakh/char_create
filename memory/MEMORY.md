# Persistent Memory

> Loaded every session by tools/memory/memory_read.py. Never edit by hand after setup: use
> `memory_write.py --update-memory --section <name>`.

## User Preferences

- The user (Irmak Hakman) uses the GOTCHA framework across projects; its memory protocol runs first at every session start, before Claude's auto-memory.
- All tools, tests and the app run inside Docker (docker compose exec dev ..., .venv/bin/python). The Windows host has no Python/Node toolchain for this project.
- Product, rules and technology decisions are made with the user: propose options, don't pick. Ask questions freely.
- Conventions kept from other GOTCHA projects: file header line, CHANGELOG + semver per release, commit at session close, memory protocol first.

## Key Facts

- cc (codename): private, non-commercial, multi-user web app for D&D 5e character creation and level-ups. Node.js + SQLite. Local only for now. Created 2026-11-19 at E:\cc.
- Reference project on the same stack/framework: char-sheet at F:\proj\char_sheet (never change it from here).
- Git: local repo, branch main, no remote yet.
- "Download book" = char-sheet's "Import from books": the user imports books from the public 5etools GitHub repo (5etools-mirror-3/5etools-src) into the app's SQLite DB. 5ETOOLS DATA NEVER IN THE PROJECT: fetch in memory only, no cache files, never stored or committed (same rule as char-sheet).
- Git is LOCAL ONLY (user, 2026-11-19): no remote, never push. A remote, if ever added, will be private.

## Learned Behaviors

## Current Projects

- Project setup done 2026-11-19. Next: answer the open questions in context/project.md (rules edition, which 5etools data types, accounts), then the app layout.

## Technical Context

- Memory tools copied from Cardi (E:\card-game); the dev container (cc-dev, node:22.12.0-bookworm + Python venv) builds .venv from tools/requirements.txt.
