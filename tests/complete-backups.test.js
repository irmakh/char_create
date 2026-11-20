// Written by Irmak Hakman — 2026-11-20 15:58
// Complete backups: every version holds cc's copy and the whole char-sheet record (name, sheet, pictures). When
// char-sheet cannot be read completely the change is refused; versions from before are kept and marked Incomplete.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });
const PNG = Buffer.from('fake-png-bytes');
const JPG = Buffer.from('fake-jpg-bytes');
beforeEach(() => {
  cs.state.characters.find((c) => c.id === 'ch1').data = {};
  cs.state.mediaDown = false;
  cs.state.files = { '/uploads/c1/characters/p1': { mime: 'image/png', data: PNG }, '/uploads/c1/characters/p2': { mime: 'image/jpeg', data: JPG } };
  cs.state.media = { ch1: [
    { id: 'p1', name: 'portrait.png', mimeType: 'image/png', dataUrl: '/uploads/c1/characters/p1', isPortrait: true },
    { id: 'p2', name: 'map.jpg', mimeType: 'image/jpeg', dataUrl: '/uploads/c1/characters/p2', isPortrait: false },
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
  await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  return { app, db, dm };
}

describe('complete backups', () => {
  it('a version holds cc’s copy, the char-sheet name, every sheet field and the list of pictures (no copies)', async () => {
    const { app, db, dm } = await setup();
    cs.state.characters.find((c) => c.id === 'ch1').data = { name: 'Arwil', gp: '50', notes: 'secret door' };
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const list = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body;
    expect(list[0]).toMatchObject({ reason: 'Before sending to char-sheet', complete: true, hasCc: true, hasSheet: true, pictures: 2 });
    const full = (await request(app).get(`/api/characters/ch1/versions/${list[0].id}`).set('Cookie', dm)).body;
    expect(full).toMatchObject({ complete: true, name: 'Arwil', sheet: { name: 'Arwil', gp: '50', notes: 'secret door' } });
    // Shown straight from char-sheet's own files.
    expect(full.pictures).toEqual([
      { name: 'portrait.png', isPortrait: true, url: `${cs.url}/uploads/c1/characters/p1` },
      { name: 'map.jpg', isPortrait: false, url: `${cs.url}/uploads/c1/characters/p2` }]);
    expect((await request(app).post('/api/characters/ch1/versions').set('Cookie', dm)).status).toBe(201);
    expect(db.prepare('SELECT COUNT(*) AS n FROM version_media').get().n).toBe(0);   // cc keeps no picture files
    expect(db.prepare('SELECT COUNT(*) AS n FROM character_versions WHERE complete = 1').get().n).toBe(2);
  });

  it('refuses a Send when char-sheet cannot be read completely, and saves no half backup', async () => {
    const { app, db, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    const before = db.prepare('SELECT COUNT(*) AS n FROM character_versions').get().n;
    cs.state.mediaDown = true;   // the sheet answers, the pictures do not
    const res = await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('BACKUP_FAILED');
    expect(db.prepare('SELECT COUNT(*) AS n FROM character_versions').get().n).toBe(before);
    expect(ch.data).toEqual({});   // nothing sent
    // A level up changes only cc and takes no backup, so it does not need char-sheet's pictures.
    expect((await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W })).status).toBe(200);
    expect((await request(app).post('/api/characters/ch1/versions').set('Cookie', dm)).status).toBe(503);
    expect((await request(app).get('/api/characters/ch1/export').set('Cookie', dm)).status).toBe(503);
  });

  it('a backup does not need char-sheet’s picture files, only its picture list', async () => {
    const { app, dm } = await setup();
    cs.state.files = {};   // char-sheet's files are not read at all
    const res = await request(app).post('/api/characters/ch1/versions').set('Cookie', dm);
    expect(res.status).toBe(201);
    const full = (await request(app).get(`/api/characters/ch1/versions/${res.body.id}`).set('Cookie', dm)).body;
    expect(full.pictures.map((p) => p.name)).toEqual(['portrait.png', 'map.jpg']);
  });

  it('Restore, then Send, puts the sheet back and leaves char-sheet’s pictures as they are', async () => {
    const { app, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    ch.data = { name: 'Arwil', gp: '50' };
    const v = (await request(app).post('/api/characters/ch1/versions').set('Cookie', dm)).body;
    // Afterwards: the portrait is deleted, a new picture added, gold spent.
    ch.data = { name: 'Arwil', gp: '1' };
    cs.state.media.ch1 = [cs.state.media.ch1[1]];
    cs.state.files['/uploads/c1/characters/n1'] = { mime: 'image/png', data: Buffer.from('new') };
    cs.state.media.ch1.push({ id: 'n1', name: 'new.png', mimeType: 'image/png', dataUrl: '/uploads/c1/characters/n1', isPortrait: true });

    const res = await request(app).post(`/api/characters/ch1/versions/${v.id}/restore`).set('Cookie', dm).send({});
    expect(res.status).toBe(200);
    expect(ch.data.gp).toBe('1');                 // restoring alone does not touch char-sheet
    expect(cs.state.media.ch1.map((m) => m.name)).toEqual(['map.jpg', 'new.png']);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);   // the Send button puts the sheet back
    expect(ch.data).toMatchObject({ name: 'Arwil', gp: '50', level: '1' });   // that sheet, made the same as cc's copy
    expect(cs.state.media.ch1.map((m) => m.name)).toEqual(['map.jpg', 'new.png']);   // pictures are never changed by cc
  });

  it('versions saved before complete backups are kept, marked Incomplete, and cannot restore char-sheet', async () => {
    const { app, db, dm } = await setup();
    const old = db.prepare(`INSERT INTO character_versions (campaign_id, charsheet_id, created_at, reason, level, summary, cc_json, sheet_json, synced)
      VALUES ('c1', 'ch1', '2026-11-19T10:00:00.000Z', 'Before level up to 2', 1, '', (SELECT data_json FROM characters WHERE charsheet_id = 'ch1'), '{"name":"Arwil"}', 0)`).run().lastInsertRowid;
    const v = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body.find((x) => x.id === Number(old));
    expect(v).toMatchObject({ complete: false, pictures: null });
    // cc's copy alone comes back, without a "send the whole old sheet" afterwards.
    const ccOnly = await request(app).post(`/api/characters/ch1/versions/${old}/restore`).set('Cookie', dm).send({});
    expect(ccOnly.status).toBe(200);
    expect(ccOnly.body.restored).toEqual({ cc: true, sheetOnSend: false });
    expect((await request(app).get('/api/characters/ch1').set('Cookie', dm)).body.character.restoredFrom).toBeUndefined();
  });

  it('a backup file carries no pictures; an older file with pictures still uploads, its pictures ignored', async () => {
    const { app, dm } = await setup();
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    ch.data = { name: 'Arwil', gp: '50' };
    const file = JSON.parse((await request(app).get('/api/characters/ch1/export').set('Cookie', dm)).text);
    expect(file.complete).toBe(true);
    expect(file.media).toBeUndefined();
    const older = { ...file, media: [{ name: 'old.png', isPortrait: true, mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }] };
    const pv = await request(app).post('/api/characters/ch1/import').set('Cookie', dm).send({ file: older, preview: true });
    expect(pv.body.pictures).toMatch(/stay as they are in char-sheet/);
    expect((await request(app).post('/api/characters/ch1/import').set('Cookie', dm).send({ file: older })).status).toBe(200);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(cs.state.media.ch1.map((m) => m.name)).toEqual(['portrait.png', 'map.jpg']);   // untouched
  });
});
