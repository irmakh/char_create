// Written by Irmak Hakman — 2026-11-20 08:30
// What feats and backgrounds grant beyond scores: tools (fixed and chosen), Skilled's skills or tools, and spells
// (Magic Initiate); how those land on the char-sheet sheet; tools added on a level-up send.
import { describe, it, expect } from 'vitest';
import { featGrants, toolGrants, checkFeatPicks, parseFilter, matchesFilter } from '../server/lib/rules/featgrants.js';
import { spellFor, levelUpDelta } from '../server/lib/rules/sheet.js';

const lists = { artisan: ["Carpenter's Tools", "Mason's Tools", "Smith's Tools"], instrument: ['Lute', 'Flute'], gaming: ['Dice Set'], other: ["Thieves' Tools", "Poisoner's Kit"] };
const spell = (name, level, cls, extra = {}) => ({ name, source: 'XPHB', level, school: 'V', _classes: [{ name: cls }], time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 60 } }, duration: [{ type: 'instant' }], components: { v: true }, entries: ['Text.'], ...extra });
const spellIndex = [spell('Fire Bolt', 0, 'Wizard'), spell('Light', 0, 'Wizard'), spell('Shield', 1, 'Wizard'), spell('Guidance', 0, 'Cleric'), spell('Bless', 1, 'Cleric')];

const magicInitiate = {
  name: 'Magic Initiate', source: 'XPHB', category: 'O', repeatable: true,
  additionalSpells: ['Cleric', 'Wizard'].map((c) => ({ name: `${c} Spells`, ability: { choose: ['int', 'wis', 'cha'] }, innate: { _: { daily: { 1: [{ choose: `level=1|class=${c}` }] } } }, known: { _: [{ choose: `level=0|class=${c}`, count: 2 }] } })),
  _versions: [{ name: 'Magic Initiate; Wizard', source: 'XPHB', additionalSpells: [{ ability: { choose: ['int', 'wis', 'cha'] }, innate: { _: { daily: { 1: [{ choose: 'level=1|class=Wizard' }] } } }, known: { _: [{ choose: 'level=0|class=Wizard', count: 2 }] } }] }],
};

describe('feat grants', () => {
  it('reads tools: fixed (Chef), a list to choose from (Crafter) and "any" kinds (Musician, a background gaming set)', () => {
    expect(toolGrants([{ "cook's utensils": true }], lists)).toEqual({ fixed: ["Cook's Utensils"], choose: null });
    expect(toolGrants([{ choose: { from: ["carpenter's tools", "mason's tools"], count: 2 } }], lists).choose).toEqual({ count: 2, from: ["Carpenter's Tools", "Mason's Tools"], label: 'Tools' });
    expect(toolGrants([{ anyMusicalInstrument: 3 }], lists).choose).toEqual({ count: 3, from: ['Lute', 'Flute'], label: 'Musical Instruments' });
    expect(toolGrants([{ anyGamingSet: 1 }], lists).choose.from).toEqual(['Dice Set']);
  });

  it('Magic Initiate offers its three lists; "Magic Initiate; Wizard" (Sage) only the Wizard list', () => {
    const all = featGrants(magicInitiate, 'Magic Initiate', lists);
    expect(all.spells.options.map((o) => o.label)).toEqual(['Cleric', 'Wizard']);
    const wiz = featGrants(magicInitiate, 'Magic Initiate; Wizard', lists);
    expect(wiz.spells.from).toBe('Magic Initiate (Wizard)');
    expect(wiz.spells.options).toHaveLength(1);
    expect(wiz.spells.options[0].choose.map((c) => [c.label, c.count, c.uses])).toEqual([['Wizard cantrip', 2, 0], ['Wizard level 1 spell', 1, 1]]);
  });

  it('checks Magic Initiate picks and returns the spells with the feat as source', () => {
    const g = featGrants(magicInitiate, 'Magic Initiate; Wizard', lists);
    const ok = checkFeatPicks(g, { ability: 'int', spells: { '0:0': [{ name: 'Fire Bolt', source: 'XPHB' }, { name: 'Light', source: 'XPHB' }], '0:1': [{ name: 'Shield', source: 'XPHB' }] } }, { lists, ownedSkills: new Set(), ownedTools: [], spellIndex, label: 'MI' });
    expect(ok.errors).toEqual([]);
    expect(ok.spells.map((s) => [s.name, s.level, s.uses, s.ability, s.kind])).toEqual([['Fire Bolt', 0, 0, 'int', 'feat'], ['Light', 0, 0, 'int', 'feat'], ['Shield', 1, 1, 'int', 'feat']]);
    const bad = checkFeatPicks(g, { ability: 'str', spells: { '0:0': [{ name: 'Guidance', source: 'XPHB' }], '0:1': [] } }, { lists, ownedSkills: new Set(), ownedTools: [], spellIndex, label: 'MI' });
    expect(bad.errors.join(' ')).toMatch(/spellcasting ability/);
    expect(bad.errors.join(' ')).toMatch(/choose 2 wizard cantrips/);
    expect(bad.errors.join(' ')).toMatch(/Guidance is not a wizard cantrip/);
  });

  it('Skilled: three skills or tools in any mix, none already owned', () => {
    const g = featGrants({ name: 'Skilled', skillToolLanguageProficiencies: [{ choose: [{ from: ['anySkill', 'anyTool'], count: 3 }] }] }, 'Skilled', lists);
    const ok = checkFeatPicks(g, { skills: ['Arcana'], tools: ['Lute', "thieves' tools"] }, { lists, ownedSkills: new Set(['Stealth']), ownedTools: [], spellIndex, label: 'Skilled' });
    expect(ok.errors).toEqual([]);
    expect(ok.tools).toEqual(['Lute', "Thieves' Tools"]);
    const bad = checkFeatPicks(g, { skills: ['Stealth'], tools: [] }, { lists, ownedSkills: new Set(['Stealth']), ownedTools: [], spellIndex, label: 'Skilled' });
    expect(bad.errors.join(' ')).toMatch(/3 skills or tools/);
    expect(bad.errors.join(' ')).toMatch(/already have/);
  });

  it('a fixed tool the character already has is not added twice', () => {
    const g = featGrants({ name: 'Poisoner', toolProficiencies: [{ "poisoner's kit": true }] }, 'Poisoner', lists);
    expect(checkFeatPicks(g, {}, { lists, ownedSkills: new Set(), ownedTools: [], spellIndex }).tools).toEqual(["Poisoner's Kit"]);
    expect(checkFeatPicks(g, {}, { lists, ownedSkills: new Set(), ownedTools: ["Poisoner's Kit"], spellIndex }).tools).toEqual([]);
  });

  it('reads spell filters with classes and schools (Fey-Touched)', () => {
    const f = parseFilter('level=1|school=E;D');
    expect(f).toMatchObject({ levels: [1], schools: ['E', 'D'] });
    expect(matchesFilter(spell('Charm', 1, 'Wizard', { school: 'E' }), f)).toBe(true);
    expect(matchesFilter(spell('Shield', 1, 'Wizard', { school: 'A' }), f)).toBe(false);
  });
});

describe('feat spells and tools on the sheet', () => {
  const ch = { classes: [{ name: 'Rogue', level: 1 }], spells: { granted: [{ name: 'Shield', source: 'XPHB', level: 1, from: 'Magic Initiate (Wizard)', kind: 'feat', uses: 1, ability: 'int' }] } };

  it('a Magic Initiate spell is always prepared, has the feat as source and one free cast per Long Rest', () => {
    const s = spellFor(ch, spell('Shield', 1, 'Wizard'), new Set());
    expect(s).toMatchObject({ name: 'Shield', prepared: true, alwaysPrepared: true, source: { kind: 'feat', detail: 'Magic Initiate (Wizard)' }, uses: 1, recharge: 'long', noSlot: true });
    expect(s.notes).toMatch(/Intelligence is the spellcasting ability/);
  });

  it('a level-up send adds new tools to the sheet text and keeps the ones there', () => {
    const c = (tool) => ({ classes: [{ name: 'Rogue', level: 1 }], derived: { level: 4, hpMax: 20, proficiencyBonus: 2, tool, features: [] }, abilities: { scores: {} }, skills: [], feats: [], spells: { cantrips: [], prepared: [], known: [] } });
    const out = levelUpDelta({ level: '4', 'prof-tools': "Thieves' Tools, Dice Set" }, c("Thieves' Tools"), c("Thieves' Tools, Cook's Utensils"), []);
    expect(out.sheet['prof-tools']).toBe("Thieves' Tools, Dice Set, Cook's Utensils");
    expect(out.changes).toContain("tools: Cook's Utensils");
  });
});
