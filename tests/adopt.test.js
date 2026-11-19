// Written by Irmak Hakman — 2026-11-19 21:50
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { parseClasses } from '../server/lib/rules/adopt.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const BORIN = { name: 'Borin', class: 'Wizard', subclass: 'Evoker', level: '5', species: 'Elf (Wood Lineage)', background: 'Lamplighter', str: '8', dex: '14', con: '14', int: '18', wis: '12', cha: '10', hpmax: '32', feats: 'Alert (Background: Sage)\nMystery Feat', features: 'My own notes', 'sk-prof-2': true, 'sk-exp-2': true, 'prof-armor': 'Light' };
beforeEach(() => { cs.state.characters.find((c) => c.id === 'ch3').data = { ...BORIN }; });

async function setup() {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await request(app).post('/api/books/XPHB/import').set('Cookie', dm);
  return { app, db, dm };
}

describe('sheet parsing', () => {
  it('reads single and multiclass class text', () => {
    expect(parseClasses('Wizard', 5)).toEqual([{ name: 'Wizard', level: 5 }]);
    expect(parseClasses('Rogue 3 / Ranger 2', 5)).toEqual([{ name: 'Rogue', level: 3 }, { name: 'Ranger', level: 2 }]);
  });
});

describe('a char-sheet character with stats', () => {
  it('cannot be built over: the list offers download, the server refuses a build', async () => {
    const { app, dm } = await setup();
    const list = await request(app).get('/api/characters').set('Cookie', dm);
    expect(list.body.find((c) => c.charsheetId === 'ch3').status).toBe('charsheet-only');
    const res = await request(app).put('/api/characters/ch3/build').set('Cookie', dm).send({ draft: {} });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EXISTS_IN_CHARSHEET');
  });

  it('is downloaded, confirmed once, then levelled up; unknown feat/background become homemade drafts', async () => {
    const { app, db, dm } = await setup();
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const lu = await request(app).get('/api/characters/ch3/levelup').set('Cookie', dm);
    expect(lu.body.code).toBe('NEEDS_ADOPT');

    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    expect(prop.classes[0]).toMatchObject({ sheetName: 'Wizard', level: 5, match: { name: 'Wizard', source: 'XPHB' }, subclass: { name: 'Evoker' } });
    expect(prop.species.match).toEqual({ name: 'Elf', source: 'XPHB' });
    expect(prop.background.match).toBeNull();
    expect(prop.feats.map((f) => [f.name, !!f.match])).toEqual([['Alert', true], ['Mystery Feat', false]]);
    expect(prop.subclassesByClass['Wizard|XPHB'].map((s) => s.name)).toEqual(['Evoker']);

    const ok = await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({
      classes: [{ name: 'Wizard', source: 'XPHB', level: 5, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 32,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.created).toEqual({ feats: ['Mystery Feat'], backgrounds: ['Lamplighter'] });
    const drafts = db.prepare('SELECT kind, name, shown, data_json FROM homebrew ORDER BY kind').all();
    expect(drafts.map((d) => [d.kind, d.name, d.shown, JSON.parse(d.data_json).needsDetails])).toEqual([['background', 'Lamplighter', 0, true], ['feat', 'Mystery Feat', 0, true]]);

    // Players do not see the drafts.
    const player = await signIn(request, app, { type: 'character', characterId: 'ch3', password: 'pw3' });
    expect((await request(app).get('/api/homebrew').set('Cookie', player)).body).toEqual([]);

    // Level 6 now works, and building over it is refused.
    const opts = (await request(app).get('/api/characters/ch3/levelup').set('Cookie', dm)).body;
    expect(opts.newTotal).toBe(6);
    const rebuild = await request(app).put('/api/characters/ch3/build').set('Cookie', dm).send({ draft: {} });
    expect(rebuild.status).toBe(409);
    expect(['LEVELED', 'FROM_SHEET']).toContain(rebuild.body.code);
  });

  it('level up + send keeps each spell’s prepared box and notes; only new spells are added', async () => {
    const { app, dm } = await setup();
    const sheetSpells = [
      { name: 'Magic Missile', level: 1, book: 'XPHB', prepared: true, notes: 'favourite' },
      { name: 'Shield', level: 1, book: 'XPHB', prepared: false, uses: 1 },
      { name: 'Fire Bolt', level: 0, book: 'XPHB', prepared: false },
    ];
    cs.state.characters.find((c) => c.id === 'ch3').data = { ...BORIN, level: '4', _spells: JSON.stringify(sheetSpells) };
    const dl = await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    expect(dl.body.character.spells.prepared.map((s) => s.name)).toEqual(['Magic Missile']);
    expect(dl.body.character.spells.known.map((s) => s.name)).toEqual(['Shield']);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 4, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 26 });
    const up = await request(app).post('/api/characters/ch3/levelup').set('Cookie', dm).send({ class: { name: 'Wizard', source: 'XPHB' }, spells: { prepared: [{ name: 'Misty Step', source: 'XPHB' }] } });
    expect(up.status).toBe(200);
    await request(app).post('/api/characters/ch3/push').set('Cookie', dm);
    const after = JSON.parse(cs.state.characters.find((c) => c.id === 'ch3').data._spells);
    expect(after.map((s) => [s.name, s.prepared])).toEqual([['Magic Missile', true], ['Shield', false], ['Fire Bolt', false], ['Misty Step', true]]);
    expect(after[0].notes).toBe('favourite');
    expect(after[1].uses).toBe(1);
  });

  it('sending back keeps the sheet’s own text, armor and expertise', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 4, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 26 });
    const up = await request(app).post('/api/characters/ch3/levelup').set('Cookie', dm).send({ class: { name: 'Wizard', source: 'XPHB' } });
    expect(up.status).toBe(200);
    expect((await request(app).post('/api/characters/ch3/push').set('Cookie', dm)).status).toBe(200);
    const sheet = cs.state.characters.find((c) => c.id === 'ch3').data;
    expect(sheet.features).toBe('My own notes');
    expect(sheet.feats).toBe('Alert (Background: Sage)\nMystery Feat');
    expect(sheet['prof-armor']).toBe('Light');
    expect(sheet['sk-exp-2']).toBe(true);
    expect(sheet['sk-2']).toBe('+10'); // INT 18 (+4) + proficiency 3 x2
    expect(sheet.level).toBe('5');
  });
});
