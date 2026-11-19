// Written by Irmak Hakman — 2026-11-19 18:05
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const valid = { hpMethod: 'roll', abilityMethods: { standardArray: true, pointBuy: false, rolled: true }, multiclass: false, feats: true, allowedBooks: ['XPHB'] };

describe('campaign settings', () => {
  it('starts with the defaults: average HP, all imported books', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const cookie = await signIn(request, app);
    await request(app).post('/api/books/XPHB/import').set('Cookie', cookie);
    const res = await request(app).get('/api/settings').set('Cookie', cookie);
    expect(res.body.settings.hpMethod).toBe('average');
    expect(res.body.settings.allowedBooks).toBeNull();
    expect(res.body.allowedNow).toEqual(['XPHB']);
  });

  it('lets the DM save them and players read them', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const dm = await signIn(request, app);
    await request(app).post('/api/books/XPHB/import').set('Cookie', dm);
    const put = await request(app).put('/api/settings').set('Cookie', dm).send(valid);
    expect(put.status).toBe(200);
    const player = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    const got = await request(app).get('/api/settings').set('Cookie', player);
    expect(got.body.settings).toEqual(valid);
    expect((await request(app).put('/api/settings').set('Cookie', player).send(valid)).status).toBe(403);
  });

  it('refuses books that are not imported and an empty method list', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const dm = await signIn(request, app);
    expect((await request(app).put('/api/settings').set('Cookie', dm).send({ ...valid, allowedBooks: ['NSB'] })).status).toBe(400);
    expect((await request(app).put('/api/settings').set('Cookie', dm).send({ ...valid, allowedBooks: null, abilityMethods: {} })).status).toBe(400);
  });
});
