// Written by Irmak Hakman — 2026-11-19 18:15
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const bg = { kind: 'background', name: 'Lamplighter', abilities: ['dex', 'int', 'wis'], skills: ['Investigation', 'Survival'], feat: { name: 'Alert', source: 'XPHB' }, shown: true };
const feat = { kind: 'feat', name: 'Night Eyes', category: 'G', benefits: 'See in the dark.', abilityIncrease: ['wis'], shown: false };

describe('homemade feats and backgrounds', () => {
  it('lets the DM create them; players see only shown ones', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const dm = await signIn(request, app);
    expect((await request(app).post('/api/homebrew').set('Cookie', dm).send(bg)).status).toBe(201);
    const f = await request(app).post('/api/homebrew').set('Cookie', dm).send(feat);
    expect(f.body.minLevel).toBe(4);
    expect((await request(app).get('/api/homebrew').set('Cookie', dm)).body).toHaveLength(2);
    const player = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    const seen = await request(app).get('/api/homebrew').set('Cookie', player);
    expect(seen.body.map((x) => x.name)).toEqual(['Lamplighter']);
    expect((await request(app).post('/api/homebrew').set('Cookie', player).send(bg)).status).toBe(403);
  });

  it('checks the background shape: 3 abilities, 2 skills, an origin feat', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const dm = await signIn(request, app);
    const res = await request(app).post('/api/homebrew').set('Cookie', dm).send({ ...bg, abilities: ['dex'], skills: [] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/abilities.*skills/);
  });

  it('updates and deletes', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const dm = await signIn(request, app);
    const made = await request(app).post('/api/homebrew').set('Cookie', dm).send(feat);
    const up = await request(app).put(`/api/homebrew/${made.body.id}`).set('Cookie', dm).send({ ...feat, name: 'Night Sight', shown: true });
    expect(up.body).toMatchObject({ name: 'Night Sight', shown: true });
    expect((await request(app).delete(`/api/homebrew/${made.body.id}`).set('Cookie', dm)).status).toBe(200);
    expect((await request(app).get('/api/homebrew').set('Cookie', dm)).body).toHaveLength(0);
  });
});
