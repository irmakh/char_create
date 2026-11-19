# Tools Manifest

> Every tool script is listed here with one sentence. Check this before writing a new script.
> Run everything in the `dev` container: `docker compose exec dev .venv/bin/python <tool>`.

## Memory (`tools/memory/`, copied from Cardi `E:\card-game` 2026-11-19)

| Tool | Purpose |
|---|---|
| `memory_read.py` | Loads MEMORY.md plus today's and yesterday's daily logs for the session start (`--format markdown`). |
| `memory_write.py` | Appends events/facts to the daily log and SQLite DB, adds lines to MEMORY.md sections (`--update-memory`), syncs a day's log (`--sync`). |
| `memory_db.py` | SQLite memory store: keyword search, listing and maintenance of entries (`--action search`). |
| `embed_memory.py` | Embeds memory entries with the local bge-small model so semantic and hybrid search can find them (`--all`, `--stats`). |
| `semantic_search.py` | Meaning-based search over embedded entries, or entries similar to a given id (`--similar-to`). |
| `hybrid_search.py` | Combined keyword (BM25) and semantic search over memory; the default search. |

## Deploy (`tools/deploy/`)

| Tool | Purpose |
|---|---|
| `upload.sh` | Stages the app files only (git-tracked `server.js`, `server/`, `public/`, `package*.json`, `.npmrc`, plus `app.yaml` and `env.production.example`) and uploads them with pscp to `/home/ubuntu/hdd1/cc` on the char-sheet server (`--dry-run`: stage and list only); runs on the Windows host in Git Bash. Server steps: `context/deploy.md`. |

## Vendored char-sheet code

`server/lib/vendor/charsheet-spell-data.js` is an unchanged copy of char-sheet's `Application/public/js/lib/spell-data.js`, loaded by `server/lib/charsheet-spells.js` so spells cc writes to a sheet match what char-sheet makes. When char-sheet changes that file, copy it again (never edit the copy).
