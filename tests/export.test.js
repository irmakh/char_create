// Written by Irmak Hakman — 2026-11-20 14:20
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

async function setup() {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await request(app).post('/api/books/XPHB/import').set('Cookie', dm);
  await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
  return { app, db, dm };
}

describe('export', () => {
  it('downloads the cc copy and the char-sheet sheet as a file', async () => {
    const { app, dm } = await setup();
    const res = await request(app).get('/api/characters/ch1/export').set('Cookie', dm);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="Arwil-\d{4}-\d\d-\d\d\.json"/);
    const file = JSON.parse(res.text);
    expect(file).toMatchObject({ format: 'character-creator/character', version: 1, charsheetId: 'ch1', name: 'Arwil' });
    expect(file.character.derived.level).toBe(1);
    expect(file.sheet.class).toBe('Wizard');
  });

  it('keeps players to their own character', async () => {
    const { app } = await setup();
    const p3 = await signIn(request, app, { type: 'character', characterId: 'ch3', password: 'pw3' });
    expect((await request(app).get('/api/characters/ch1/export').set('Cookie', p3)).status).toBe(403);
    expect((await request(app).post('/api/characters/ch1/import').set('Cookie', p3).send({ file: {} })).status).toBe(403);
  });
});

describe('import', () => {
  it('previews without changing anything, then imports into cc only; the next Send puts the file’s sheet on char-sheet', async () => {
    const { app, dm } = await setup();
    const file = JSON.parse((await request(app).get('/api/characters/ch1/export').set('Cookie', dm)).text);
    // Change things after the export.
    await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: { name: 'Wizard', source: 'XPHB' } });
    const ch = cs.state.characters.find((c) => c.id === 'ch1');
    ch.data = { ...ch.data, hpcur: '2', gp: '999' };

    const pv = await request(app).post('/api/characters/ch1/import').set('Cookie', dm).send({ file, preview: true });
    expect(pv.body).toMatchObject({ preview: true, name: 'Arwil', otherCharacter: false });
    expect(pv.body.cc.find((r) => r.label === 'Level')).toEqual({ label: 'Level', before: '2', after: '1' });
    expect(ch.data.gp).toBe('999'); // nothing changed by the preview

    const ok = await request(app).post('/api/characters/ch1/import').set('Cookie', dm).send({ file });
    expect(ok.body.imported).toEqual({ cc: true, sheetOnSend: true });
    expect(ch.data.gp).toBe('999');   // char-sheet does not change on import
    expect((await request(app).get('/api/characters/ch1').set('Cookie', dm)).body.character.derived.level).toBe(1);
    // The file's sheet waits in Backups for the next Send; no backup of the state before is taken.
    const list = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body;
    expect(list.map((x) => x.reason)).toEqual([expect.stringMatching(/^Uploaded backup file \(from /), 'Before sending to char-sheet']);
    expect(pv.body.unsent).toBe(true);   // the level up was not sent: the page warns it will be lost
    const pv2 = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(pv2.body.changes[0]).toMatch(/from the uploaded backup file/);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(ch.data.gp).toBeUndefined();
    expect(ch.data.hpcur).toBe(file.sheet.hpcur);
  });

  it('refuses files that are not character files', async () => {
    const { app, dm } = await setup();
    const res = await request(app).post('/api/characters/ch1/import').set('Cookie', dm).send({ file: { hello: 1 } });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_FILE');
  });

  it('warns when the file is from another character', async () => {
    const { app, dm } = await setup();
    const file = JSON.parse((await request(app).get('/api/characters/ch1/export').set('Cookie', dm)).text);
    const pv = await request(app).post('/api/characters/ch2/import').set('Cookie', dm).send({ file, preview: true });
    expect(pv.body.otherCharacter).toBe(true);
  });
});
