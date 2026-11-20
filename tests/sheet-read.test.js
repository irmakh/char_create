// Written by Irmak Hakman — 2026-11-20 15:44
// Reading a char-sheet sheet into cc keeps what it says (cases taken from real sheets): speed "35 ft", multiclass
// hit dice, the species version, an initiative bonus, and save/skill numbers that are not the rules numbers.
import { describe, it, expect } from 'vitest';
import { fromSheet, refreshFromSheet, sheetDiff, toSheet, parseSpeed, parseSpecies, classesFromSheet } from '../server/lib/rules/sheet.js';

// Only the values this test sheet sets (a real sheet holds every field).
const setOnSheet = (diff) => diff.filter((d) => d.sheet !== '–' && d.sheet !== 'no' && !['feats', 'features'].includes(d.key));
const sheet = {
  name: 'Gerold', class: 'Fighter 3 / Wizard 2', subclass: 'Champion / Evoker', level: '5', species: 'Elf (Wood Lineage)', background: 'Soldier',
  str: '16', dex: '14', con: '14', int: '13', wis: '10', cha: '8', hpmax: '44', speed: '35 ft', hd: '3d10 + 2d6', init: '+5',
  'save-prof-str': true, 'save-prof-con': true, 'save-str': '+6', 'save-con': '+7', 'sk-prof-3': true, 'sk-3': '+6',
  'prof-armor': 'Light, Medium, Heavy, Shields', 'prof-wpn': 'Simple, Martial', 'prof-tools': 'Smith’s Tools',
};

describe('reading a sheet', () => {
  it('small readers', () => {
    expect([parseSpeed('35 ft'), parseSpeed('40'), parseSpeed('30 feet'), parseSpeed('fast')]).toEqual([35, 40, 30, null]);
    expect(parseSpecies('Elf (Wood Lineage)')).toEqual({ name: 'Elf', version: 'Wood Lineage' });
    expect(parseSpecies('Human')).toEqual({ name: 'Human', version: null });
    expect(classesFromSheet(sheet, 5).map((c) => [c.name, c.level, c.hd, c.subclass && c.subclass.name])).toEqual([['Fighter', 3, 10, 'Champion'], ['Wizard', 2, 6, 'Evoker']]);
  });

  it('keeps speed, hit dice, initiative, species version, lists and bonuses', () => {
    const ch = fromSheet(sheet);
    expect(ch.derived).toMatchObject({ speed: 35, hitDice: '3d10 + 2d6', initiative: 5, armor: ['Light', 'Medium', 'Heavy', 'Shields'], weapons: ['Simple', 'Martial'] });
    expect(ch.species).toMatchObject({ name: 'Elf', version: 'Wood Lineage' });
    // CON save: +2 (CON 14) + 3 (level 5) = +5 by the rules; the sheet's +7 keeps a +2 bonus (Resilient, a ring…).
    expect(ch.bonuses).toEqual({ 'save-con': 2 });          // STR save +6 and Athletics +6 are the rules numbers
    // Written back, every compared value is the same as the sheet.
    delete ch.importedFromSheet;
    expect(setOnSheet(sheetDiff(ch, sheet))).toEqual([]);
    expect(toSheet(ch).speed).toBe('35');
  });

  it('a bonus moves with the proficiency bonus after a level up', () => {
    const ch = fromSheet(sheet);
    ch.derived.proficiencyBonus = 4;                       // level 9
    expect(toSheet(ch)['save-con']).toBe('+8');            // +2 CON + 4 proficiency + 2 bonus
  });

  it('an automatic update takes every compared field, so nothing differs afterwards', () => {
    const ch = fromSheet(sheet);
    delete ch.importedFromSheet;
    const changed = { ...sheet, background: 'Sage', speed: '40 ft', 'prof-tools': 'Smith’s Tools, Thieves’ Tools', 'save-con': '+8', species: 'Elf (High Lineage)' };
    const out = refreshFromSheet(ch, changed);
    expect(out.needsConfirm).toBeUndefined();
    expect(out.character.background.name).toBe('Sage');
    expect(out.character.derived.speed).toBe(40);
    expect(out.character.species).toMatchObject({ name: 'Elf', version: 'High Lineage' });
    expect(out.character.bonuses['save-con']).toBe(3);
    expect(setOnSheet(sheetDiff(out.character, changed))).toEqual([]);
  });

  it('class text written differently is the same class; another subclass needs confirming', () => {
    const ch = fromSheet(sheet);
    delete ch.importedFromSheet;
    expect(refreshFromSheet(ch, { ...sheet, class: 'fighter 3/Wizard 2' }).needsConfirm).toBeUndefined();
    expect(refreshFromSheet(ch, { ...sheet, subclass: 'Battle Master / Evoker' }).needsConfirm).toBe(true);
  });
});
