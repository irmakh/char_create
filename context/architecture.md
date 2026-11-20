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
server.js              entry: .env, database, listen (HOST, PORT)
server/app.js          Express app (routes, static files, errors); tests build it with an in-memory DB
server/config.js       args/app.yaml (name, version, port) + env (CHARSHEET_URL, CHARSHEET_PUBLIC_URL, HOST, CC_DB_PATH)
server/db.js           SQLite open + numbered migrations (a copy of the file before any upgrade, last five kept)
server/lib/charsheet.js   char-sheet API client (sign-in with the person's address, campaigns, characters, media list)
server/lib/sessions.js    cc sessions: random id in an HttpOnly cookie → user + char-sheet token; closed campaigns
server/lib/access.js      campaign logins open or closed (the admin)
server/lib/live.js        websocket to char-sheet per campaign; server-sent events to open cc pages
server/lib/versions.js    complete backups ("versions": cc copy + whole sheet + picture list)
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
- **Admin** (char-sheet's super-admin password): works in any campaign as its DM, closes or opens campaign logins,
  and is the only one who imports or removes books.
- **DM**: every character in the campaign, character slots, campaign settings, homemade content.
- **Character (player)**: only the character they signed in to.

## Characters

- cc keeps its own copy (`characters.data_json`, cc's structured format) linked to the char-sheet character id.
- **Send to char-sheet** (only its button, on the character screen): a complete backup first, then `makeSame` writes
  every value cc holds exactly (char-sheet's partial save, `PATCH`; a whole `PUT` only when a key must go), keeping
  char-sheet's own values (current HP, items, coins, notes, AC, pictures). **Download** maps the other way
  (`fromSheet`); details are confirmed before levelling up (`adopt`).
- **In sync** = `sheetDiff` finds nothing. Statuses: synced / changed (cc has unsent changes) / different.
  `synced_hash` + `synced_json` remember cc's copy at the last match, `synced_sheet_hash` the sheet's.
- **Automatic updates** (`refreshFromSheet`, on each visit and from the live websocket) when cc has nothing unsent;
  they take every compared value; a changed level/class/subclass takes char-sheet's character after a backup.
- **Bonuses**: save/skill numbers that differ from the rules are kept per field (`bonuses`), added back by `toSheet`.
- **One queue per character**: every route that reads cc's copy, waits on char-sheet and writes it back runs one at
  a time for that character (`withLock` in `routes/characters.js`).
- Creation is a server-checked wizard: each step's options are computed from the earlier choices, the campaign
  settings, the allowed books and the shown homemade items.

## Books (5etools)

- Base URL `https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data` (env `FIVEE_DATA_URL`).
- **2024 list:** `books.json` + `adventures.json`; keep sources published on or after XPHB's `published` date; drop
  the sources in 5etools' own Universes Beyond set (read from `js/parser.js` at check time). No book codes in cc.
- **Import one book:** fetch the character-building files (classes and features, species, backgrounds, feats, spells
  and their class lists, items and base items, optional features, languages, skills), keep entities whose `source` is
  that book, resolve `_copy`/`_mod`, store them. Re-import replaces the book's entities.
