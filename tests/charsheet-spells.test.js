// Written by Irmak Hakman — 2026-11-20 06:20
// Linking a sheet spell to char-sheet's library works the way char-sheet's own linking does.
import { describe, it, expect } from 'vitest';
import { linkSheetSpell, sheetSpellFrom5e } from '../server/lib/charsheet-spells.js';

const raw = {
  name: 'Shield', source: 'XPHB', page: 316, level: 1, school: 'A',
  time: [{ number: 1, unit: 'reaction', condition: 'when you are hit' }], range: { type: 'point', distance: { type: 'self' } },
  components: { v: true, s: true, m: 'a shield' }, duration: [{ type: 'timed', duration: { type: 'round', amount: 1 } }],
  entries: ['An imperceptible barrier of magical force protects you.'], classes: { fromClassList: [{ name: 'Wizard', source: 'XPHB' }] },
};

describe('char-sheet spell linking', () => {
  it('library facts replace the sheet copy; prepared, notes and source stay', () => {
    const out = linkSheetSpell({ name: 'shield', level: 1, prepared: true, notes: 'mine', source: { kind: 'feat', detail: 'X' } }, { id: 'lib-1', data: raw }, ['Wizard']);
    expect(out).toMatchObject({ libId: 'lib-1', name: 'Shield', prepared: true, notes: 'mine', v: true, s: true, m: true, material: 'a shield' });
    expect(out.book).toMatch(/^XPHB/);
    expect(out.source).toEqual({ kind: 'feat', detail: 'X' });
  });

  it('an empty source becomes the class when the spell is on its list', () => {
    expect(linkSheetSpell({ name: 'Shield' }, { id: 'l', data: raw }, ['Wizard']).source).toEqual({ kind: 'class', detail: 'Wizard' });
  });

  it('without library data only the link is set, nothing is blanked', () => {
    const out = linkSheetSpell({ name: 'Shield', level: 1, prepared: true }, { id: 'l', data: null });
    expect(out).toMatchObject({ libId: 'l', name: 'Shield', level: 1, prepared: true });
  });

  it('a new sheet spell is made like char-sheet "Add from library"', () => {
    const s = sheetSpellFrom5e(raw, { libId: 'l', prepared: true, source: { kind: 'class', detail: 'Wizard' } });
    expect(s).toMatchObject({ name: 'Shield', libId: 'l', prepared: true, alwaysPrepared: false, level: 1 });
  });
});
