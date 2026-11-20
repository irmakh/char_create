// Written by Irmak Hakman — 2026-11-20 13:42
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

async function setup() {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await request(app).post('/api/books/XPHB/import').set('Cookie', dm);
  await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  return { app, db, dm };
}

describe('character versions', () => {
  it('backs up only before a Send: building, levelling up, downloading and restoring take none', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    const list = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body;
    expect(list.map((x) => x.reason)).toEqual(['Before sending to char-sheet']);
    expect(list[0]).toMatchObject({ level: 1, hasCc: true, actor: 'DM' });

    const res = await request(app).post(`/api/characters/ch1/versions/${list[0].id}/restore`).set('Cookie', dm).send({});
    expect(res.status).toBe(200);
    const now = (await request(app).get('/api/characters/ch1').set('Cookie', dm)).body.character;
    expect(now.derived.level).toBe(1);
    await request(app).post('/api/characters/ch1/download').set('Cookie', dm);
    expect((await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body).toHaveLength(1);
  });

  it('backs up the char-sheet sheet before sending, and can put it back', async () => {
    const { app, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    ch.data = { name: 'Arwil', gp: '50', hpcur: '3' };
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(ch.data.class).toBe('Wizard');
    const v = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body.find((x) => x.reason === 'Before sending to char-sheet');
    expect(v.hasSheet).toBe(true);
    const full = (await request(app).get(`/api/characters/ch1/versions/${v.id}`).set('Cookie', dm)).body;
    expect(full.sheet).toEqual({ name: 'Arwil', gp: '50', hpcur: '3' });

    // Restoring changes only cc; the Send button then puts the whole sheet of that moment back.
    const back = await request(app).post(`/api/characters/ch1/versions/${v.id}/restore`).set('Cookie', dm).send({});
    expect(back.body.restored).toEqual({ cc: true, sheetOnSend: true });
    expect(ch.data.class).toBe('Wizard');
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(ch.data).toEqual({ name: 'Arwil', gp: '50', hpcur: '3', profbonus: '2' });   // a missing proficiency bonus is always filled in
  });

  it('restoring never writes to char-sheet itself', async () => {
    const { app, dm } = await setup();
    const v = (await request(app).post('/api/characters/ch1/versions').set('Cookie', dm)).body;
    const res = await request(app).post(`/api/characters/ch1/versions/${v.id}/restore`).set('Cookie', dm).send({ charsheet: true });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('SEND_ONLY');
  });

  it('a send preview lists what would be written and changes nothing', async () => {
    const { app, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    ch.data = { name: 'Arwil' };
    const pv = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(pv.body).toMatchObject({ preview: true, changes: ['the whole character (the sheet was empty)'] });
    expect(ch.data).toEqual({ name: 'Arwil' });
  });

  it('does not save a version when nothing changed since the last one', async () => {
    const { app, dm } = await setup();
    // 1st send writes the character. The 2nd and 3rd have nothing new to send, so they change nothing and save no
    // version either.
    for (let i = 0; i < 3; i++) await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const reasons = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body.map((x) => x.reason);
    expect(reasons.filter((r) => r === 'Before sending to char-sheet')).toHaveLength(1);
  });

  it('saves a version by hand, also for a char-sheet character cc never touched', async () => {
    const { app, dm } = await setup();
    const res = await request(app).post('/api/characters/ch3/versions').set('Cookie', dm);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ reason: 'Saved by hand', hasCc: false, hasSheet: true, level: 5 });
  });

  it('backups are the DM’s: players cannot list, view, save, restore or delete them (their sends still take one)', async () => {
    const { app, dm } = await setup();
    const p1 = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    // A player's own send still takes a backup.
    await request(app).post('/api/characters/ch1/push').set('Cookie', p1);
    const list = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body;
    expect(list[0]).toMatchObject({ reason: 'Before sending to char-sheet', actor: 'Arwil' });
    const vid = list[0].id;
    expect((await request(app).get('/api/characters/ch1/versions').set('Cookie', p1)).status).toBe(403);
    expect((await request(app).get(`/api/characters/ch1/versions/${vid}`).set('Cookie', p1)).status).toBe(403);
    expect((await request(app).post('/api/characters/ch1/versions').set('Cookie', p1)).status).toBe(403);
    expect((await request(app).post(`/api/characters/ch1/versions/${vid}/restore`).set('Cookie', p1).send({})).status).toBe(403);
    expect((await request(app).delete(`/api/characters/ch1/versions/${vid}`).set('Cookie', p1)).status).toBe(403);
    expect((await request(app).delete(`/api/characters/ch1/versions/${vid}`).set('Cookie', dm)).status).toBe(200);
  });
});
