# Roadmap

## Done

- 2026-11-19: Project initialized: GOTCHA layout, memory tools, `dev` container (Node + Python), local git repo.
- 2026-11-19: UI/UX mockup approved (https://claude.ai/artifact/Kc5vZpysBjCePyfaPGQcWN).
- 2026-11-19: First working app (version 0.0.1): sign-in through char-sheet, characters list, DM character slots,
  books from 5etools (2024 only), campaign settings, homemade feats and backgrounds, creation wizard, level up,
  theme and size picker.
- 2026-11-19: **Production at https://cc.kimse.me** on the char-sheet server, behind Caddy (`deploy.md`).
- 2026-11-20 (released): live sync with char-sheet over its websocket; complete backups; Send only by its button on a
  new character screen (now or a backup, phone first, unsent changes listed); backups only before a Send, with
  backup files; admin closing campaign logins; "In sync" only when every value is the same; max HP only.
- 2026-11-20: Review of the whole project (https://claude.ai/artifact/P3xWRr4nxV1ANasimMb9Jq) and the fix plan
  (`fix_plan.md`).
- 2026-11-20 (released in 0.1.0): fix plan phases 0–4: database copy before upgrades, one queue per character,
  sheet reading that keeps speed, hit dice, initiative and species version, save/skill bonuses, full automatic
  updates, backup before taking a changed level or class, pictures straight from char-sheet, books admin only, the
  small page fixes, three rules fixes, security updates, cc on 127.0.0.1 with each person's address passed to
  char-sheet's sign-in, upload from a commit, a systemd unit, documents brought up to date.
- 2026-11-20 (released in 0.1.0): fix plan phase 5, rules additions: Tough, Alert, Dwarven Toughness and
  Draconic Sorcery hit points, Monk and Barbarian speed, feat prerequisites, Origin and Fighting Style feats at ASI
  levels and the Epic Boon, Fighting Style and Weapon Mastery in creation and level up, multiclass armor and weapons,
  subclasses matched by name, replacing a cantrip or spell on a level up.

- 2026-11-20 (released in 0.2.0): mobile-first UI/UX (proposal: https://claude.ai/artifact/Sxizx9QjVLXpW87HdVzoRN): phone
  header and bottom tab bar, character tabs with Send, level-up and wizard bottom bars, settings switches, list
  chips and ⋯ menus, toasts, sign-in polish.

## Next

1. Optionally: run cc as the systemd service (`deploy.md`), the user's server step.
2. Goals for running the app and releasing (ask before writing goals).
3. Later: wizard equipment as real items, a level-up undo, Warlock invocations, Metamagic, a bulk character read
   from char-sheet for a faster Characters list (would need a char-sheet change: ask first).
