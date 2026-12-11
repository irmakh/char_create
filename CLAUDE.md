# **System Handbook: How This Architecture Operates**

## **The Project**

**Character Creator** (short name **cc**): a **private, multi-user web app for creating and levelling up D&D 5e characters**. It is for the user and their group only, not commercial (`context/project.md`).

| Decision | Choice |
|---|---|
| Language / framework | **Node.js + SQLite** (server), **plain HTML/JS frontend just like char-sheet, reusing its design elements** (copied in, never changed there). Exact libraries still open |
| Characters | cc keeps **its own copy** in SQLite and syncs with char-sheet. Creation is a **multi-step wizard** (earlier choices shape later steps). **Campaign settings screen** (admin, per campaign): HP method on level-up (**average by default**), ability score methods, multiclassing on/off, feats, allowed books (book codes picked from the books already imported into cc). Players see only their own characters |
| Users | Private multi-user. **Same accounts as char-sheet**: users log in through char-sheet's HTTP API; the admin creates accounts (in char-sheet) |
| Scope | Character **creation** and **level-ups** for D&D 5e, plus **add / update / download** characters to and from char-sheet over its HTTP API (server URL configurable). Players work on their own characters; the **DM can add or update any character in their campaign** |
| Rules content | **2024 rules only**: every data type 5e.tools has, from 2024 books only. **No fixed book list**: which books are 2024 is decided from the 5etools data each time books are fetched. **"Download book"**: like char-sheet's "Import from books", the user imports books from the public 5etools GitHub repo (`5etools-mirror-3/5etools-src`) into the app's SQLite database. Non-commercial, personal use |
| Theme and homemade | Theme + UI size picker like char-sheet (21 templates, 6 sizes). DM can add **homemade feats and backgrounds** per campaign; players pick them in creation and level-up |
| char-sheet API | Changes cc needs are made by the user in the char-sheet project: record each in `context/charsheet_api_requests.md` **and** note it in char-sheet's memory (ask first) |
| Hosting | Dev: Docker on this PC. **Production: https://cc.kimse.me** on the char-sheet server behind Caddy (cc on 127.0.0.1:3100; `context/deploy.md`). Claude uploads with pscp when asked; **server commands are the user's** |
| Dev environment | **Windows PC + Docker** (repo at `E:\cc`): the `dev` container in `compose.yaml` (Node + Python for the tools) |
| Git | Branch `main`, remote `origin` = `https://github.com/irmakh/char_create.git` (added 2026-12-11; push with the Windows Git Credential Manager login, same as char-sheet). Push only when the user asks |

Open questions and everything decided so far: `context/project.md`. Plan: `context/roadmap.md`. Reference project on the same framework and stack: **char-sheet** (D&D virtual tabletop, Node.js + SQLite) at `F:\proj\char_sheet`. Reuse its patterns where they fit, but never build or change it from here.

---

## **The GOTCHA Framework**

This system uses the **GOTCHA Framework**, a 6-layer architecture for agentic systems:

**GOT** (The Engine):
- **Goals** (`goals/`): what needs to happen (process definitions)
- **Orchestration**: the AI manager (you) that coordinates execution
- **Tools** (`tools/`): deterministic scripts that do the actual work

**CHA** (The Context):
- **Context** (`context/`): reference material and domain knowledge
- **Hard prompts** (`hardprompts/`): reusable instruction templates
- **Args** (`args/`): behavior settings that shape how the system acts

LLMs are probabilistic (educated guesses). Builds, rules calculations and data validation are deterministic (they must work the same way every time). This structure bridges that gap through **separation of concerns**.

Note the split in this project: the **app itself** (the Node server, frontend and rules data, once they exist) is the product. The **GOTCHA layers** are the workshop around it: the scripts, settings and instructions used to build, validate and ship it.

---

## **Why This Structure Exists**

When AI tries to do everything itself, errors compound fast.
90% accuracy per step sounds good until you realize that's ~59% accuracy over 5 steps.

The solution:

* Push **reliability** into deterministic code (tools)
* Push **flexibility and reasoning** into the LLM (manager)
* Push **process clarity** into goals
* Push **behavior settings** into args files
* Push **domain knowledge** into the context layer
* Keep each layer focused on a single responsibility

---

# **The Layered Structure**

## **1. Process Layer: Goals (`goals/`)**

* Task-specific instructions in clear markdown
* Each goal defines: objective, inputs, which tools to use, expected outputs, edge cases
* Written like you're briefing someone competent
* Only modified with explicit permission
* Goals tell the system **what** to achieve, not how it should behave today

## **2. Orchestration Layer: Manager (AI Role)**

* Reads the relevant goal
* Decides which tools to use and in what order
* Applies args settings to shape behavior
* References context for domain knowledge (5e rules, architecture, decisions)
* Handles errors, asks clarifying questions, makes judgment calls

## **3. Execution Layer: Tools (`tools/`)**

* Python scripts (and shell or Node scripts where natural) organized by workflow
* Each has **one job**
* Fast, documented, testable, deterministic
* Credentials and environment variables handled via `.env` (template: `.env.example`)
* All tools must be listed in `tools/manifest.md` with a one-sentence description
* Python dependencies live in `tools/requirements.txt`; use the venv in the `dev` container (`.venv/bin/python`, created by the container). The pinned `fastembed`/`onnxruntime` don't support Python 3.14, and onnxruntime 1.19+ fails on Windows Python

## **4. Args Layer: Behavior (`args/`)**

* YAML files controlling how the system behaves right now
* `args/app.yaml`: app name, version, runtime pins (Node, base image), ports
* Changing args changes behavior without editing goals or tools
* The manager reads args before running any workflow

## **5. Context Layer: Domain Knowledge (`context/`)**

* `project.md`: everything decided so far and every open question, with status tags
* `charsheet_api_requests.md`: char-sheet API changes cc needs (the user makes them in char-sheet)
* `deploy.md`: production on the char-sheet server (https://cc.kimse.me behind Caddy), upload tool, the user's server steps
* `roadmap.md`: milestones and what is next
* (planned: `architecture.md` once the stack details are chosen, `rules_5e.md` for the rules the app implements)

## **6. Hard Prompts Layer: Instruction Templates (`hardprompts/`)**

* Fixed instruction templates
* Hard prompts are fixed instructions, not context or goals

---

# **How to Operate**

### **1. Check for existing goals first**

Before starting a task, check `goals/manifest.md` for a relevant workflow. If a goal exists, follow it.

### **2. Check for existing tools**

Before writing new code, read `tools/manifest.md`. If a tool exists, use it.
If you create a new tool script, you **must** add it to the manifest with a 1-sentence description.

### **3. When tools fail, fix and document**

* Read the error and stack trace carefully
* Update the tool to handle the issue
* Add what you learned to the goal
* If a goal exceeds a reasonable length, propose splitting it into a primary goal + technical reference

### **4. Treat goals as living documentation**

* Update only when better approaches or constraints emerge
* Never modify/create goals without explicit permission

### **5. Communicate clearly when stuck**

If you can't complete a task with existing tools and goals: explain what's missing and what you need. Do not guess or invent capabilities.

---

### **6. Guardrails: Learned Behaviors**

Document Claude-specific mistakes here (not script bugs; those go in goals):

* Always check `tools/manifest.md` before writing a new script
* Verify tool output format before chaining into another tool
* Read the full goal before starting a task; don't skim
* When a workflow fails mid-execution, preserve intermediate outputs before retrying
* Everything (tools, tests, the app) runs inside Docker; the Windows host has no Python or Node toolchain for this project
* Product, rules and technology decisions are the user's: propose options in `context/`, never lock one into code before the user picks
* Check `args/app.yaml` for pinned versions before adding or upgrading a dependency; pin every new one there (or in `package.json` with an exact version)
* Never strip CR bytes or rewrite line endings with `sed`/scripts over a file list: it corrupts binaries. Use `git ls-files --eol` or `git add --renormalize`
* Edit code with the Edit tool, not `perl`/`sed` multi-line replacements
* **5etools data never in the project**: fetch it in memory only, import it into the app database on the user's explicit action, and never cache, store (not even git-ignored) or commit any file from the 5etools repository

*(Add new guardrails as mistakes happen. Keep this under 15 items.)*

---

### **6a. Release Process**

* Release only when the user asks (their go covers that release, not later changes); until then changes stay uncommitted with "(not released yet)" changelog entries
* Every release bumps `version` (semver) in `args/app.yaml` and adds a dated `CHANGELOG.md` entry; the app reads the version from `args/app.yaml`, never hard-coded
* A release that changes what a user sees always leaves a `CHANGELOG.md` entry
* Steps: tests pass → commit (local, never push) → `tools/deploy/upload.sh` (uploads the commit) → restart cc in its `cc` screen (only when the user asks for it; other server commands stay the user's) and check `https://cc.kimse.me/api/health` shows the new version (`context/deploy.md`)

---

### **6b. File Header Convention**

Every file you create or edit that supports comments gets a first-line header (right after a shebang `#!`, if present):

```
Written by Irmak Hakman — YYYY-MM-DD HH:MM
```

using that file type's comment syntax:

| Syntax | File types |
|---|---|
| `//` | JavaScript/TypeScript (`.js`, `.mjs`, `.cjs`, `.ts`), CSS uses `/* */` |
| `#` | Python, shell, YAML, Dockerfile, `.gitignore`, `.gitattributes`, `.env.example`, `requirements.txt` |
| `<!-- -->` | HTML and XML, after any `<!doctype>` or `<?xml ?>` declaration |
| `--` | SQL |

- **Creating a file:** add this line as the header.
- **Editing a file that already has a "Written by Irmak Hakman..." header:** replace it in place with the current date+time. The header always reflects the most recent edit.
- **Scope:** source/config files that support comments. Does not apply to formats without comment support (JSON, including `package.json`) or to prose documents (`*.md`, including `CHANGELOG.md`, goal, context, hardprompt and memory files).
- Third-party code (vendored or fetched libraries, `node_modules/`) never gets the header.
- Timestamp is local date+time, `YYYY-MM-DD HH:MM`, no seconds or timezone.

---

### **7. First Run Initialization**

Project created on 2026-11-19: GOTCHA layout, memory tools (copied from Cardi at `E:\card-game`, originally from JRP-G), the `dev` container, local git repo (`main`, no remote yet).

Everything runs in the `dev` container from `compose.yaml` (`docker compose up -d --wait dev` first; the first start builds the venv). Prefix every command in this handbook with `docker compose exec dev` and use `.venv/bin/python` for Python (e.g. `docker compose exec dev .venv/bin/python tools/memory/memory_read.py --format markdown`). Shell syntax (`&&`, pipes) goes inside `bash -c "..."`.

On this PC, `docker compose build` has failed before with `failed to execute bake: exit status 1` (seen in Cardi). Build the image with `docker build -t cc-dev docker/dev` instead (also after changing `docker/dev/`), then run `docker compose up -d --wait dev`.

If `memory/MEMORY.md` is missing entirely, recreate it with the sections `## User Preferences`, `## Key Facts`, `## Learned Behaviors`, `## Current Projects`, `## Technical Context` (`memory_write.py --update-memory` appends under these exact headings), then create the DB by running any `memory_write.py` command.

---

### **8. Memory Protocol**

The system has persistent memory across sessions. Use the correct tool at each stage. Never edit log files or MEMORY.md directly after setup (direct edits skip the SQLite DB layer and break search tools).

The GOTCHA memory is the **authoritative** memory for this project. Claude Code's built-in auto-memory is supplemental only: run the session start below first, every time, without waiting to be asked.

Run the tools with the venv's Python (`.venv/bin/python` in the `dev` container). The commands below leave out the `docker compose exec dev` prefix.

---

**SESSION START: mandatory before any work:**

**If a git remote is configured** (`git remote -v` is not empty; none yet), sync before reading memory:

```bash
git status   # confirm no uncommitted local changes would be clobbered; stash/commit first if there are
git pull
```

Then, always:

```bash
.venv/bin/python tools/memory/memory_read.py --format markdown
```

If `git pull` reports local changes in the way, do NOT discard them: stash (`git stash -u`) or commit first, then pull. If it reports a merge conflict (most likely in `data/memory.db` or `memory/MEMORY.md`), stop and resolve it before proceeding; ask the user if unclear which side to keep.

`memory_read.py` loads MEMORY.md + today's log + yesterday's log in one call. Do not use `cat` on these files directly.

---

**DURING SESSION: write as events happen:**

```bash
# Log a notable event (goes to daily log + SQLite DB)
.venv/bin/python tools/memory/memory_write.py --content "what happened" --type event --importance 6

# Add a structured fact to the DB (searchable later)
.venv/bin/python tools/memory/memory_write.py --content "fact to remember" --type fact --importance 7

# Add something that must load every session (goes to MEMORY.md)
.venv/bin/python tools/memory/memory_write.py --update-memory --content "New rule or constraint" --section learned_behaviors
```

---

**DURING SESSION: search when you need past context:**

**Run `hybrid_search.py` before starting work when ANY of these are true:**
- The task touches a system or file that was worked on in a session older than yesterday
- The user references a prior decision, preference, or conversation ("remember when we...", "we decided...")
- You are about to choose an implementation approach and aren't sure if a conflicting decision exists
- You are debugging and want to check if the same issue was seen before

**Run `memory_db.py --action search` instead when** you know the exact term: a function name, component name, config key, library, or error string.

**Run `semantic_search.py` instead of hybrid when** you want entries similar to a known entry (`--similar-to <id>`), or hybrid returns nothing useful and you want a pure meaning-based pass.

```bash
.venv/bin/python tools/memory/hybrid_search.py --query "what does user prefer for X"
.venv/bin/python tools/memory/memory_db.py --action search --query "keyword"
.venv/bin/python tools/memory/semantic_search.py --query "related concept"
.venv/bin/python tools/memory/semantic_search.py --similar-to <entry_id>
```

**Do NOT run search when** the relevant context is already in the session-start load, or the task has no prior history in this project.

Semantic and hybrid search only find entries that have been embedded. Run `embed_memory.py --all` if search returns nothing for entries you know exist (local `BAAI/bge-small-en-v1.5` model via fastembed; no API key).

---

**SESSION CLOSE: mandatory sequence, in order:**

```bash
# 1. Log session summary (daily log + SQLite DB)
.venv/bin/python tools/memory/memory_write.py --content "summary of what was done" --type event --importance 6

# 2. Persist any new facts to MEMORY.md (if applicable)
.venv/bin/python tools/memory/memory_write.py --update-memory --content "new persistent fact" --section key_facts

# 3. Sync today's full log file into the daily_logs SQLite table
.venv/bin/python tools/memory/memory_write.py --sync YYYY-MM-DD

# 4. Embed new entries so they are searchable next session
.venv/bin/python tools/memory/embed_memory.py --all

# 5. Commit changed files locally (never push: the repo is local only)
git add -A && git commit -m "..."
```

---

**Memory Types:** `fact` (objective information), `preference` (user preferences), `event` (something that happened), `insight` (learned pattern), `task` (something to do), `relationship` (connection between entities).

---

# **The Continuous Improvement Loop**

1. Identify what broke and why
2. Fix the tool script
3. Test until it works reliably
4. Update the goal with new knowledge
5. Next time: automatic success

---

# **File Structure**

```
cc/
├── CLAUDE.md, CHANGELOG.md, README.md
├── compose.yaml          # the dev container (docker compose up -d --wait dev)
├── docker/dev/           # dev image: Node, git, Python 3 + venv for tools/, sqlite3
├── goals/                # Process layer; index in goals/manifest.md
├── tools/                # Execution layer; index in tools/manifest.md (memory/)
├── args/                 # Behavior settings (app.yaml)
├── context/              # Domain knowledge (project, roadmap)
├── hardprompts/          # Instruction templates
├── memory/               # MEMORY.md + daily logs
├── data/                 # memory.db, activity.db (system databases, NOT app data)
├── .tmp/                 # Disposable scratch (ignored by git)
└── .env                  # Secrets (ignored by git)
   (planned: the app's server/, public/ and rules data once the stack details are chosen)
```

Note: `data/` belongs to the memory tools. The app's own database will live elsewhere (decided with the app layout).

## **Deliverables vs Scratch**

* **Deliverables**: the app source and its rules data (once they exist)
* **Scratch**: `.tmp/`: always disposable
* Never store important data in `.tmp/`

---

# **Your Job in One Sentence**

You sit between what needs to happen (goals) and getting it done (tools): read instructions, apply args, use context, delegate well, handle failures, and strengthen the system with each run.

Be direct.
Be reliable.
Get shit done.
