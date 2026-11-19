# Architecture

> How Character Creator is built. Decisions are in `project.md`; char-sheet API facts in `charsheet_api_requests.md`.

## Shape

```
browser ──HTTP──▶ cc server (Node 22, Express 4, better-sqlite3) ──HTTP──▶ char-sheet API
                        │                                     └──HTTPS──▶ 5etools raw files (GitHub)
                        └── /appdata/cc.db (SQLite, Docker volume)
```

- The browser only ever talks to cc. char-sheet has no CORS, and its session token must not reach the browser, so cc
  calls char-sheet **server to server** and keeps the char-sheet token in its own `sessions` table.
- 5etools data is fetched **in memory** (no files, no cache) and written straight into the `entities` table.

## Layout

```
server.js              entry: .env, database, listen
server/app.js          Express app (routes, static files, errors); tests build it with an in-memory DB
server/config.js       args/app.yaml (name, version, port) + env (CHARSHEET_URL, CC_DB_PATH)
server/db.js           SQLite open + numbered migrations
server/lib/charsheet.js   char-sheet API client (captcha, login, campaigns, characters)
server/lib/sessions.js    cc sessions: random id in an HttpOnly cookie → user + char-sheet token
server/lib/fivee/         5etools: fetch, 2024 book list, import, _copy/_mod resolution
server/lib/rules/         deterministic 5e calculations (modifiers, HP, proficiency, spell slots)
server/routes/            auth, books, campaign settings, homebrew, characters
public/                   plain HTML/JS pages in char-sheet's look (tokens/fonts/base/templates CSS + template.js)
tests/                    Vitest + Supertest; char-sheet and 5etools are faked, never called
/appdata/cc.db            app database, in the appdata Docker volume (kept out of the project: it holds imported book data)
```

## Sign-in and roles

- Sign-in page: campaign list (char-sheet, public) → **DM** or **a character of that campaign** → password → captcha
  (char-sheet's PNG, shown by cc; the answer is forwarded). A character without a password goes through char-sheet's
  first-password setup.
- cc session cookie `cc_sid` (HttpOnly, SameSite=Lax). The session row holds `{role: 'dm'|'character', campaignId,
  campaignName, characterId?, characterName?}` and the char-sheet token.
- **DM**: every character in the campaign, character slots, campaign settings, homemade content, book import.
- **Character (player)**: only the character they signed in to.

## Characters

- cc keeps its own copy (`characters.data_json`, cc's structured format) linked to the char-sheet character id.
- **Add/update to char-sheet** maps cc's format to char-sheet's flat sheet keys and sends `PUT /api/characters/:id`.
  **Download** maps the other way. `synced_hash` tells "in sync" from "changed here".
- Creation is a server-checked wizard: each step's options are computed from the earlier choices, the campaign
  settings, the allowed books and the shown homemade items.

## Books (5etools)

- Base URL `https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data` (env `FIVEE_DATA_URL`).
- **2024 list:** `books.json` + `adventures.json`; keep sources published on or after XPHB's `published` date; drop
  the sources in 5etools' own Universes Beyond set (read from `js/parser.js` at check time). No book codes in cc.
- **Import one book:** fetch the character-building files (classes and features, species, backgrounds, feats, spells
  and their class lists, items and base items, optional features, languages, skills), keep entities whose `source` is
  that book, resolve `_copy`/`_mod`, store them. Re-import replaces the book's entities.
