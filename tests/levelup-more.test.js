// Written by Irmak Hakman — 2026-11-21 17:45
// Level up: spells through a subclass (Eldritch Knight), spells a subclass grants (Life Domain), skills from
// multiclassing and feats, expertise from features (Rogue) and feats (Skill Expert).
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { expertiseFrom } from '../server/lib/rules/levelup.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });
beforeEach(() => { cs.state.characters.find((c) => c.id === 'ch1').data = {}; });

const base = {
  background: { name: 'Sage', source: 'XPHB' }, species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage',
  equipment: 'A', name: 'Hero', spells: { cantrips: [], prepared: [] },
};
const FIGHTER = { ...base, class: { name: 'Fighter', source: 'XPHB' }, skills: ['Athletics', 'Perception'], speciesSkills: ['Insight'],
  fightingStyle: { name: 'Archery', source: 'XPHB' }, weaponMastery: [{ name: 'Longsword', source: 'XPHB' }, { name: 'Handaxe', source: 'XPHB' }, { name: 'Club', source: 'XPHB' }],
  abilities: { method: 'standardArray', base: { str: 15, con: 14, dex: 13, wis: 12, int: 10, cha: 8 }, bonus: { con: 2, int: 1 } } };
const CLERIC = { ...base, class: { name: 'Cleric', source: 'XPHB' }, skills: ['Insight', 'Religion'], speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { wis: 15, con: 14, dex: 13, str: 12, int: 10, cha: 8 }, bonus: { wis: 2, con: 1 } } };
const F = { name: 'Fighter', source: 'XPHB' };

async function setup(draft) {
  const { app } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await importBook(request, app);
  const b = await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  if (b.status !== 200) throw new Error(JSON.stringify(b.body));
  const up = (choice) => request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send(choice);
  const opts = async (name) => (await request(app).get('/api/characters/ch1/levelup').set('Cookie', dm)).body.options.find((o) => o.name === name);
  return { app, dm, up, opts };
}

describe('expertise read from feature text', () => {
  it('counts "Expertise in two of your skill proficiencies" and lists the allowed skills when given', () => {
    expect(expertiseFrom([{ text: 'You gain Expertise in two of your skill proficiencies of your choice.' }])).toEqual({ count: 2, from: null });
    expect(expertiseFrom([{ text: 'You have Expertise in one of the following skills: Arcana, History, Investigation, Medicine, Nature, or Religion.' }]))
      .toEqual({ count: 1, from: ['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion'] });
    expect(expertiseFrom([{ text: 'No expertise here.' }])).toBeNull();
  });
});

describe('spells through a subclass', () => {
  it('an Eldritch Knight chooses cantrips and spells from the Wizard list when taking the subclass', async () => {
    const { up, opts } = await setup(FIGHTER);
    await up({ class: F });
    const o3 = await opts('Fighter');
    expect(o3.spells.caster).toBe(false);
    expect(o3.bySubclass['Eldritch Knight|XPHB'].spells).toMatchObject({ caster: true, cantrips: 2, prepared: 3, maxLevel: 1, listClass: 'Wizard', fromSubclass: 'Eldritch Knight' });
    expect(o3.bySubclass['Eldritch Knight|XPHB'].features.map((f) => f.name)).toEqual(['War Bond']);
    const bad = await up({ class: F, subclass: { name: 'Eldritch Knight', source: 'XPHB' }, spells: { cantrips: [], prepared: [{ name: 'Cure Wounds', source: 'XPHB' }] } });
    expect(bad.body.errors.join(' ')).toMatch(/Wizard list/);
    const ok = await up({ class: F, subclass: { name: 'Eldritch Knight', source: 'XPHB' }, spells: { cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }, { name: 'Light', source: 'XPHB' }], prepared: [{ name: 'Shield', source: 'XPHB' }] } });
    expect(ok.status).toBe(200);
    expect(ok.body.character.spells.cantrips.map((s) => s.name)).toEqual(['Fire Bolt', 'Light']);
    expect(ok.body.character.spells.ability).toBe('int');
  });
});

describe('spells a subclass grants', () => {
  it('Life Domain spells come always prepared at level 3 and go to char-sheet prepared', async () => {
    const { app, dm, up, opts } = await setup(CLERIC);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    await up({ class: { name: 'Cleric', source: 'XPHB' }, spells: { cantrips: [], prepared: [{ name: 'Guiding Bolt', source: 'XPHB' }] } });
    const o3 = await opts('Cleric');
    expect(o3.bySubclass['Life Domain|XPHB'].granted.map((s) => s.name)).toEqual(['Bless', 'Cure Wounds']);
    const pv = await up({ class: { name: 'Cleric', source: 'XPHB' }, subclass: { name: 'Life Domain', source: 'XPHB' }, preview: true });
    expect(pv.body.changes.filter((c) => c.label === 'Spell, always prepared').map((c) => c.after)).toEqual(['Bless (Life Domain)', 'Cure Wounds (Life Domain)']);
    const ok = await up({ class: { name: 'Cleric', source: 'XPHB' }, subclass: { name: 'Life Domain', source: 'XPHB' } });
    expect(ok.body.character.spells.granted.map((s) => s.name)).toEqual(['Bless', 'Cure Wounds']);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const spells = JSON.parse(cs.state.characters.find((c) => c.id === 'ch1').data._spells);
    expect(spells.filter((s) => ['Bless', 'Cure Wounds'].includes(s.name)).map((s) => s.prepared)).toEqual([true, true]);
  });
});

describe('skills you already have', () => {
  const W = { name: 'Wizard', source: 'XPHB' };
  // Sage gives Arcana and History: both of Keen Mind's skills (in the test data) are owned already.
  const WIZ = { ...base, class: W, skills: ['Investigation', 'Insight'], speciesSkills: ['Perception'],
    abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } } };
  const toFour = async () => {
    const s = await setup(WIZ);
    await s.up({ class: W }); await s.up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } });
    return s;
  };

  it('Keen Mind: picking a skill you already have gives Expertise in it', async () => {
    const { up, opts } = await toFour();
    expect((await opts('Wizard')).featOptions.find((f) => f.name === 'Keen Mind').skills.skills).toMatchObject({ count: 1, from: ['Arcana', 'History'], orExpertise: true });
    const ok = await up({ class: W, asi: { mode: 'feat', feat: { name: 'Keen Mind', source: 'XPHB' } }, featSkills: ['History'] });
    expect(ok.status).toBe(200);
    expect(ok.body.character.expertise).toEqual(['History']);
    expect(ok.body.character.skills.filter((s) => s === 'History')).toHaveLength(1); // not added twice
  });

  it('Skill Expert: a skill you already have is refused, another one is taken', async () => {
    const { up } = await toFour();
    const se = { mode: 'feat', feat: { name: 'Skill Expert', source: 'XPHB' }, featAbility: 'int' };
    expect((await up({ class: W, asi: se, featSkills: ['Arcana'], expertise: ['History'] })).body.errors.join(' ')).toMatch(/already have Arcana/);
  });

  it('a skill choice with nothing left to choose does not block the level up', async () => {
    // A Fighter who already has all four skills on the (test) Rogue multiclass list.
    const { makeApp: mk } = await import('./helpers.js');
    const { app, db } = mk({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const dm = await signIn(request, app);
    await importBook(request, app);
    const { applyLevelUp } = await import('../server/lib/rules/levelup.js');
    const ch = {
      name: 'T', classes: [{ name: 'Fighter', source: 'XPHB', level: 1, subclass: null, hd: 10, hpGains: [] }],
      abilities: { scores: { str: 15, dex: 14, con: 14, int: 10, wis: 12, cha: 8 } }, feats: [],
      skills: ['Acrobatics', 'Stealth', 'Perception', 'Insight'], expertise: [], saves: ['str', 'con'],
      spells: { cantrips: [], prepared: [] }, derived: { level: 1, hpMax: 12, proficiencyBonus: 2, features: [] },
    };
    const out = applyLevelUp(db, 'c1', ch, { class: { name: 'Rogue', source: 'XPHB' }, mcSkills: [], expertise: ['Stealth', 'Perception'] });
    expect(out.errors).toEqual([]);
    const bad = applyLevelUp(db, 'c1', ch, { class: { name: 'Rogue', source: 'XPHB' }, mcSkills: ['Stealth'], expertise: ['Stealth', 'Perception'] });
    expect(bad.errors.join(' ')).toMatch(/already have all its skills/);
  });

  it('Boon of Skill style fixed skills are read as a grant, not a choice', async () => {
    const { featSkills } = await import('../server/lib/rules/levelup.js');
    const out = featSkills({ skillProficiencies: [{ athletics: true, stealth: true }], entries: [] });
    expect(out).toEqual({ skills: null, expertise: null, fixed: ['Athletics', 'Stealth'], expertiseFixed: [] });
  });
});

describe('skills and expertise', () => {
  it('multiclassing into Rogue: one skill from its list, then Expertise in two; a send adds them on top of the sheet', async () => {
    const { app, dm, up, opts } = await setup(FIGHTER);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const sheet = cs.state.characters.find((c) => c.id === 'ch1').data;
    sheet['sk-16'] = '+1'; // Stealth, as the sheet has it
    await request(app).get('/api/characters').set('Cookie', dm); // sync that in
    const o = await opts('Rogue');
    expect(o.skillChoice).toMatchObject({ count: 1, from: ['Acrobatics', 'Stealth', 'Perception', 'Insight'] });
    expect(o.expertise).toEqual({ count: 2, from: null });
    const R = { name: 'Rogue', source: 'XPHB' };
    expect((await up({ class: R, mcSkills: ['Perception'], expertise: ['Athletics', 'Stealth'] })).body.errors.join(' ')).toMatch(/already have Perception/);
    const ok = await up({ class: R, mcSkills: ['Stealth'], expertise: ['Athletics', 'Stealth'] });
    expect(ok.status).toBe(200);
    expect(ok.body.character.skills).toContain('Stealth');
    expect(ok.body.character.expertise).toEqual(['Athletics', 'Stealth']);
    const push = await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const after = cs.state.characters.find((c) => c.id === 'ch1').data; // the fake char-sheet stores a new object on each save
    expect(after['sk-prof-16']).toBe(true);
    expect(after['sk-exp-16']).toBe(true);
    expect(after['sk-16']).toBe('+5'); // DEX +1, plus proficiency 2, plus expertise 2
    expect(push.body.changes.join(' ')).toMatch(/Stealth expertise: no → yes/);
  });

  it('Skilled gives three skills; Skill Expert one skill and Expertise', async () => {
    const W = { name: 'Wizard', source: 'XPHB' };
    const WIZ = { ...base, class: W, skills: ['Investigation', 'Insight'], speciesSkills: ['Perception'],
      abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } } };
    const { up, opts } = await setup(WIZ);
    await up({ class: W }); await up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } });
    const o4 = await opts('Wizard');
    expect(o4.featOptions.find((f) => f.name === 'Skilled').skills).toEqual({ skills: { count: 3, from: null, orTools: true }, expertise: null, fixed: [], expertiseFixed: [] });
    const se = { mode: 'feat', feat: { name: 'Skill Expert', source: 'XPHB' }, featAbility: 'int' };
    expect((await up({ class: W, asi: se })).body.errors.join(' ')).toMatch(/choose 1 skill/);
    const ok = await up({ class: W, asi: se, featSkills: ['Stealth'], expertise: ['Arcana'] });
    expect(ok.status).toBe(200);
    expect(ok.body.character.skills).toContain('Stealth');
    expect(ok.body.character.expertise).toEqual(['Arcana']);
  });
});
