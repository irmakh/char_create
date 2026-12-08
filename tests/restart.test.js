// Written by Irmak Hakman — 2026-12-08 17:53
// Start over from level 1: a full backup first, the DM always, a player only with the campaign setting; the next
// Send replaces the old character in char-sheet (features text too) and keeps char-sheet's play state.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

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
  name: 'Nyx',
  alignment: 'Neutral Good',
});
const settings = (playerRestart) => ({ hpMethod: 'average', abilityMethods: { standardArray: true, pointBuy: true, rolled: false }, multiclass: true, feats: true, rareLanguages: false, playerRestart, allowedBooks: null });

async function setup() {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await importBook(request, app);
  const ch = cs.state.characters.find((c) => c.id === 'ch1');
  ch.data = { name: 'Arwil', class: 'Rogue', level: '3', species: 'Human', background: 'Criminal', dex: '16', hpmax: '24', hpcur: '20',
    features: 'Sneak Attack\nCunning Action\nThieves’ Cant', gp: '55', _items: '[{"name":"Rope"}]', _spells: '[{"name":"Old Spell","level":2}]' };
  await request(app).post('/api/characters/ch1/download').set('Cookie', dm);
  return { app, db, dm, ch };
}

describe('start over from level 1', () => {
  it('refuses without the restart flag, and for a player unless the campaign allows it', async () => {
    const { app, dm } = await setup();
    expect((await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft: draft() })).status).toBe(409);
    const p = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    const no = await request(app).put('/api/characters/ch1/build').set('Cookie', p).send({ draft: draft(), restart: true });
    expect(no.status).toBe(403);
    expect(no.body.code).toBe('RESTART_NOT_ALLOWED');
    expect((await request(app).put('/api/settings').set('Cookie', dm).send(settings(true))).body.settings.playerRestart).toBe(true);
    expect((await request(app).put('/api/characters/ch1/build').set('Cookie', p).send({ draft: draft(), restart: true })).status).toBe(200);
  });

  it('backs the old character up first, then the Send replaces it in char-sheet and keeps play state', async () => {
    const { app, dm, ch } = await setup();
    const res = await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft: draft(), restart: true });
    expect(res.status).toBe(200);
    expect(res.body.character.restarted).toMatchObject({ fromLevel: 3 });
    const versions = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body;
    expect(versions[0].reason).toBe('Before starting over from level 1 (was level 3)');
    expect(ch.data.class).toBe('Rogue');   // char-sheet not changed until the Send

    const preview = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(preview.body.changes).toContain('Features: the old character’s replaced with the new one’s');
    const push = await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    expect(push.status).toBe(200);
    expect(ch.data).toMatchObject({ name: 'Nyx', class: 'Wizard', level: '1', hpmax: '8', hpcur: '8', gp: '55' });
    expect(ch.data.features).not.toMatch(/Sneak Attack|Cunning Action/);
    expect(ch.data._items).toBe('[{"name":"Rope"}]');
    expect(JSON.parse(ch.data._spells).map((s) => s.name)).toEqual(['Fire Bolt', 'Magic Missile']);
    const after = (await request(app).get('/api/characters/ch1').set('Cookie', dm)).body;
    expect(after.character.restarted).toBeUndefined();
    expect(after.status).toBe('synced');
  });
});
