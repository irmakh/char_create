// Written by Irmak Hakman — 2026-11-20 15:58
// char-sheet changes only with the Send to char-sheet button: building, levelling up, restoring and importing change
// cc's copy alone. Each character records when it was last sent and last downloaded. The character screen reads the
// whole character (now, or a version) without changing anything.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { makeSame } from '../server/lib/rules/sheet.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });
beforeEach(() => {
  cs.state.characters.find((c) => c.id === 'ch1').data = {};
  cs.state.mediaDown = false;
  cs.state.files = { '/uploads/c1/characters/p1': { mime: 'image/png', data: Buffer.from('png') }, '/uploads/c1/characters/x1': { mime: 'text/html', data: Buffer.from('<script>alert(1)</script>') } };
  cs.state.media = { ch1: [
    { id: 'p1', name: 'portrait.png', mimeType: 'image/png', dataUrl: '/uploads/c1/characters/p1', isPortrait: true },
    { id: 'x1', name: 'page.html', mimeType: 'text/html', dataUrl: '/uploads/c1/characters/x1', isPortrait: false },
  ] };
});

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
  await importBook(request, app);
  return { app, db, dm };
}
const card = async (app, dm) => (await request(app).get('/api/characters').set('Cookie', dm)).body.find((c) => c.charsheetId === 'ch1');

describe('send only with the button', () => {
  it('building and levelling up change cc alone; Send writes char-sheet and records when', async () => {
    const { app, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
    expect(ch.data).toEqual({});
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(ch.data.level).toBe('1');
    const sent = await card(app, dm);
    expect(sent.status).toBe('synced');
    expect(sent.cc.sentAt).toBeTruthy();

    const pv = await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, preview: true, withSend: true });
    expect(pv.body.sheet).toBeUndefined();     // a level up never plans a char-sheet write
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    expect(ch.data.level).toBe('1');
    const after = await card(app, dm);
    expect(after.status).toBe('changed');
    expect(after.cc.sentAt).toBe(sent.cc.sentAt);
  });

  it('says In sync only when every value is the same, and a Send makes them the same (HP included)', async () => {
    const { app, db, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect((await card(app, dm)).status).toBe('synced');
    // Max HP edited in char-sheet while cc has a level up not sent yet: not in sync, and the card says how many differ.
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    ch.data = { ...ch.data, hpmax: '30' };
    const c = await card(app, dm);
    expect(c.status).toBe('changed');
    expect(c.differences).toBeGreaterThan(0);
    const view = (await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect(view.changes.rows).toEqual(expect.arrayContaining([{ label: 'Max HP', before: '30', after: '14' }]));
    // The Send writes cc's values exactly: afterwards nothing differs.
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(ch.data.hpmax).toBe('14');
    const after = await card(app, dm);
    expect(after).toMatchObject({ status: 'synced', differences: 0 });
    // Max HP is what counts; current HP is char-sheet's and never compared or changed.
    ch.data = { ...ch.data, hpcur: '9' };
    expect((await card(app, dm)).status).toBe('synced');
    expect((await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } })).status).toBe(200);
    const pv = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(pv.body.changes).toEqual(expect.arrayContaining(['Max HP: 14 → 20']));
    expect(pv.body.changes.join(' ')).not.toMatch(/Current HP/);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(ch.data).toMatchObject({ hpmax: '20', hpcur: '9' });
    // A skill number changed in char-sheet is taken as a bonus: still the same on both sides.
    ch.data = { ...ch.data, 'sk-0': '+9' };
    expect((await card(app, dm)).status).toBe('synced');
    expect(JSON.parse(db.prepare("SELECT data_json FROM characters WHERE charsheet_id = 'ch1'").get().data_json).bonuses).toMatchObject({ 'sk-0': 8 });   // Acrobatics: +9 on the sheet, +1 from DEX 13
    // A value cc does not take on its own still counts: char-sheet's "+2" in its number field is shown as Different.
    ch.data = { ...ch.data, profbonus: '+2' };
    expect((await card(app, dm)).status).toBe('different');
  });

  it('values that look the same count as the same: "30 ft" = 30, an empty base speed, line breaks, a typographic minus', async () => {
    const { app, db, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect((await card(app, dm)).status).toBe('synced');
    const s = ch.data;
    ch.data = { ...s, speed: '30 ft', 'speed-base': '', features: String(s.features).replace(/\n/g, '\r\n') + '  ', 'save-str': String(s['save-str']).replace('-', '−') };
    const c = await card(app, dm);
    expect(c).toMatchObject({ status: 'synced', differences: 0 });
    // A real difference in speed is written in the sheet's own style ("… ft").
    const cc = JSON.parse(db.prepare("SELECT data_json FROM characters WHERE charsheet_id = 'ch1'").get().data_json);
    const out = makeSame({ ...ch.data, speed: '35 ft' }, cc);
    expect(out.sheet.speed).toBe('30 ft');
    expect(out.changes).toEqual(['Speed: 35 ft → 30']);
  });

  it('records the last download, by button or automatically when char-sheet changed', async () => {
    const { app, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    ch.data = { name: 'Arwil', class: 'Wizard', level: '3', species: 'Elf', hpmax: '14', int: '16' };
    await request(app).post('/api/characters/ch1/download').set('Cookie', dm);
    const first = await card(app, dm);
    expect(first.cc).toMatchObject({ downloadedHow: 'button', sentAt: null });
    expect(first.cc.downloadedAt).toBeTruthy();
    // Confirm the details, then char-sheet changes HP: cc's copy follows on its own.
    const adopt = (await request(app).get('/api/characters/ch1/adopt').set('Cookie', dm)).body;
    await request(app).post('/api/characters/ch1/adopt').set('Cookie', dm).send({ classes: adopt.proposal.classes.map((c) => ({ ...c.match, level: c.level })), scores: adopt.proposal.scores, hpMax: 14 });
    ch.data = { ...ch.data, hpmax: '20' };
    const auto = await card(app, dm);
    expect(auto.sync.pulled.length).toBeGreaterThan(0);
    expect(auto.cc.downloadedHow).toBe('auto');
  });
});

describe('the character screen', () => {
  it('the old History address opens the Backups section of the character screen', async () => {
    const { app } = await setup();
    const res = await request(app).get('/history?id=ch1');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/character?id=ch1#backups');
  });

  it('shows the whole character now: cc copy, every sheet field and the pictures', async () => {
    const { app, dm } = await setup();
    await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
    cs.state.characters.find((c) => c.id === 'ch1').data = { name: 'Arwil', gp: '7', notes: 'hello' };
    const v = (await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect(v).toMatchObject({ name: 'Arwil', status: 'changed', sheet: { gp: '7', notes: 'hello' }, sentAt: null });
    expect(v.character.classes[0].name).toBe('Wizard');
    // Pictures are shown straight from char-sheet's files; cc serves none itself.
    expect(v.pictures.map((p) => [p.name, p.isPortrait, p.url])).toEqual([
      ['portrait.png', true, `${cs.url}/uploads/c1/characters/p1`], ['page.html', false, `${cs.url}/uploads/c1/characters/x1`]]);
    expect((await request(app).get('/api/characters/ch1/pictures/p1').set('Cookie', dm)).status).toBe(404);
  });

  it('only char-sheet upload paths become picture links', async () => {
    const { app, dm } = await setup();
    cs.state.media.ch1 = [{ id: 'z', name: 'odd', mimeType: 'image/png', dataUrl: 'javascript:alert(1)', isPortrait: false },
      { id: 'y', name: 'up', mimeType: 'image/png', dataUrl: '/uploads/../server.js', isPortrait: false }];
    const v = (await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect(v.pictures.map((p) => p.url)).toEqual([null, null]);
  });

  it('lists what changed and is not on char-sheet yet, value by value, and what Send would write', async () => {
    const { app, dm } = await setup();
    await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
    const fresh = (await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect(fresh.changes).toMatchObject({ never: true, rows: [] });
    expect(fresh.changes.send).toEqual(['the whole character (the sheet was empty)']);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect((await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body.changes).toBeNull();   // in sync: nothing to show
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W });
    const v = (await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect(v.changes.never).toBe(false);
    expect(v.changes.rows).toEqual(expect.arrayContaining([{ label: 'Level', before: '1', after: '2' }]));
    expect(v.changes.sent.derived.level).toBe(1);   // the copy char-sheet has, for marking changed values
    expect(v.changes.send.join(' ')).toMatch(/Level: 1 → 2/);
  });

  it('a player sees their own character now, but not another’s and not History', async () => {
    const { app, dm } = await setup();
    const v = (await request(app).post('/api/characters/ch1/versions').set('Cookie', dm)).body;
    const player = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    expect((await request(app).get('/api/characters/ch1/view').set('Cookie', player)).status).toBe(200);
    expect((await request(app).get('/api/characters/ch3/view').set('Cookie', player)).status).toBe(403);
    expect((await request(app).get(`/api/characters/ch1/versions/${v.id}`).set('Cookie', player)).status).toBe(403);
  });
});
