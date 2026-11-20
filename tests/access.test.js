// Written by Irmak Hakman — 2026-11-20 15:58
// Who may reach what: a player only their own character, on every route; one campaign's DM nothing of another
// campaign; the live channel only for people signed in to an open campaign.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const draft = {
  class: { name: 'Wizard', source: 'XPHB' }, background: { name: 'Sage', source: 'XPHB' },
  species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage', speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
  skills: ['Investigation', 'Insight'], equipment: 'A', spells: { cantrips: [], prepared: [] }, name: 'Arwil',
};

async function setup() {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await importBook(request, app);
  cs.state.characters.find((c) => c.id === 'ch1').data = {};
  await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  return { app, db, dm };
}

describe('a player reaches only their own character', () => {
  it('every route about another player’s character answers 403', async () => {
    const { app, dm } = await setup();
    const v = (await request(app).post('/api/characters/ch1/versions').set('Cookie', dm)).body;
    const p3 = await signIn(request, app, { type: 'character', characterId: 'ch3', password: 'pw3' });
    const calls = [
      ['get', '/api/characters/ch1'], ['get', '/api/characters/ch1/view'],
      ['get', '/api/characters/ch1/levelup'], ['post', '/api/characters/ch1/levelup', { class: { name: 'Wizard', source: 'XPHB' } }],
      ['get', '/api/characters/ch1/adopt'], ['post', '/api/characters/ch1/adopt', {}],
      ['put', '/api/characters/ch1/build', { draft }], ['post', '/api/characters/ch1/push', {}], ['post', '/api/characters/ch1/download', {}],
      ['get', '/api/characters/ch1/export'], ['post', '/api/characters/ch1/import', { file: {} }],
      ['get', '/api/characters/ch1/versions'], ['post', '/api/characters/ch1/versions'], ['get', `/api/characters/ch1/versions/${v.id}`],
      ['post', `/api/characters/ch1/versions/${v.id}/restore`, {}], ['delete', `/api/characters/ch1/versions/${v.id}`],
    ];
    for (const [method, url, body] of calls) {
      const res = await request(app)[method](url).set('Cookie', p3).send(body);
      expect([method, url, res.status]).toEqual([method, url, 403]);
    }
    // Nothing changed for the owner.
    expect((await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body).toHaveLength(1);
  });
});

describe('one campaign’s DM sees nothing of another campaign', () => {
  it('characters, backups, homemade content and settings stay in their campaign', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/versions').set('Cookie', dm);
    await request(app).post('/api/homebrew').set('Cookie', dm)
      .send({ kind: 'feat', name: 'Night Eyes', category: 'G', benefits: 'See in the dark.', abilityIncrease: ['wis'], shown: true });
    const dm2 = await signIn(request, app, { campaignId: 'c2', password: 'dmpw2' });
    const list = (await request(app).get('/api/characters').set('Cookie', dm2)).body;
    expect(list.map((c) => c.charsheetId)).toEqual(['ch21']);
    const one = await request(app).get('/api/characters/ch1').set('Cookie', dm2);
    expect(one.body.character).toBeNull();                          // c1's copy is not given to c2
    expect((await request(app).get('/api/characters/ch1/view').set('Cookie', dm2)).body).toMatchObject({ character: null, sheet: null });
    expect((await request(app).get('/api/characters/ch1/versions').set('Cookie', dm2)).body).toEqual([]);
    expect((await request(app).get('/api/homebrew').set('Cookie', dm2)).body).toEqual([]);
    // A version id from campaign c1 cannot be read, restored or deleted from c2.
    const vid = (await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body[0].id;
    expect((await request(app).get(`/api/characters/ch1/versions/${vid}`).set('Cookie', dm2)).status).toBe(404);
    expect((await request(app).delete(`/api/characters/ch1/versions/${vid}`).set('Cookie', dm2)).status).toBe(404);
    expect((await request(app).get('/api/characters/ch1/versions').set('Cookie', dm)).body.length).toBeGreaterThan(0);
  });
});

describe('the live channel', () => {
  it('refuses people who are not signed in, and people of a closed campaign', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    expect((await request(app).get('/api/live')).status).toBe(401);
    const dm = await signIn(request, app);
    app.get('access').set('c1', true);
    const res = await request(app).get('/api/live').set('Cookie', dm);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('CAMPAIGN_CLOSED');
    app.get('access').set('c1', false);
  });

  it('the admin can move to another campaign', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const admin = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    const out = await request(app).post('/api/auth/admin/switch').set('Cookie', admin).send({ campaignId: 'c2' });
    expect(out.body.user).toMatchObject({ campaignId: 'c2', campaignName: 'Second Campaign', admin: true });
    expect((await request(app).get('/api/characters').set('Cookie', admin)).body.map((c) => c.charsheetId)).toEqual(['ch21']);
    const dm = await signIn(request, app);
    expect((await request(app).post('/api/auth/admin/switch').set('Cookie', dm).send({ campaignId: 'c2' })).status).toBe(403);
  });
});
