// Written by Irmak Hakman — 2026-11-20 15:58
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { maxSpellLevel, meetsRequirement } from '../server/lib/rules/levelup.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const draft = {
  class: { name: 'Wizard', source: 'XPHB' }, background: { name: 'Sage', source: 'XPHB' },
  species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage', speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
  skills: ['Investigation', 'Insight'], equipment: 'A', spells: { cantrips: [], prepared: [] }, name: 'Arwil',
};
const W = { name: 'Wizard', source: 'XPHB' };

async function setup(settings) {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await importBook(request, app);
  if (settings) await request(app).put('/api/settings').set('Cookie', dm).send({ hpMethod: 'average', abilityMethods: { standardArray: true, pointBuy: true, rolled: false }, multiclass: true, feats: true, allowedBooks: null, ...settings });
  const b = await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  if (b.status !== 200) throw new Error(JSON.stringify(b.body));
  const up = (choice) => request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send(choice);
  const opts = () => request(app).get('/api/characters/ch1/levelup').set('Cookie', dm);
  return { app, db, dm, up, opts };
}

describe('level up helpers', () => {
  it('knows the highest spell level per caster type', () => {
    expect([1, 3, 5, 17].map((l) => maxSpellLevel('full', l))).toEqual([1, 2, 3, 9]);
    expect([1, 5, 9].map((l) => maxSpellLevel('half', l))).toEqual([1, 2, 3]);
    expect(maxSpellLevel(undefined, 5)).toBe(0);
  });
  it('falls back to 13 in the primary ability when the data has no requirement (2024)', async () => {
    const { requirementOf } = await import('../server/lib/rules/levelup.js');
    const monk = requirementOf({ primaryAbility: [{ dex: true, wis: true }], multiclassing: {} });
    expect(monk).toEqual({ anyOf: [{ dex: 13, wis: 13 }] });
    expect(meetsRequirement(monk, { dex: 14, wis: 12 })).toBe(false);
    const fighter = requirementOf({ primaryAbility: [{ str: true }, { dex: true }] });
    expect(meetsRequirement(fighter, { str: 8, dex: 13 })).toBe(true);
    expect(meetsRequirement(requirementOf({ primaryAbility: [{ str: true }] }), { str: 8 })).toBe(false);
  });

  it('checks multiclass requirements, including either-or', () => {
    expect(meetsRequirement({ int: 13 }, { int: 13 })).toBe(true);
    expect(meetsRequirement({ or: [{ str: 13, dex: 13 }] }, { str: 8, dex: 13 })).toBe(true);
    expect(meetsRequirement({ or: [{ str: 13, dex: 13 }] }, { str: 8, dex: 12 })).toBe(false);
  });
});

describe('level up', () => {
  it('offers the class, multiclass options with requirements, and the next level’s features', async () => {
    const { opts } = await setup();
    const o = (await opts()).body;
    expect(o.paths.map((p) => [p.name, p.ok])).toEqual([['Wizard', true], ['Cleric', false], ['Fighter', true], ['Rogue', true]]); // Cleric needs Wisdom 13
    const wiz = o.options.find((x) => x.name === 'Wizard');
    expect(wiz.features.map((f) => f.name)).toEqual(['Scholar']);
    expect(wiz.hp).toMatchObject({ faces: 6, average: 4, conMod: 2 });
    expect(wiz.spells).toMatchObject({ cantrips: 0, prepared: 1, maxLevel: 1 });
  });

  it('a preview lists the changes and saves nothing', async () => {
    const { app, dm, up } = await setup();
    const before = (await request(app).get('/api/characters/ch1').set('Cookie', dm)).body.character;
    const pv = await up({ class: W, spells: { prepared: [{ name: 'Shield', source: 'XPHB' }] }, preview: true });
    expect(pv.body.preview).toBe(true);
    expect(pv.body.changes).toEqual(expect.arrayContaining([
      { label: 'Level', before: '1', after: '2' },
      { label: 'Max HP', before: '8', after: '14' },
      { label: 'New spell', before: '', after: 'Shield' },
    ]));
    const after = (await request(app).get('/api/characters/ch1').set('Cookie', dm)).body.character;
    expect(after).toEqual(before);
    expect((await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body.some((v) => /level up/.test(v.reason))).toBe(false);
  });

  it('a rolled-HP preview does not roll: the die is rolled on confirm', async () => {
    const { up } = await setup({ hpMethod: 'roll' });
    const pv = await up({ class: W, preview: true });
    expect(pv.body.changes.find((x) => x.label === 'Max HP').after).toMatch(/d6 \+ 2 \(rolled when you confirm\)/);
  });

  it('adds average HP by default and grows spells', async () => {
    const { up } = await setup();
    const res = await up({ class: W, spells: { prepared: [{ name: 'Shield', source: 'XPHB' }] } });
    expect(res.status).toBe(200);
    expect(res.body.gain).toBe(6);
    expect(res.body.character.derived).toMatchObject({ level: 2, hpMax: 14 });
    expect(res.body.character.spells.prepared).toEqual([{ name: 'Shield', source: 'XPHB' }]);
    expect(res.body.character.derived.features).toEqual(['Wizard 2: Scholar']);
  });

  it('rejects spells above the level the class can cast', async () => {
    const { up } = await setup();
    const res = await up({ class: W, spells: { prepared: [{ name: 'Misty Step', source: 'XPHB' }] } });
    expect(res.body.errors.join(' ')).toMatch(/level 1 or lower/);
  });

  it('asks for the subclass at level 3 and an ASI or feat at level 4', async () => {
    const { up, opts } = await setup();
    await up({ class: W });
    expect((await up({ class: W })).body.errors).toContain('Choose your Wizard Subclass.');
    const three = await up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } });
    expect(three.body.character.classes[0].subclass).toMatchObject({ name: 'Evoker' });
    expect(three.body.character.derived.features).toContain('Wizard 3: Evocation Savant');
    const o4 = (await opts()).body.options.find((x) => x.name === 'Wizard');
    expect(o4.asi).toBe(true);
    expect(o4.featOptions.map((f) => f.name)).toEqual(['Alert', 'Grappler', 'Keen Mind', 'Resilient', 'Skill Expert', 'Skilled', 'Tough']);
    expect((await up({ class: W, asi: { mode: 'asi', increases: { int: 3 } } })).status).toBe(400);
    const four = await up({ class: W, asi: { mode: 'asi', increases: { int: 2 } } });
    expect(four.body.character.abilities.scores.int).toBe(19);
    expect(four.body.character.derived.proficiencyBonus).toBe(2);
  });

  it('offers shown homemade general feats at level 4, and respects "feats off"', async () => {
    const { app, dm, up, opts } = await setup();
    await request(app).post('/api/homebrew').set('Cookie', dm).send({ kind: 'feat', name: 'Night Eyes', category: 'G', benefits: 'See in the dark.', shown: true });
    await up({ class: W }); await up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } });
    const o4 = (await opts()).body.options.find((x) => x.name === 'Wizard');
    expect(o4.featOptions.map((f) => [f.name, f.homemade])).toEqual([['Alert', false], ['Grappler', false], ['Keen Mind', false], ['Resilient', false], ['Skill Expert', false], ['Skilled', false], ['Tough', false], ['Night Eyes', true]]);
    expect(o4.featOptions.find((f) => f.name === 'Night Eyes').text).toBe('See in the dark.');   // descriptions shown while choosing
    expect(o4.featOptions.find((f) => f.name === 'Keen Mind').text).toMatch(/^Lore Knowledge\. Choose one/);
    const ok = await up({ class: W, asi: { mode: 'feat', feat: { name: 'Night Eyes', source: 'Homemade' } } });
    expect(ok.body.character.feats.at(-1)).toMatchObject({ name: 'Night Eyes', from: 'Level 4' });
  });

  it('a feat’s own +1 is applied (chosen or fixed); "Ability Score Improvement" is not offered as an other feat', async () => {
    const { up, opts } = await setup();
    await up({ class: W }); await up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } });
    const o4 = (await opts()).body.options.find((x) => x.name === 'Wizard');
    expect(o4.featOptions.map((f) => f.name)).not.toContain('Ability Score Improvement');
    expect(o4.featOptions.find((f) => f.name === 'Grappler').ability).toEqual({ choose: ['str', 'dex'], amount: 1, max: 20 });
    expect((await up({ class: W, asi: { mode: 'feat', feat: { name: 'Grappler', source: 'XPHB' } } })).body.errors.join(' ')).toMatch(/choose which ability/);
    const ok = await up({ class: W, asi: { mode: 'feat', feat: { name: 'Grappler', source: 'XPHB' }, featAbility: 'dex' } });
    expect(ok.status).toBe(200);
    expect(ok.body.character.abilities.scores.dex).toBe(14);
    expect(ok.body.character.feats.at(-1)).toMatchObject({ name: 'Grappler', increases: { dex: 1 } });
  });

  it('refuses a feat when the campaign turned feats off', async () => {
    const { up } = await setup({ feats: false });
    await up({ class: W }); await up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } });
    const res = await up({ class: W, asi: { mode: 'feat', feat: { name: 'Grappler', source: 'XPHB' } } });
    expect(res.body.errors).toContain('Feats instead of Ability Score Improvement are off in this campaign.');
  });

  it('multiclasses when allowed, and hides it when the campaign turns it off', async () => {
    const { up } = await setup();
    const res = await up({ class: { name: 'Fighter', source: 'XPHB' }, fightingStyle: { name: 'Archery', source: 'XPHB' }, mastery: [{ name: 'Longsword', source: 'XPHB' }, { name: 'Handaxe', source: 'XPHB' }, { name: 'Club', source: 'XPHB' }] });
    expect(res.body.character.classes.map((c) => [c.name, c.level])).toEqual([['Wizard', 1], ['Fighter', 1]]);
    // Multiclassing into Fighter: its armor and weapon training, its Fighting Style and Weapon Mastery.
    expect(res.body.character.derived.armor).toEqual(expect.arrayContaining(['light', 'medium', 'shield']));
    expect(res.body.character.derived.weapons).toEqual(expect.arrayContaining(['martial']));
    expect(res.body.character.feats.at(-1)).toMatchObject({ name: 'Archery', from: 'Fighter 1: Fighting Style' });
    expect(res.body.character.weaponMastery.map((w) => [w.name, w.mastery])).toEqual([['Longsword', 'Sap'], ['Handaxe', 'Vex'], ['Club', 'Slow']]);
    expect(res.body.character.derived.hpMax).toBe(8 + 6 + 2);
    const off = await setup({ multiclass: false });
    expect((await off.opts()).body.paths.map((p) => p.name)).toEqual(['Wizard']);
  });

  it('rolls HP when the campaign says so', async () => {
    const { up } = await setup({ hpMethod: 'roll' });
    const res = await up({ class: W });
    expect(res.body.rolled).toBeGreaterThanOrEqual(1);
    expect(res.body.rolled).toBeLessThanOrEqual(6);
    expect(res.body.gain).toBe(Math.max(1, res.body.rolled + 2));
  });
});
