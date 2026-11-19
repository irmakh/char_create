# Roadmap

## Done

- 2026-11-19: Project initialized: GOTCHA layout, memory tools, `dev` container (Node + Python), local git repo.
- 2026-11-19: UI/UX mockup approved (https://claude.ai/artifact/Kc5vZpysBjCePyfaPGQcWN).
- 2026-11-19: First working app (not released yet, version 0.0.1):
  - Sign-in through char-sheet (campaign + DM or character password + char-sheet captcha), first-password setup.
  - Characters list; DM character slots in char-sheet; send to / download from char-sheet.
  - Books: 2024 list from 5etools data (Universes Beyond left out), in-memory import, `_copy` resolution.
  - Campaign settings (HP method, ability methods, multiclassing, feats, allowed books).
  - Homemade feats and backgrounds (DM), offered in creation and level up.
  - Creation wizard (9 steps, server-checked) and level up (multiclass rule, subclass, ASI/feat, spells, HP).
  - Theme and UI size picker from char-sheet (21 templates, 6 sizes), remembered per browser.

## Next

1. The user tries it at http://localhost:3100 against the local char-sheet; fix what comes up.
2. char-sheet request 1 (lockout address) — the user, in char-sheet.
3. Goals for running the app and releasing (ask before writing goals).
4. Later: wizard equipment as real items, multiclass proficiencies, a level-up undo, Rogue/Ranger expertise and other
   per-class choices (Fighting Style, Weapon Mastery, Warlock invocations, Metamagic).
