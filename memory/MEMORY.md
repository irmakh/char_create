# Persistent Memory

> Loaded every session by tools/memory/memory_read.py. Never edit by hand after setup: use
> `memory_write.py --update-memory --section <name>`.

## User Preferences

- The user (Irmak Hakman) uses the GOTCHA framework across projects; its memory protocol runs first at every session start, before Claude's auto-memory.
- All tools, tests and the app run inside Docker (docker compose exec dev ..., .venv/bin/python). The Windows host has no Python/Node toolchain for this project.
- Product, rules and technology decisions are made with the user: propose options, don't pick. Ask questions freely.
- Conventions kept from other GOTCHA projects: file header line, CHANGELOG + semver per release, commit at session close, memory protocol first.
- Server commands on the production server: the user gave explicit permission on 2026-11-19 for the first-deploy commands (iptables, certbot with a short char-sheet stop, key perms, npm ci, start in screen cc). That permission was for those commands; for new server commands (restarts, renewals, changes) ask again first. Uploads with tools/deploy/upload.sh may be run when the user asks to deploy.
- Before ANY change (level up, send to char-sheet, saving a build) show the changes in a separate confirmation window and require the user to confirm (user, 2026-11-19). Implemented with CC.confirmChanges + server preview (preview:true saves nothing).

## Key Facts

- Character Creator (short name cc): private, non-commercial, multi-user web app for D&D 5e character creation and level-ups. Node.js + SQLite. Local only for now. Created 2026-11-19 at E:\cc.
- Reference project on the same stack/framework: char-sheet at F:\proj\char_sheet (never change it from here).
- Git: local repo, branch main, no remote yet.
- "Download book" = char-sheet's "Import from books": the user imports books from the public 5etools GitHub repo (5etools-mirror-3/5etools-src) into the app's SQLite DB. 5ETOOLS DATA NEVER IN THE PROJECT: fetch in memory only, no cache files, never stored or committed (same rule as char-sheet).
- Git is LOCAL ONLY (user, 2026-11-19): no remote, never push. A remote, if ever added, will be private.
- 2024 RULES ONLY (user, 2026-11-19): import every data type 5e.tools has, from 2024 books only (XPHB, XDMG, XMM...); no 2014 books.
- SAME ACCOUNTS AS CHAR-SHEET (user, 2026-11-19): users log in to cc with char-sheet logins via its HTTP API; the admin creates accounts in char-sheet. cc can add/update/download characters to/from char-sheet and level them up. char-sheet server URL is configurable (local dev http://localhost:3000 now).
- char-sheet API changes cc needs are made by the user in char-sheet later: record each in context/charsheet_api_requests.md AND note it in char-sheet memory with its own tool (ask first).
- DM ROLE (user, 2026-11-19): the DM can add/update (and level up) any character in their campaign; players work on their own characters. Roles follow char-sheet.
- Decided 2026-11-19: players cannot see each other characters; cc keeps its own character copy in SQLite and syncs with char-sheet; creation is a multi-step wizard (earlier choices shape later steps); admin campaign settings screen per campaign (HP method, average by default); frontend plain HTML/JS just like char-sheet, reusing its design elements (copied, never changed there).
- Decided 2026-11-19: app name is Character Creator (cc stays the short name for folder/container/compose). Campaign settings screen covers HP method (average default), ability score methods, multiclassing on/off, feats, allowed books. NO FIXED BOOK LIST: decide which books are 2024 from the 5etools data each time books are fetched; nothing hard-coded.
- Campaign settings allowed books (user, 2026-11-19): chosen by book code from the books already imported into Character Creator; the settings screen never fetches from 5etools.
- Decided 2026-11-19: theme + UI size picker like char-sheet (21 templates, 6 sizes, per person; copy its templates.css/template.js approach). DM can add homemade feats and backgrounds per campaign; players pick them in character creation and level up.
- char-sheet has NO user accounts (2026-11-19): DM password per campaign, password per character, super-admin password. cc login = campaign + DM or character password + char-sheet captcha (shown by cc). DM creates empty character slots for players; player signs in to the slot, builds it in cc, cc PUTs it. Campaign DM manages settings, books, homemade. 2024 books = published >= XPHB date, Universes Beyond excluded. API details: context/charsheet_api_requests.md.
- PRODUCTION (decided 2026-11-19): https://cc.kimse.me:8443 on the char-sheet server 89.168.88.208, app at /home/ubuntu/hdd1/cc (no GOTCHA files), DB /home/ubuntu/hdd1/cc-data/cc.db, HTTPS itself on 8443 (char-sheet holds 443/80), certbot standalone while char-sheet stopped. Claude uploads with tools/deploy/upload.sh (pscp) when asked; ALL server commands are the user (remote md5 check was blocked by permissions). Steps: context/deploy.md.
- Adopt flow (2026-11-19): characters downloaded from char-sheet are confirmed once (class/subclass/levels/scores/HP matched to imported books) on the level-up page, then level up normally. Unmatched feats/backgrounds become HIDDEN homemade drafts (needsDetails) that the user fills in by hand; never invent their details. Push keeps the sheet own Features/Feats text, armor/tool text and expertise. Build character only for bare slots; server refuses a build over a sheet with stats (EXISTS_IN_CHARSHEET) or over downloaded/adopted characters.
- Character versions (2026-11-19): before every change (build, adopt, level up, download, send, restore) cc saves its copy + the char-sheet sheet (character_versions table, migration 3); kept until the DM deletes. History page restores here only, or here and in char-sheet (warns: undoes char-sheet changes since). Manual Save a version now.
- User rules (2026-11-19): never overwrite char-sheet values automatically; a send after level ups only ADDS what the level up brought (level, HP gained on top of sheet max HP, ASI on top of sheet score, new feats/features/spells; profbonus only if raised), using characters.synced_json (last matched copy). If no baseline: refuse (NO_BASELINE). Homemade drafts ONLY when the user ticks them on the confirm screen (names editable).
- char-sheet Feats text format (user, 2026-11-19): feats are blocks separated by ------- lines; first line of a block = feat name, the rest = explanation. cc reads it so, pre-fills homemade Benefits with the explanation, appends new feats as new blocks.
- Players see only the Characters menu (2026-11-19): Books, Homemade and Campaign settings are DM-only (menu, pages and APIs).
- Correction (2026-11-19): char-sheet Feats text style is usually NAME line, then explanation BETWEEN two ------- lines (pairs). Shared reader public/js/lib/feattext.js handles pairs/blocks/lines for server and print; appends in the sheet style; repair.js re-reads stored feats at start-up.
- CADDY LIVE (2026-11-19 16:53 UTC): Caddy systemd service on 443/80; https://cc.kimse.me -> cc 127.0.0.1:3100 (.env PORT=3100, COOKIE_SECURE=1, CHARSHEET_URL=http://127.0.0.1:3000); https://dnd.kimse.me -> char-sheet 127.0.0.1:3000 (PORT=3000, TRUST_PROXY=1, SSL lines commented). Old :8443 redirects. Caddy renews certs. Backups *.before-caddy + dnd-new-bk-20261119-caddy. Rollback in context/deploy.md.
- History/versions are DM-only (2026-11-19): players cannot list, view, save, restore or delete versions; versions are still saved before every change, including players changes.
- Sync before anything (2026-11-19): characters.synced_sheet_hash = fingerprint of the char-sheet sheet at the last sync (migration 5). On list load (after sign-in), before level up/edit/send: if the sheet changed and cc has nothing unsent -> refreshFromSheet pulls scores/HP/skills/spells/feats text into cc (version saved first); level/class changed -> confirm details again; both changed -> no overwrite, notice. Status shown per card + summary.
- FINAL char-sheet Feats format (user example, 2026-11-20): names one per line OUTSIDE dashed sections (e.g. feat1 / feat2*homemade / feat3); a section between two dashed lines is the description of the name just above it. Real sheets also have a name followed directly by its text then one closing dash line; category/prerequisite lines are description. Supersedes earlier pairs/blocks notes. Reader: public/js/lib/feattext.js.
- char-sheet profbonus field is a NUMBER input: write a plain "3", never "+3" (2026-11-20). cc writes it on creation and on every level-up send (when missing/different/not a plain number).
- Level up covers (2026-11-20): subclass spellcasting (1/3 casters: progression on subclass, list from additionalSpells.expanded class=Wizard), subclass-granted spells (additionalSpells prepared/known by class level -> spells.granted, always prepared), multiclass skills (multiclassing.proficienciesGained.skills), expertise parsed from feature text (Bard 2/9, Ranger 2/9, Rogue 1/6, Wizard Scholar 2), feat skills/expertise (skillProficiencies, skillToolLanguageProficiencies, expertise). Known gap: Rogue level-1 Expertise at character creation.
- Owned skills at level up (2026-11-20): Keen Mind/Observant (text: already proficient -> Expertise) offer owned skills, which become Expertise; skill/expertise choices shrink to what is left and never block; fixed skill grants (Boon of Skill) applied automatically.
- Spell library links (2026-11-20): sends set libId on sheet spells by name + book (first word of book, e.g. XPHB p245) from char-sheet GET /api/spells; spells missing from the campaign library are imported (POST /api/spells/import) from cc data first; linked/book-less spells untouched. User asked to REMOVE the lower-level send refusal: deltas are sent in either direction (shown in the confirmation window).
- Older copy sends (user, 2026-11-20): after restoring only the cc copy from a version, the next send writes that version full char-sheet snapshot (ch.restoredFrom), plus level ups made since; cleared after the send. Without a snapshot, a lower-level send removes class/subclass/feature lines/feats (Level N)/skills/spells of the removed levels.

## Learned Behaviors
- Fixture tests are not enough for 5etools: always dry-run new rules code against real data in an in-memory DB (found _versions templates and empty 2024 multiclassing requirements that way, 2026-11-19).

## Current Projects

- Project setup done 2026-11-19. Next: answer the open questions in context/project.md write context/architecture.md for review.
- UI/UX mockup (2026-11-19): https://claude.ai/artifact/Kc5vZpysBjCePyfaPGQcWN (6 screens: Login, Characters, Wizard, Level up, Books, Campaign settings; char-sheet lamplit look). NO APP CODE until the user approves the UI (user, 2026-11-19).
- First working app done 2026-11-19 (unreleased 0.0.1): sign-in, characters/slots, books import, settings, homemade, wizard, level up, char-sheet sync, theme picker. Waiting for the user to try it at http://localhost:3100; then fix findings. Known gaps in context/roadmap.md Next.
- Caddy plan written 2026-11-19 (context/caddy_plan.md): Caddy on 443/80 for dnd.kimse.me -> char-sheet 127.0.0.1:3000 and cc.kimse.me -> cc 127.0.0.1:3100; char-sheet needs only .env (no SSL, PORT=3000, TRUST_PROXY=1, already supported); cc forwards user IP to fix lockout. Nothing done yet; needs user go + chosen time.

## Technical Context

- Memory tools copied from Cardi (E:\card-game); the dev container (cc-dev, node:22.12.0-bookworm + Python venv) builds .venv from tools/requirements.txt.

- App: Express 4 + better-sqlite3 + vitest/supertest (npm needs legacy-peer-deps, .npmrc). Run: docker compose exec -d dev bash -c "node server.js > .tmp/server.log 2>&1" -> http://localhost:3100. char-sheet reached at host.docker.internal:3000. App DB /appdata/cc.db (volume, never in project). Tests fake char-sheet (tests/helpers.js) and 5etools (tests/fivee.js).