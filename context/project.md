# Project: cc (codename)

> Everything decided so far and every open question. Status tags: **[decided]**, **[open]**, **[proposed]** (an
> option Claude suggested that the user has not confirmed). Keep in step with `CLAUDE.md` and `roadmap.md`.

## What it is

- **[decided]** A private web app for **creating D&D 5e characters and levelling them up**. (2026-11-19)
- **[decided]** **Multi-user but private**: the user and their group. **Not commercial.** (2026-11-19)
- **[decided]** Stack: **Node.js + SQLite**, the same as char-sheet (`F:\proj\char_sheet`). (2026-11-19)
- **[decided]** Hosting: **local only for now** (Docker on this PC). Deployment comes later. (2026-11-19)
- **[decided]** Git: **local only, no pushing** for now. If a remote is added later it will be **private**. (2026-11-19)

## Rules and data

- **[decided]** **2024 rules only**: import **every data type 5e.tools has, from 2024 books only** (XPHB, XDMG, XMM
  and other 2024 books). No 2014 books (PHB, DMG, older supplements). (2026-11-19)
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

## Open questions

- **[open]** How does a 2024 book get recognized as 2024 for the import list (a fixed list of book ids in `args/`, or
  5etools metadata)?
- **[open]** Can players see (read-only) each other's characters?
- **[open]** Character creation flow: step-by-step wizard vs single page; point buy / standard array / rolled stats.
- **[open]** Level-up scope: HP (rolled/average), class features, subclass choice, ASI/feats, spells known/prepared,
  multiclassing.
- **[open]** Frontend approach: plain HTML/JS like char-sheet, or a framework.
- **[open]** Does cc keep its own copy of characters (SQLite), or is char-sheet the only store and cc a builder on
  top of it?
- **[open]** Final name of the app.
