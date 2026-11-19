// Written by Irmak Hakman — 2026-11-19 17:05
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

describe('characters list', () => {
  it('shows the DM every character, with status', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const cookie = await signIn(request, app);
    const res = await request(app).get('/api/characters').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const ids = res.body.map((c) => c.charsheetId);
    expect(ids).toContain('ch1');
    expect(res.body.find((c) => c.charsheetId === 'ch1').status).toBe('empty');
    expect(res.body.find((c) => c.charsheetId === 'ch3').status).toBe('charsheet-only');
  });

  it('shows a player only their own character', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const cookie = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    const res = await request(app).get('/api/characters').set('Cookie', cookie);
    expect(res.body.map((c) => c.charsheetId)).toEqual(['ch1']);
  });

  it('needs a sign-in', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const res = await request(app).get('/api/characters');
    expect(res.status).toBe(401);
  });
});

describe('character slots', () => {
  it('lets the DM add an empty slot in char-sheet', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const cookie = await signIn(request, app);
    const res = await request(app).post('/api/characters/slots').set('Cookie', cookie).send({ name: 'Slot for Ana' });
    expect(res.status).toBe(201);
    expect(cs.state.characters.find((c) => c.id === res.body.charsheetId).name).toBe('Slot for Ana');
  });

  it('refuses slots for players', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const cookie = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    const res = await request(app).post('/api/characters/slots').set('Cookie', cookie).send({ name: 'x' });
    expect(res.status).toBe(403);
  });
});
