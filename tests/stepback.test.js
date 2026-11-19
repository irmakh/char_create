// Written by Irmak Hakman — 2026-11-20 05:40
// A send of a copy at a lower level without a version snapshot: what the removed levels brought comes off the
// sheet; the sheet's own text and spells stay.
import { describe, it, expect } from 'vitest';
import { levelUpDelta } from '../server/lib/rules/sheet.js';

const ch = (level, extra = {}) => ({
  classes: [{ name: 'Fighter', level: Math.min(level, 3), hd: 10, subclass: level >= 3 ? { name: 'Eldritch Knight' } : null }, ...(level > 3 ? [{ name: 'Rogue', level: level - 3, hd: 8 }] : [])],
  abilities: { scores: { str: 15, dex: 14, con: 14, int: 10, wis: 12, cha: 8 } },
  derived: { level, hpMax: 10 + 6 * (level - 1), proficiencyBonus: 2, features: [] },
  skills: ['Athletics', ...(level > 3 ? ['Stealth'] : [])], expertise: level > 3 ? ['Stealth'] : [],
  feats: [{ name: 'Alert', from: 'char-sheet', fromSheet: true }, ...(level > 3 ? [{ name: 'Grappler', from: 'Level 4' }] : [])],
  spells: { cantrips: level >= 3 ? [{ name: 'Fire Bolt', source: 'XPHB' }] : [], prepared: level > 3 ? [{ name: 'Shield', source: 'XPHB' }] : [], known: [] },
  ...extra,
});

describe('step back without a snapshot', () => {
  it('removes the class, subclass, features, feats, skills and spells of the removed levels', () => {
    const sheet = {
      level: '4', class: 'Fighter 3 / Rogue 1', subclass: 'Eldritch Knight', hpmax: '28', hd: '',
      features: 'My own note\nFighter 3: War Bond\nRogue 1: Expertise',
      feats: 'Alert\nGrappler\n-----------\nLevel 4\n-----------',
      'sk-16': '+6', 'sk-prof-16': true, 'sk-exp-16': true,
      _spells: JSON.stringify([{ name: 'Fire Bolt', level: 0 }, { name: 'Shield', level: 1 }, { name: 'My Spell', level: 1 }]),
    };
    const out = levelUpDelta(sheet, ch(4), ch(3), []);
    expect(out.sheet).toMatchObject({ level: '3', class: 'Fighter', subclass: 'Eldritch Knight', hpmax: '22', 'sk-prof-16': false, 'sk-exp-16': false, 'sk-16': '+2' });
    expect(out.sheet.features).toBe('My own note\nFighter 3: War Bond');
    expect(out.sheet.feats).toBe('Alert');
    expect(JSON.parse(out.sheet._spells).map((s) => s.name)).toEqual(['Fire Bolt', 'My Spell']);
  });

  it('a subclass that is gone comes off the subclass text', () => {
    const out = levelUpDelta({ level: '3', class: 'Fighter', subclass: 'Eldritch Knight', hpmax: '22' }, ch(3), ch(2), []);
    expect(out.sheet.subclass).toBe('');
    expect(out.changes).toContain('removed subclass: Eldritch Knight');
  });
});
