# Project: cc (codename)

> Everything decided so far and every open question. Status tags: **[decided]**, **[open]**, **[proposed]** (an
> option Claude suggested that the user has not confirmed). Keep in step with `CLAUDE.md` and `roadmap.md`.

## What it is

- **[decided]** A private web app for **creating D&D 5e characters and levelling them up**. (2026-11-19)
- **[decided]** **Multi-user but private**: the user and their group. **Not commercial.** (2026-11-19)
- **[decided]** Stack: **Node.js + SQLite**, the same as char-sheet (`F:\proj\char_sheet`). (2026-11-19)
- **[decided]** Hosting: **local only for now** (Docker on this PC). Deployment comes later. (2026-11-19)

- **[decided]** **"Download book" option** works like char-sheet's "Import from books" (working there today): on a
  user's explicit action, the app fetches a book's data from the **public 5etools GitHub repository**
  (`5etools-mirror-3/5etools-src`) and imports it into the app's SQLite database. (2026-11-19)
  - Fetched **in memory only**: no cache files, nothing written to the project folder (not even git-ignored), nothing
    from 5etools ever committed. Same rule as char-sheet.
  - Features that look things up read only what has been imported; if a book is missing, the app tells the user to
    import it. Nothing is fetched behind the user's back.
  - Reference implementation: char-sheet `Application/lib/spell-source.js`, `lib/monster-source.js` (resolves 5etools
    `_copy`/`_mod`), `scripts/import_spells.mjs`. Reuse the approach; never change char-sheet from here.

## Open questions

- **[open]** Which books/data types are needed for character building: classes, subclasses, races/species,
  backgrounds, feats, spells, items (5etools files under `data/`)?
- **[open]** Will this project's own git repository be public (like char-sheet's) or stay private? It decides how
  strict the copyright review of committed files has to be.
- **[open]** Which rules edition: 2014 (SRD 5.1) or 2024 (SRD 5.2), or both?
- **[open]** Accounts: how do users get in (invite only, admin-created accounts)? Can players see each other's
  characters? Does a DM role exist?
- **[open]** Character creation flow: step-by-step wizard vs single page; point buy / standard array / rolled stats.
- **[open]** Level-up scope: HP (rolled/average), class features, subclass choice, ASI/feats, spells known/prepared,
  multiclassing.
- **[open]** Frontend approach: plain HTML/JS like char-sheet, or a framework.
- **[open]** Link to char-sheet: standalone, or export characters into char-sheet later?
- **[open]** Final name of the app.
