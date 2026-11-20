// Written by Irmak Hakman — 2026-11-20 15:58
// Data safety: requests for the same character run one at a time (no lost level up), a level up is applied once
// per tap, a level/class change in char-sheet is taken only after a backup of cc's copy, an unconfirmed download is
// never sent, and the backup a restore is waiting on cannot be deleted.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });
beforeEach(() => { cs.state.delayMs = 0; cs.state.mediaDown = false; cs.state.characters.find((c) => c.id === 'ch1').data = {}; });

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
  await importBook(request, app);
  await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
  return { app, db, dm };
}
const ccLevel = (db) => JSON.parse(db.prepare("SELECT data_json FROM characters WHERE charsheet_id = 'ch1'").get().data_json).derived.level;

describe('one request at a time per character', () => {
  it('a level up confirmed while a slow Send runs is not lost', async () => {
    const { app, db, dm } = await setup();
    // An unsent change, so the Send has work to do; char-sheet answers slowly.
    sheet().profbonus = '+2';   // a difference an automatic update does not take: the Send has work to do
    cs.state.delayMs = 60;
    const [send, up] = await Promise.all([
      request(app).post('/api/characters/ch1/push').set('Cookie', dm),
      new Promise((r) => setTimeout(r, 10)).then(() => request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, from: 1 })),
    ]);
    expect(send.status).toBe(200);
    expect(up.status).toBe(200);
    expect(ccLevel(db)).toBe(2);   // the level up survived the Send
    cs.state.delayMs = 0;
    const card = (await request(app).get('/api/characters').set('Cookie', dm)).body.find((c) => c.charsheetId === 'ch1');
    expect(card.status).toBe('changed');   // and is still waiting to be sent, not marked In sync
  });

  it('a second tap on Apply level up does not add a second level', async () => {
    const { app, db, dm } = await setup();
    const a = await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, from: 1 });
    const b = await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, from: 1 });
    expect(a.status).toBe(200);
    expect(b.status).toBe(409);
    expect(b.body.code).toBe('LEVEL_CHANGED');
    expect(ccLevel(db)).toBe(2);
  });
});

describe('a level or class changed in char-sheet', () => {
  it('cc takes char-sheet’s character only after a backup of its own copy', async () => {
    const { app, dm } = await setup();
    sheet().level = '3';
    const card = (await request(app).get('/api/characters').set('Cookie', dm)).body.find((c) => c.charsheetId === 'ch1');
    expect(card.sync.needsConfirm).toBe(true);
    const list = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body;
    expect(list[0]).toMatchObject({ reason: 'Before taking char-sheet’s level and class', complete: true, level: 1, hasCc: true });
    // The built character can come back from that backup.
    const back = await request(app).post(`/api/characters/ch1/versions/${list[0].id}/restore`).set('Cookie', dm).send({});
    expect(back.status).toBe(200);
    expect((await request(app).get('/api/characters/ch1').set('Cookie', dm)).body.character).toMatchObject({ classes: [{ name: 'Wizard', source: 'XPHB' }] });
  });

  it('without that backup nothing changes, and the card says why', async () => {
    const { app, db, dm } = await setup();
    const before = db.prepare("SELECT data_json FROM characters WHERE charsheet_id = 'ch1'").get().data_json;
    sheet().level = '3';
    cs.state.mediaDown = true;
    const card = (await request(app).get('/api/characters').set('Cookie', dm)).body.find((c) => c.charsheetId === 'ch1');
    expect(card.sync.blocked).toBe(true);
    expect(db.prepare("SELECT data_json FROM characters WHERE charsheet_id = 'ch1'").get().data_json).toBe(before);
  });
});

describe('Send and backups', () => {
  it('an unconfirmed download is never sent', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/download').set('Cookie', dm);
    const res = await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NEEDS_ADOPT');
  });

  it('the backup a restore is waiting on cannot be deleted', async () => {
    const { app, dm } = await setup();
    const v = (await request(app).post('/api/characters/ch1/versions').set('Cookie', dm)).body;
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    await request(app).post(`/api/characters/ch1/versions/${v.id}/restore`).set('Cookie', dm).send({});
    const del = await request(app).delete(`/api/characters/ch1/versions/${v.id}`).set('Cookie', dm);
    expect(del.status).toBe(409);
    expect(del.body.code).toBe('PENDING_RESTORE');
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);   // after the Send it can go
    expect((await request(app).delete(`/api/characters/ch1/versions/${v.id}`).set('Cookie', dm)).status).toBe(200);
  });

  it('a Send that fails its backup changes nothing in char-sheet, its spell library included', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, spells: { prepared: [{ name: 'Shield', source: 'XPHB' }] } });
    const imports = cs.state.spellImports;
    cs.state.mediaDown = true;
    const res = await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(res.status).toBe(503);
    expect(cs.state.spellImports).toBe(imports);
    expect(sheet().level).toBe('1');
  });
});
