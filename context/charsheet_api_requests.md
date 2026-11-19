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
- **Player flow (decided 2026-11-19):** the DM creates an empty character slot (POST, DM only) and gives it to a
  player; the player signs in to that slot (or sets its first password), builds the character in cc, and cc saves it
  with PUT. This works with the API as it is.

## Requests

### 1. Login lockout sees every cc user as one address — [needed]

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
