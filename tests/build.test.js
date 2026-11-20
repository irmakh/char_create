// Written by Irmak Hakman — 2026-11-20 18:49
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

async function setup() {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await importBook(request, app);
  return { app, db, dm };
}

const draft = () => ({
  class: { name: 'Wizard', source: 'XPHB' },
  background: { name: 'Sage', source: 'XPHB' },
  species: { name: 'Elf', source: 'XPHB' },
  speciesVersion: 'Wood Lineage',
  speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
  skills: ['Investigation', 'Insight'],
  equipment: 'A',
  spells: { cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }], prepared: [{ name: 'Magic Missile', source: 'XPHB' }] },
  name: 'Arwil',
  alignment: 'Neutral Good',
});

describe('wizard options', () => {
  it('offers classes, backgrounds, species and origin feats from the allowed books', async () => {
    const { app, dm } = await setup();
    const o = (await request(app).get('/api/build/options').set('Cookie', dm)).body;
    const wiz = o.classes.find((c) => c.name === 'Wizard');
    expect(wiz).toMatchObject({ hd: 6, primary: 'Intelligence', cantrips: 3, prepared: 4, caster: true, skillChoice: { count: 2 } });
    expect(o.classes.map((c) => c.name)).toEqual(['Cleric', 'Fighter', 'Rogue', 'Wizard']); // the PHB Wizard is not imported
    expect(o.backgrounds[0]).toMatchObject({ name: 'Sage', abilities: ['con', 'int', 'wis'], skills: ['Arcana', 'History'], feat: { name: 'Magic Initiate; Wizard', source: 'XPHB' } });
    expect(o.species.find((s) => s.name === 'Elf')).toMatchObject({ versions: ['Wood Lineage', 'High Lineage'], skillChoice: { from: ['Insight', 'Perception', 'Survival'], count: 1 } });
    expect(o.species.find((s) => s.name === 'Human').originFeat).toBe(true);
    expect(o.originFeats.map((f) => f.name)).toEqual(['Alert', 'Magic Initiate; Wizard', 'Tough']);
  });

  it('lists a class’s cantrips and level 1 spells only', async () => {
    const { app, dm } = await setup();
    const res = await request(app).get('/api/build/spells?class=Wizard').set('Cookie', dm);
    expect(res.body.map((s) => s.name).sort()).toEqual(['Fire Bolt', 'Light', 'Mage Hand', 'Magic Missile', 'Shield']);
    // The pickers' details: casting time, range, duration, school name.
    expect(res.body.find((s) => s.name === 'Magic Missile')).toMatchObject({ level: 1, school: 'Evocation', time: '1 Action', range: '120 feet', duration: 'Instantaneous', concentration: false, ritual: false });
  });

  it('offers shown homemade backgrounds next to the book ones', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/homebrew').set('Cookie', dm).send({ kind: 'background', name: 'Lamplighter', abilities: ['dex', 'int', 'wis'], skills: ['Investigation', 'Survival'], feat: { name: 'Alert', source: 'XPHB' }, shown: true });
    const o = (await request(app).get('/api/build/options').set('Cookie', dm)).body;
    expect(o.backgrounds.map((b) => [b.name, b.homemade])).toEqual([['Sage', false], ['Lamplighter', true]]);
  });
});

describe('species versions', () => {
  it('reads named versions and template versions', async () => {
    const { speciesVersions } = await import('../server/lib/rules/build.js');
    expect(speciesVersions({ name: 'Elf', _versions: [{ name: 'Elf; Drow Lineage' }] })).toEqual(['Drow Lineage']);
    expect(speciesVersions({ name: 'Dragonborn', _versions: [{ _abstract: { name: 'Dragonborn ({{color}})' }, _implementations: [{ _variables: { color: 'Black' } }, { _variables: { color: 'Gold' } }] }] })).toEqual(['Black', 'Gold']);
  });
});

describe('saving a build', () => {
  it('checks and saves a level-1 character with derived numbers', async () => {
    const { app, dm } = await setup();
    const res = await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft: draft() });
    expect(res.status).toBe(200);
    const c = res.body.character;
    expect(c.abilities.scores).toEqual({ str: 8, dex: 13, con: 15, int: 17, wis: 12, cha: 10 });
    expect(c.derived).toMatchObject({ hpMax: 8, proficiencyBonus: 2, speed: 35 });   // Wood Lineage sets 35 ft
    expect(c.skills).toEqual(['Arcana', 'History', 'Investigation', 'Insight', 'Perception']);
    expect(c.feats[0]).toMatchObject({ name: 'Magic Initiate; Wizard', from: 'Background: Sage' });
    expect(res.body.status).toBe('changed');
    const list = await request(app).get('/api/characters').set('Cookie', dm);
    expect(list.body.find((x) => x.charsheetId === 'ch1').cc).toMatchObject({ level: 1, summary: 'Wizard 1 · Elf · Sage' });
  });

  it('refuses a draft that breaks the rules, saying why', async () => {
    const { app, dm } = await setup();
    const bad = { ...draft(), skills: ['Arcana', 'Athletics'], abilities: { method: 'standardArray', base: { int: 15, con: 15, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { str: 2, con: 1 } }, spells: { cantrips: [], prepared: [{ name: 'Cure Wounds', source: 'XPHB' }] } };
    const res = await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft: bad });
    expect(res.status).toBe(400);
    expect(res.body.errors.join(' ')).toMatch(/standard array/);
    expect(res.body.errors.join(' ')).toMatch(/Background increases/);
    expect(res.body.errors.join(' ')).toMatch(/class list/);
    expect(res.body.errors.join(' ')).toMatch(/level 1 Wizard spells/);
  });

  it('refuses a method the campaign turned off', async () => {
    const { app, dm } = await setup();
    const d = draft();
    d.abilities = { method: 'rolled', base: { int: 16, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } };
    const res = await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft: d });
    expect(res.body.errors).toContain('That ability score method is not allowed in this campaign.');
  });

  it('keeps players to their own character', async () => {
    const { app } = await setup();
    const p = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    expect((await request(app).put('/api/characters/ch2/build').set('Cookie', p).send({ draft: draft() })).status).toBe(403);
    expect((await request(app).put('/api/characters/ch1/build').set('Cookie', p).send({ draft: draft() })).status).toBe(200);
  });
});

describe('char-sheet sync', () => {
  it('sends the character into char-sheet, keeping keys cc does not manage; spells become cc’s list', async () => {
    const { app, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    ch.data = { name: 'Arwil', gp: '120', _items: '[{"name":"Rope"}]', _spells: '[{"name":"Old Spell","level":2}]' };
    await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft: draft() });
    const push = await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(push.status).toBe(200);
    expect(ch.data).toMatchObject({ name: 'Arwil', class: 'Wizard', level: '1', int: '17', hpmax: '8', hpcur: '8', gp: '120', 'sk-prof-2': true, 'sk-2': '+5', 'save-prof-int': true, 'save-int': '+5' });
    expect(ch.data._items).toBe('[{"name":"Rope"}]');
    const spells = JSON.parse(ch.data._spells);
    expect(spells.map((s) => s.name)).toEqual(['Fire Bolt', 'Magic Missile']);   // the same as cc: Old Spell was not in it
    expect(spells[1]).toMatchObject({ level: 1, book: 'XPHB', prepared: true, castText: '1 Action', range: '120 feet', duration: 'Instantaneous' });
    const list = await request(app).get('/api/characters').set('Cookie', dm);
    expect(list.body.find((x) => x.charsheetId === 'ch1').status).toBe('synced');
  });

  it('downloads a char-sheet sheet into cc', async () => {
    const { app, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    ch.data = { name: 'Arwil', class: 'Wizard', level: '3', species: 'Elf', background: 'Sage', int: '16', hpmax: '14', 'sk-prof-2': true };
    const res = await request(app).post('/api/characters/ch1/download').set('Cookie', dm);
    expect(res.body.character).toMatchObject({ name: 'Arwil', classes: [{ name: 'Wizard', level: 3 }], skills: ['Arcana'] });
    expect(res.body.character.abilities.scores.int).toBe(16);
    expect(res.body.status).toBe('synced');
  });
});
