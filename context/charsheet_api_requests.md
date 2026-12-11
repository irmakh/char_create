# char-sheet API requests

> Changes cc needs on the char-sheet side (`F:\proj\char_sheet`). The **user** makes them in the char-sheet project;
> cc never changes char-sheet itself.
>
> When a new request is added here, also note it in char-sheet's memory with its own tool, run from
> `F:\proj\char_sheet` with the host interpreter (`C:\Users\irmak\miniconda3\python.exe tools/memory/memory_write.py
> --content "..." --type task --importance 7`; see char-sheet's `reference_python_path` note).

Status tags: **[needed]** (not yet in char-sheet), **[done]** (available in char-sheet, with its version).

## How cc uses the char-sheet API today (researched 2026-11-19)

- **No user accounts in char-sheet.** Credentials are passwords: one DM password per campaign, one password per
  character (the player), and one super-admin password (`MASTER_PASSWORD`).
- **Login:** `GET /api/auth/captcha` → `{id, image (PNG data URL), expiresIn}`; `POST /api/auth/login`
  `{type:'dm'|'character', characterId?, password, captchaId, captchaAnswer, remember?}` →
  `{ok, role, token, expiresAt, characterId?, characterName?}`. The captcha is required on every password route, so cc
  shows char-sheet's captcha image to the user and forwards the answer. A character with no password returns
  `{needsSetup, characterId, characterName, setupTicket}`; the player sets one with
  `PUT /api/characters/:id/password {new_password, setupTicket}`.
- **Token:** `rpgs_...` in the JSON body; sent back in `X-Master-Password` (DM) or `X-Character-Password` (character).
  Each session belongs to one campaign; requests name it with `X-Campaign-Id`.
- **Campaigns:** `GET /api/campaigns` and `GET /api/campaigns/:id` (public; the latter lists PCs `{id, name, hasPassword}`).
- **Characters:** `GET /api/characters` (list), `GET /api/characters/:id` → `{id, name, data}`, `POST /api/characters`
  `{name, char_type:'pc', password?}` (**DM only**), `PUT /api/characters/:id {data}` (whole sheet), `PATCH` (top-level
  keys). The sheet `data` is a flat object of mostly string values keyed by the sheet's `data-key`s (`name, class,
  subclass, level, background, species, str..cha, hpmax, sk-0..sk-17, sk-prof-N, features, feats, _spells, _items, ...`).
- **No CORS**: cc calls char-sheet server to server (the browser only talks to cc).
- **Pictures (complete backups, 2026-11-20):** `GET /api/characters/:id/media` → `[{id, name, mimeType, dataUrl,
  isPortrait}]` where `dataUrl` is a file path (`/uploads/<campaign>/characters/<file>`) served as a public static file,
  so cc downloads the bytes with a plain GET. Restoring: `POST /api/characters/:id/media {dataUrl (base64 data URL),
  originalName, isPortrait}` → `{id}`, `DELETE /api/characters/:id/media/:mid`, `PUT /api/characters/:id/media/:mid/portrait`.
  Uploading with `isPortrait: true` deletes the old portrait's files, so cc uploads as a plain picture and then sets it
  as portrait. A complete char-sheet record = `name` + every `data` key + these pictures (that is all a character is
  in char-sheet: the `characters` row and its `char_media` rows).
- **Live (2026-11-20):** `ws://<char-sheet>/ws?campaign=<id>&token=<session token>` (closes with 4401 without a live
  session). char-sheet sends `{event:'characters', data:{action:'updated'|'created'|'deleted', id, keys?}}` to every
  connection of the campaign after each character save. It never reads messages from clients, so cc writes over HTTP
  and only listens on the socket (server/lib/live.js: one socket per campaign with someone signed in to cc, the DM's
  token preferred). Node 22's built-in `WebSocket` client is used (no extra dependency).
- **Admin (2026-11-20):** `POST /api/auth/admin-login {password, captchaId, captchaAnswer}` (no campaign header) →
  `{ok, role:'admin', token}`; `503 ADMIN_DISABLED` when char-sheet has no `MASTER_PASSWORD`. The admin token, sent as
  `X-Master-Password` with an `X-Campaign-Id`, works as that campaign's DM (char-sheet's `isDmFor` accepts `admin`),
  live socket included. cc uses it for its Admin sign-in; closing logins to a campaign is cc's own setting (its
  `campaign_access` table) and changes nothing in char-sheet. No char-sheet change was needed.
- **Player flow (decided 2026-11-19):** the DM creates an empty character slot (POST, DM only) and gives it to a
  player; the player signs in to that slot (or sets its first password), builds the character in cc, and cc saves it
  with PUT. This works with the API as it is.

## Requests

### 1. Login lockout sees every cc user as one address — [done in cc 0.1.0, no char-sheet change]

char-sheet's login guard (`lib/login-guard.js`) locks an (IP, account) pair after 5 failures and a whole **IP after 25
failures across all accounts**. Every login from cc comes from the cc server's address, so a few players mistyping
passwords would lock **everyone** using cc.

Asked for: char-sheet trusts a client address forwarded by cc (e.g. an `X-Forwarded-For`-style header) **only** when
the request also carries a shared secret that cc and char-sheet both know (an env var on each side), and uses that
address for the lockout and the captcha rate limit. Without the secret, the header is ignored.

### 2. Certificate renewal and port 80 — [done, already in char-sheet]

Checked 2026-11-19: char-sheet's port-80 server already serves Let's Encrypt challenge files from `ACME_WEBROOT`
(default `Application/acme`), and `TRUST_PROXY=1` makes it trust forwarded addresses behind a proxy. No change
needed. The Caddy plan (`context/caddy_plan.md`) uses `TRUST_PROXY=1`; it also lets cc forward each user's address,
which solves request 1 without a char-sheet code change.

### 3. Worked-out AC and speed are shown but never saved, so table tokens show an old AC — [done in char-sheet, 2026-11-21] (asked 2026-11-20)

The sheet page works out AC (equipped armor + DEX + item AC bonuses + `ac-bonus`) and speed (`speed-base` + item
and manual bonuses) in `recalcAll()` (`Application/public/js/index/index-calc.js`). `applyData()`
(`index-char.js:178-180`) then sets `_lastSavedData = collectData()`, and `applyPartial()` advances the snapshot the
same way (around line 227), so a value that changed only by being worked out counts as saved and is never written.
The table reads the stored `data.ac` (`table-hppanel.js`, `table-realtime.js` `_fetchInitCharData`,
`table-addtoken.js` copies it onto the token). Whenever DEX or items change outside the sheet page (a cc Send that
changes DEX, an API PATCH, a DM edit elsewhere), the main page shows the right AC while the token shows the old one.

Asked for (user fixes in char-sheet): after `recalcAll()` in `applyData`/`applyPartial`, leave the worked-out
fields (`ac`, `speed`) out of the saved snapshot when they differ from the stored data (or save them right away),
so the autosave writes them; the token's copy of AC should then follow (token-updated / qroll). cc never writes `ac`
(it is sheet-only in cc) and needs no change.

### 4. "Import from books" should also offer Unearthed Arcana playtests, as cc does — [open] (asked 2026-12-06)

cc 0.6.0 imports 2024-rules Unearthed Arcana (UA) documents like books (first need: the Demonic Sorcery sorcerer
subclass, `XUA2026VillainousOptionsUpdate`). char-sheet's DM button **Import from books** on `spells.html`
(`GET /api/spells/books` + `POST /api/spells/import-books`) lists only books from `5etools-src`, so its spell library
cannot bring in playtest spells by itself.

Where UA lives: 5etools keeps it in its own public repository, `TheGiddyLimit/unearthed-arcana` (branch `master`), not
in `5etools-src`. Each document is one file in 5etools' homebrew layout (`spell`, `subclass`, `feat`, ... arrays,
`_meta.sources[0]` with `json`, `full`, `dateReleased`). Three indexes list them:
- `_generated/index-sources.json`: source code → file path (e.g. `collection/Unearthed Arcana 2026 - Villainous Options Update.json`)
- `_generated/index-meta.json`: file name → `{ n: [full name], a: [abbreviation], e: 1 }` (`e: 1` = 2024 rules)
- `_generated/index-timestamps.json`: file path → `{ p: published, unix seconds }`

cc keeps documents with `e: 1` published on or after the 2024 PHB (`server/lib/fivee/books.js` `listUaDocuments`;
the file is read in memory only, `server/lib/fivee/source.js` `ua()`). A UA spell names its classes itself in
`classes.fromClassList` (there is no `spells/sources.json` entry for it).

Spells in the UA documents today (2026-12-06): XUA2024Artificer (1), XUA2025Psion (7), XUA2025PsionUpdate (17),
XUA2026UnderdarkOptions (1). Villainous Options Update has none (Demonic Sorcery's spells are XPHB).

Asked for (user, in char-sheet): `GET /api/spells/books` also lists those UA documents (marked as playtest), and
`POST /api/spells/import-books` imports a UA document's spells by its code, reading the file from the UA repository.
char-sheet names no data source in its code (`lib/book-data.js`, `BOOK_DATA_URL` in `.env`), so the UA location would
be a second `.env` setting. The user gave char-sheet a ready prompt for this (2026-12-06), instead of a memory note.

Not needed for cc: cc's sends already add missing spells through `POST /api/spells/import`, which accepts UA source
codes (char-sheet caps `source` at 24 characters; the longest UA code today, `XUA2026UnderdarkOptions`, is 23).
