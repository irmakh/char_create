// Written by Irmak Hakman — 2026-11-20 07:50
// char-sheet's own spell code, so the spells cc puts on a sheet are exactly what char-sheet itself makes.
// vendor/charsheet-spell-data.js is an unchanged copy of char-sheet's public/js/lib/spell-data.js (a classic
// script without DOM, which char-sheet also runs in a vm for its tests). When char-sheet changes that file, copy it
// again (tools/manifest.md notes this).

import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('./vendor/charsheet-spell-data.js', import.meta.url), 'utf8');
const ctx = vm.createContext({});
vm.runInContext(`${code}\n;globalThis.__cs = { spellFrom5e, normalizeSpell, spellClasses };`, ctx);
export const { spellFrom5e, normalizeSpell, spellClasses } = ctx.__cs;

// The fields char-sheet's library replaces on a linked spell (char-sheet scripts/import_spells.mjs, LIB_FIELDS).
const LIB_FIELDS = ['level', 'school', 'cast', 'castText', 'range', 'duration', 'conc', 'ritual', 'v', 's', 'm', 'material'];

// Classes a spell is on: char-sheet's library rows carry classes.fromClassList; cc's 5etools copies carry _classes.
export function classesOf(raw) {
  const names = new Set(spellClasses(raw || {}));
  for (const c of (raw && raw._classes) || []) if (c && c.name) names.add(c.name);
  return [...names];
}

/**
 * A sheet spell as char-sheet's "Add from library" makes it (spellFrom5e), plus the player's state:
 * prepared, and the source (the character's class when the spell is on its list; a subclass for subclass spells).
 * opt: { libId, prepared, always, source: { kind, detail }, extra: { uses, recharge, noSlot, notes } }
 */
export function sheetSpellFrom5e(raw, opt = {}) {
  const s = spellFrom5e(raw, opt.libId || '');
  return normalizeSpell({ ...s, prepared: !!opt.prepared, alwaysPrepared: !!opt.always, source: opt.source || s.source, ...(opt.extra || {}) });
}

/**
 * Links an existing sheet spell to a library row the way char-sheet does (import_spells.mjs linkSpell): the library's
 * facts replace the sheet's (name, book, text, LIB_FIELDS); prepared, notes, uses and source stay. An empty source
 * becomes the character's class when the spell is on that class's list.
 */
export function linkSheetSpell(sp, row, classNames = []) {
  const cur = normalizeSpell(sp);
  // Without the spell's data, only the link is set (nothing on the sheet is replaced with blanks).
  if (!row.data || !row.data.name) return normalizeSpell({ ...cur, libId: row.id });
  const lib = spellFrom5e(row.data, row.id);
  const next = { ...cur, libId: row.id, book: lib.book, name: lib.name, entries: lib.entries, higher: lib.higher };
  for (const f of LIB_FIELDS) next[f] = lib[f];
  if (!cur.source.kind && !cur.source.detail) {
    const on = classesOf(row.data).find((c) => classNames.some((n) => n.toLowerCase() === c.toLowerCase()));
    if (on) next.source = { kind: 'class', detail: on };
  }
  return normalizeSpell(next);
}
