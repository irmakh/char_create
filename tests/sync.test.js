// Written by Irmak Hakman — 2026-11-20 14:23
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });
beforeEach(() => { cs.state.characters.find((c) => c.id === 'ch1').data = {}; });

const draft = {
  class: { name: 'Wizard', source: 'XPHB' }, background: { name: 'Sage', source: 'XPHB' },
  species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage', speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
  skills: ['Investigation', 'Insight'], equipment: 'A', spells: { cantrips: [], prepared: [] }, name: 'Arwil',
};
const W = { name: 'Wizard', source: 'XPHB' };
const sheet = () => cs.state.characters.find((c) => c.id === 'ch1').data;

async function setup() {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await request(app).post('/api/books/XPHB/import').set('Cookie', dm);
  await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
  return { app, db, dm };
}
const card = async (app, dm) => (await request(app).get('/api/characters').set('Cookie', dm)).body.find((c) => c.charsheetId === 'ch1');

describe('sync from char-sheet before anything', () => {
  it('a sent character is in sync and stays so while char-sheet is unchanged', async () => {
    const { app, dm } = await setup();
    const c = await card(app, dm);
    expect(c.status).toBe('synced');
    expect(c.sync).toEqual({ pulled: [], needsConfirm: false, conflict: false });
  });

  it('a change made in char-sheet is pulled in when the list loads (after sign-in) and shown', async () => {
    const { app, dm } = await setup();
    Object.assign(sheet(), { str: '10', 'save-str': '+0', 'sk-3': '+0', hpmax: '12', hpcur: '5' });   // char-sheet updates the numbers that follow from STR
    const c = await card(app, dm);
    expect(c.sync.pulled).toEqual(expect.arrayContaining(['STR 8 → 10', 'max HP 8 → 12']));
    expect(c.status).toBe('synced');
    const ch = (await request(app).get('/api/characters/ch1').set('Cookie', dm)).body.character;
    expect(ch.abilities.scores.str).toBe(10);
    expect(ch.derived.hpMax).toBe(12);
    const v = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body[0];
    expect(v === undefined || v.reason !== 'Before syncing from char-sheet').toBe(true);   // an update from char-sheet takes no backup
    // Nothing in char-sheet was changed by the sync.
    expect(sheet().hpcur).toBe('5');
  });

  it('level up works from the synced values', async () => {
    const { app, dm } = await setup();
    sheet().hpmax = '12';
    const opts = await request(app).get('/api/characters/ch1/levelup').set('Cookie', dm);
    expect(opts.body.sync.pulled).toContain('max HP 8 → 12');
    const up = await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    expect(up.body.character.derived.hpMax).toBe(18);
  });

  it('a level changed in char-sheet asks to confirm the details again', async () => {
    const { app, dm } = await setup();
    sheet().level = '3';
    const res = await request(app).get('/api/characters/ch1/levelup').set('Cookie', dm);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NEEDS_ADOPT');
    expect(res.body.error).toMatch(/level 3; confirm the details again/);
  });

  it('when both sides changed, nothing is overwritten and the card says so', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W }); // unsent in cc
    sheet().hpcur = '1';
    const c = await card(app, dm);
    expect(c.sync.conflict).toBe(true);
    expect(c.status).toBe('changed');
    expect((await request(app).get('/api/characters/ch1').set('Cookie', dm)).body.character.derived.level).toBe(2);
    // A send then writes cc's level up; current HP (the damage taken in char-sheet) stays as it is.
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(sheet()).toMatchObject({ level: '2', hpmax: '14', hpcur: '1' });
  });

  it('writes the proficiency bonus as a plain number on creation, and fills it in on a level up', async () => {
    const { app, dm } = await setup();
    expect(sheet().profbonus).toBe('2'); // the new character's first send
    delete sheet().profbonus;            // e.g. cleared in char-sheet
    await request(app).get('/api/characters').set('Cookie', dm); // sync
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    const push = await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(sheet().profbonus).toBe('2');
    expect(push.body.changes.join(' ')).toMatch(/Proficiency bonus: – → 2/);
    // A "+2" written by an earlier version (char-sheet's number field cannot show it) is corrected on the next send.
    sheet().profbonus = '+2';
    await request(app).get('/api/characters').set('Cookie', dm);
    const up3 = await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } });
    expect(up3.status).toBe(200);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(sheet().profbonus).toBe('2');
  });

  it('a copy at a lower level than char-sheet (an older backup restored here) can still be sent', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/versions').set('Cookie', dm);   // a level-1 backup, taken by hand
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(sheet().level).toBe('2');
    // Restore only cc's copy to the level-1 version, then send it.
    const v = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body.find((x) => x.reason === 'Saved by hand');
    await request(app).post(`/api/characters/ch1/versions/${v.id}/restore`).set('Cookie', dm).send({});
    const pv = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(pv.status).toBe(200);
    expect(pv.body.changes[0]).toMatch(/^the whole char-sheet sheet as it was on/); // the version's snapshot
    const res = await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(res.status).toBe(200);
    expect(sheet()).toMatchObject({ level: '1', hpmax: '8' });
  });

  it('after restoring an older copy here, a send puts back the whole sheet of that moment (spells, HP, items…)', async () => {
    const { app, dm } = await setup();
    sheet().gp = '10';
    sheet()._spells = JSON.stringify([{ name: 'Light', level: 0, book: 'XPHB' }]);
    await request(app).get('/api/characters').set('Cookie', dm); // sync in
    await request(app).post('/api/characters/ch1/versions').set('Cookie', dm);   // a level-1 backup, taken by hand
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, spells: { prepared: [{ name: 'Shield', source: 'XPHB' }] } });
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    sheet().gp = '500';
    expect(JSON.parse(sheet()._spells).map((s) => s.name)).toEqual(['Light', 'Shield']);
    await request(app).get('/api/characters').set('Cookie', dm);
    // Restore only cc's copy to before the level up, then send.
    const v = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body.find((x) => x.reason === 'Saved by hand');
    await request(app).post(`/api/characters/ch1/versions/${v.id}/restore`).set('Cookie', dm).send({});
    const pv = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(pv.body.changes[0]).toMatch(/^the whole char-sheet sheet as it was on/);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const now = cs.state.characters.find((c) => c.id === 'ch1').data;
    expect(now).toMatchObject({ level: '1', gp: '10', hpmax: '8' });
    expect(JSON.parse(now._spells).map((s) => s.name)).toEqual(['Light']);
    // The next send is a normal one again.
    const again = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(again.body.changes.join(' ')).not.toMatch(/whole char-sheet sheet/);
  });

  it('refuses to apply a level up whose preview was made before char-sheet changed', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, preview: true });
    sheet().hpmax = '15';
    const res = await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SYNCED_CHANGED');
  });
});

describe('sends write only the changed keys', () => {
  it('a level-up send uses char-sheet\'s partial save, so open sheets reload just those fields', async () => {
    const { app, dm } = await setup();
    cs.state.patches.length = 0;
    sheet().hpcur = '3';
    await request(app).get('/api/characters').set('Cookie', dm); // sync
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const keys = cs.state.patches.flat();
    expect(keys).toEqual(expect.arrayContaining(['level', 'hpmax']));
    expect(keys).not.toContain('hpcur');   // current HP is char-sheet's: never written
    expect(keys).not.toContain('str');
    expect(sheet()).toMatchObject({ level: '2', hpcur: '3' });
  });
});
