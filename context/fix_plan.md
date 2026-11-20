# Fix plan after the 2026-11-20 review

> Status: **[decided 2026-11-20]**. Phases 0–1 **done** (uncommitted, not released; 181 tests pass; the real-data
> replay reads 5 of 7 char-sheet characters back with no difference: the other two are a "+2" in the proficiency
> field that a Send corrects, and a sheet with empty save/skill fields). Phases 2–3 **done** too (uncommitted, not
> released; 189 tests pass; `npm audit` finds nothing). Phases 4 (operations and documents, prepared
> only) and 5 (rules additions) **done** too (uncommitted, not released; 199 tests pass). Released as **0.1.0** on 2026-11-20.
>
> **For the release (the user's server steps, when approved):** add `CHARSHEET_PUBLIC_URL=https://dnd.kimse.me` to
> the server's .env, and run `npm ci --omit=dev` (compression and qs changed) before restarting. Source: the review doc
> (https://claude.ai/artifact/P3xWRr4nxV1ANasimMb9Jq) and a real-data check on the local char-sheet copy of
> For the Glory of Amn. **Nothing under this plan is released**: no upload, no commit, no push. Work stays in the
> working tree until the user says so.

## char-sheet: no change needed

Checked in char-sheet's code (F:\proj\char_sheet, read only):

- **Pictures:** `/uploads/...` is a public static mount (server.js:649). Only a parked campaign's table map is
  gated (server.js:637). Character pictures can be shown straight from `https://dnd.kimse.me/uploads/...`.
- **Login lockout (open request 1):** char-sheet takes the caller's address from `X-Forwarded-For` when
  `TRUST_PROXY=1` (lib/login-guard.js:42), which production already sets for Caddy. cc only has to forward each
  person's address. No char-sheet change.
- Optional later, only if the user asks (would follow the "record it and ask first" rule): a bulk character read
  for a faster Characters list, and websocket auth by header instead of the URL. Neither is needed for this plan.

## Phase 0: safety net (no behaviour change)

1. **Database copy before an upgrade:** when `openDb` finds `user_version` behind, it copies the file to
   `cc.db.before-v<N>-<date>` first (keeps the last 5).
2. **Tests first:** a player-vs-other-character table test over every `/:id` route; a second campaign `c2` with
   campaign-bound tokens in the fake char-sheet; `/api/live` over HTTP (signed out, closed campaign); version test
   reads the version from config instead of `0.0.1`.
3. **Real-data replay:** a script (outside the repo or in `.tmp/`, deleted after) that runs every char-sheet
   character of the local copy through download → confirm → compare and reports differences. Target after phase 1:
   zero false differences.

## Phase 1: data safety (fix first 1–5)

1. **One queue per character** (in-process mutex keyed by campaign + character), used by push, level up, confirm
   details, build, download, upload, restore and both sync paths (routes and live.js). The final write also checks
   that the row did not change since it was read (`WHERE data_json = ?`); otherwise 409 "changed meanwhile, check
   again". Fixes lost level ups and double-tap double levels on the server side.
2. **A pull that finds another level or class backs up first (decision 2).** cc takes char-sheet's character as
   now (details to confirm again), but first saves a backup of cc's own copy, so the built character can be
   restored. When that backup cannot be taken, cc's copy is left alone and the card says why.
3. **Reading a sheet keeps what it says:** speed "35 ft" → 35; hit dice text kept and parsed per class
   ("3d10 + 2d6"); initiative taken from the sheet; species version from the brackets ("Elf (Wood Lineage)");
   class text parsed as name/level pairs; checkboxes read with the same rule everywhere.
4. **Bonuses survive:** when cc reads a sheet, each save and skill number that differs from the rules value is kept
   as a per-field bonus (sheet value − computed value). cc's value = rules + bonus, so it equals the sheet, stays
   equal after a Send, and moves with the proficiency bonus on level ups. Same for initiative (already done that way).
   Keeps the user's rule "everything the same" without wiping feat, item or Jack of All Trades bonuses.
   **Decision for the user:** this, or simply not comparing the numbers.
5. **A pull takes every compared field:** background, species, subclass, speed, hit dice, armor/weapon/tool and
   language lists, details. Whatever still differs after a pull is shown as a conflict, never silently reverted.
6. **Send bookkeeping:** plan and diff from the backup read (`before.data`); fingerprint what cc wrote, not a read
   made after it; refuse Send for an unconfirmed download; refuse deleting the backup a restore is waiting on; link
   spells to char-sheet's library only after the backup, and report only imports that worked.

## Phase 2: pictures straight from char-sheet (decided by the user)

1. New setting `CHARSHEET_PUBLIC_URL` (production: `https://dnd.kimse.me`); the character screen links to
   `<public url>/uploads/...` directly. cc's picture proxy routes go.
2. Backups keep the picture list (names, portrait) for reference, no bytes; Restore and Upload no longer touch
   char-sheet's pictures; backup files carry no pictures (older files with pictures still import: pictures ignored).
3. ~~Existing stored picture bytes~~: out of this plan (decision 3); new backups simply stop adding to them.
4. **Books admin only (decision 4):** import and delete need the admin; the Books page shows them read-only to DMs.

## Phase 3: small fixes

- Pages: disable buttons while a request runs (one shared helper); settings drop removed books (and the server
  cleans settings when a book is deleted); Download backup file checks the answer first; confirm window focuses
  Cancel; after-restore note shown once, scroll only on first load; level-up spell loading shows errors; outdated
  texts fixed (level up's "adds only the changes", "had no copy", print "Exported", "only button").
- Rules: 1/3-caster spell levels; ASI check only on raised scores; Resilient makes the save proficient.
- Server: cookie parsing never throws; compression 1.8.2 and qs updates (pinned); uploaded backup files validated
  like a build and the list route tolerant of a bad row; error codes only for errors meant for people; a char-sheet
  401 signs the person out with a message; closed campaigns drop their live sessions at once.

## Phase 4: operations and documents (prepared, not released)

- cc listens on `127.0.0.1` (new `HOST` setting); `engines` node >= 22.12 and a start-up check.
- Forward each person's address to char-sheet (`X-Forwarded-For`, cc trusting Caddy on loopback): ends the shared
  lockout. No char-sheet change.
- `tools/deploy`: upload from `git archive HEAD` (refuse a dirty tree), list server files git no longer has;
  a systemd unit file for cc (installing it is the user's server step); deploy.md health check on
  https://cc.kimse.me.
- Documents: project.md decisions of 2026-11-20, roadmap, README, architecture, deploy.md. Version 0.1.0 and dated
  changelog only at the release the user approves.

## Phase 5: rules additions (done, not released)

Tough, Alert, Dwarven Toughness, Draconic Resilience; feat prerequisites checked; Origin and Fighting Style feats at
ASI levels and the Epic Boon choice; multiclass armor and weapons; subclass matched by name in multiclass sheets;
Fighting Style picks; Monk and Barbarian speed; cantrip and spell swaps; Weapon Mastery.

## How each phase is checked

Every change gets tests first (they fail before, pass after); the full suite and the page-script parse check stay
green; the real-data replay shows no false differences; pages are looked at on phone width against the fake
char-sheet, and against a local char-sheet started on a copy of its data in a scratch folder (char-sheet's own files
untouched). Then the user decides on a release.

## Decisions (user, 2026-11-20)

1. **Bonuses: keep them as per-field bonuses** (phase 1.4 as written).
2. **A pull that finds another level or class: always take char-sheet's.** cc replaces its copy automatically, a
   backup of cc's copy first, and the details must be confirmed again before levelling up. (Replaces the
   "report and offer Download/Send" idea in phase 1.2: the change is the backup, so nothing is lost.)
3. **Old picture copies in backups: out of this plan.** The user clears them manually; phase 2.3 is dropped.
4. **Importing and deleting books: admin only.** DMs keep choosing which imported books their campaign allows.
5. **Start with phases 0–1**, then the rest. Nothing is uploaded, committed or pushed.
