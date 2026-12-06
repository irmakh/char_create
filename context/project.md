# Project: Character Creator (cc)

> Everything decided so far and every open question. Status tags: **[decided]**, **[open]**, **[proposed]** (an
> option Claude suggested that the user has not confirmed). Keep in step with `CLAUDE.md` and `roadmap.md`.

## What it is

- **[decided]** A private web app for **creating D&D 5e characters and levelling them up**. (2026-11-19)
- **[decided]** **Multi-user but private**: the user and their group. **Not commercial.** (2026-11-19)
- **[decided]** Stack: **Node.js + SQLite**, the same as char-sheet (`F:\proj\char_sheet`). (2026-11-19)
- **[decided]** Hosting: development in Docker on this PC; **production at https://cc.kimse.me** on the char-sheet
  server behind Caddy (`deploy.md`). Claude uploads only when asked; server commands are the user's. (2026-11-19)
- **[decided]** Git: **local only, no pushing** for now. If a remote is added later it will be **private**. (2026-11-19)

## Rules and data

- **[decided]** **2024 rules only**: import **every data type 5e.tools has, from 2024 books only** (XPHB, XDMG, XMM
  and other 2024 books). No 2014 books (PHB, DMG, older supplements). (2026-11-19)
- **[decided]** **Unearthed Arcana playtests too** (user, 2026-12-06): 2024-rules UA documents (5etools marks them
  `e: 1`) released on or after the 2024 PHB are listed on the Books page as "Unearthed Arcana (playtest)" and imported
  like books, read in memory only from 5etools' UA repository (`TheGiddyLimit/unearthed-arcana`, override with
  `FIVEE_UA_URL`). Each campaign allows them in Campaign settings like any book. First need: Demonic Sorcery
  (XUA2026VillainousOptionsUpdate).
- **[decided]** **"Download book" option** works like char-sheet's "Import from books" (working there today): on a
  user's explicit action, the app fetches a book's data from the **public 5etools GitHub repository**
  (`5etools-mirror-3/5etools-src`) and imports it into the app's SQLite database. (2026-11-19)
  - Fetched **in memory only**: no cache files, nothing written to the project folder (not even git-ignored), nothing
    from 5etools ever committed. Same rule as char-sheet.
  - Features that look things up read only what has been imported; if a book is missing, the app tells the user to
    import it. Nothing is fetched behind the user's back.
  - Reference implementation: char-sheet `Application/lib/spell-source.js`, `lib/monster-source.js` (resolves 5etools
    `_copy`/`_mod`), `scripts/import_spells.mjs`. Reuse the approach; never change char-sheet from here.

## Accounts and char-sheet link

- **[decided]** **Same accounts as char-sheet**: users log in to cc with their char-sheet login, through char-sheet's
  HTTP API. Accounts are created by the admin (in char-sheet). cc keeps no separate user list. (2026-11-19)
- **[decided]** **Character sync over char-sheet's HTTP API**: from cc, a user can **add** a character to char-sheet,
  **update** a character there, **download** a character from char-sheet into cc, and **level up** characters.
  (2026-11-19)
- **[decided]** **Roles follow char-sheet**: a player works on their own characters; the **DM can add or update any
  character in their campaign** (and level it up). (2026-11-19)
- **[decided]** The **char-sheet server URL is configurable** (`args/` or `.env`): the local dev server
  (`http://localhost:3000`) now, production later. (2026-11-19)
- **[decided]** char-sheet API changes needed by cc are made **by the user, in the char-sheet project**, later. cc
  records every needed change in `context/charsheet_api_requests.md` **and** notes it in char-sheet's memory.
  (2026-11-19)
- **[decided]** **Players cannot see each other's characters** (only their own; the DM sees the campaign's).
  (2026-11-19)
- **[decided]** **cc keeps its own copy of characters** in its SQLite database, and syncs with char-sheet over the API
  (add / update / download). (2026-11-19)

## Character building

- **[decided]** **Creation is a multi-step wizard**: earlier choices change what later steps offer (e.g. class and
  species limit skills, spells and features), so each step reads the choices before it. (2026-11-19)
- **[decided]** **Campaign settings screen**: the admin sets the character-building rules **per campaign** (e.g. the
  HP method on level-up). **Default HP: average.** (2026-11-19)

## Look and frontend

- **[decided]** **Frontend just like char-sheet** (plain HTML/JS); **reuse char-sheet's design elements** (styles,
  components, look) so the two apps feel the same. Copy what is needed into cc; never change char-sheet from here.
  (2026-11-19)

- **[decided]** The campaign settings screen also covers: **ability score methods** (point buy / standard array /
  rolled), **multiclassing on/off**, **feats**, and **which books are allowed**. (2026-11-19)
- **[decided]** **Allowed books** are chosen by **book code** (e.g. XPHB) **from the books already imported into
  Character Creator**. The settings screen never fetches from 5etools; a book must be imported first. (2026-11-19)

## Name

- **[decided]** The app is called **Character Creator**. `cc` stays as the short name for the folder, container and
  compose project. (2026-11-19)

## Book list

- **[decided]** **No fixed book list.** Each time cc reads the book list from the 5etools repo, it decides from the
  5etools data itself which books are 2024 and offers only those. Nothing about books is hard-coded in `args/` or the
  code. (2026-11-19)

## Open questions

- *(none right now; the remaining review fixes are listed in `context/fix_plan.md`)*

## Look: theme and size

- **[decided]** **Theme and size picker like char-sheet**: the same 21 colour templates and 6 UI sizes (50%, 75%,
  100%, 110%, 120%, 135%) in one pop-up from a palette button in the header, remembered per person. Copy char-sheet's
  `templates.css` and `js/lib/template.js` approach into cc (never change char-sheet). (2026-11-19)

## Homemade content

- **[decided]** **The DM can add homemade feats and backgrounds** for their campaign (Homemade page, DM only).
  Players see them next to the book options: homemade **backgrounds** in character creation, homemade **origin feats**
  through backgrounds (and Human), homemade **general / fighting style / epic boon feats** at level up. (2026-11-19)
- **[proposed]** Homemade items belong to one campaign, can be copied to another, and have a "show to players" switch
  (draft until shown). Shown in the UI mockup; not confirmed by the user.
- **[open]** Do homemade feats and backgrounds go to char-sheet with the character (as text), or stay in cc only?

## Decisions after the char-sheet API research (2026-11-19)

- **[decided]** Sign-in uses char-sheet's passwords: choose the campaign, then **DM** (campaign DM password) or **a
  character** (that character's password), plus char-sheet's captcha, which cc shows and forwards.
- **[decided]** **Character slots:** the DM creates an empty character slot (in char-sheet, from cc) and gives it to a
  player. The player signs in to that slot (setting its first password if it has none), builds the character in cc,
  and cc saves it into char-sheet. A player sees and edits only the character they signed in to.
- **[decided]** **The campaign's DM** changes campaign settings and manages homemade content. *(Books: see
  2026-11-20, admin only.)*
- **[decided]** **2024 books = published on or after the 2024 Player's Handbook (XPHB) date** in 5etools `books.json`
  (the rule 5etools itself uses), read on every check. **Books 5etools marks "Universes Beyond" (e.g. WoW) are
  excluded.**
- **[decided]** char-sheet change asked for: trust a forwarded client address (with a shared secret) for the login
  lockout (`context/charsheet_api_requests.md` request 1). *(Superseded 2026-11-20: no char-sheet change needed.)*

## Decisions of 2026-11-20

- **[decided]** **Send to char-sheet only by its button**, on the character screen. Building, levelling up, restoring
  and uploading change only Character Creator.
- **[decided]** **"In sync" means every value cc holds equals char-sheet**; a Send writes cc's values exactly. Only
  max HP counts: current and temporary HP, items, coins, notes, armor class and pictures are char-sheet's alone.
- **[decided]** **Save and skill bonuses** cc does not model (feats, items, Jack of All Trades) are kept as per-field
  bonuses, so the numbers stay the same and move with the proficiency bonus.
- **[decided]** **Automatic updates** from char-sheet (live websocket and on each visit) when cc has nothing unsent;
  they take every compared value. A changed level, class or subclass takes char-sheet's character after a backup of
  cc's copy (details confirmed again before levelling up).
- **[decided]** **Backups only before a Send** (and by hand); complete (cc's copy, the whole sheet, the picture list).
  **Pictures stay in char-sheet**: shown from there, never copied; old picture copies are cleared by the user.
- **[decided]** **One character screen** (now or a backup), with the Send button and the Backups section; the History
  page is gone.
- **[decided]** **Admin** = char-sheet's super-admin: can close logins to a campaign (everyone else signed out at once)
  and is the only one who imports or removes books.
- **[decided]** **Login lockout** fixed in cc: each person's address goes to char-sheet in `X-Forwarded-For`
  (char-sheet trusts it with `TRUST_PROXY=1`). **No char-sheet change** was needed for any of this.
- **[decided]** Releases only on the user's word; work under `context/fix_plan.md` stays uncommitted until then.
