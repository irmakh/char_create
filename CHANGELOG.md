# Changelog

All releases, newest first. Each entry is dated and numbered by `version` in `args/app.yaml`.

## Unreleased

- 2026-11-20: Feat descriptions while choosing. The chosen feat's rules text (or a homemade feat's Benefits) shows under the feat list in the creation wizard (species origin feat, and the background's feat) and in level up. A "Read all feats" list lets you open any feat on offer to read it and choose it from there.
- 2026-11-20: Creation wizard: a new "Origin feat" step for the choices a background or origin feat asks for. That covers tools (Crafter, Musician, a background's artisan tool, instrument or gaming set), Skilled's three skills or tools, and Magic Initiate's spell list, spellcasting ability, two cantrips and one level 1 spell. Rogues choose their two level-1 Expertise skills in the Skills step. Level up: a feat's tools (Chef, Poisoner) and spells (Fey-Touched, Telekinetic…) are added too. Feat spells go to char-sheet always prepared with the feat as their source; a spell the feat lets you cast without a slot gets one use per Long Rest. New tools are added to the sheet's tool text.
- 2026-11-20: Sends to char-sheet now write only the changed fields, using char-sheet's partial save. char-sheet then tells every open copy of the sheet which fields changed, and those copies reload them straight away, so an open sheet no longer saves its old values back over cc's change.

- 2026-11-20: Spells sent to char-sheet are built and linked with char-sheet's own spell code: linked spells take the library's name, book, text, casting time, range, components and duration like char-sheet's own linking; prepared, notes and source stay; spells on the class list get the class as source, subclass spells the subclass (always prepared).
- 2026-11-19: First working version: sign-in with char-sheet passwords, characters list and DM character slots,
  2024 book import from 5etools, campaign settings, homemade feats and backgrounds, the creation wizard, level up,
  sending characters to and downloading them from char-sheet, and char-sheet's theme and size picker.
- 2026-11-19: Project initialized (GOTCHA framework layout, dev container, memory tools). No app yet.
