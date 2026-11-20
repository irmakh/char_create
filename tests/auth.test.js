// Written by Irmak Hakman — 2026-11-20 15:44
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

describe('sign-in through char-sheet', () => {
  it('lists campaigns and the characters a player can sign in to', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const list = await request(app).get('/api/auth/campaigns');
    expect(list.body[0]).toEqual({ id: 'c1', name: 'Test Campaign', slug: 'test', description: '', closed: false });
    expect(list.body.map((c) => c.id)).toEqual(['c1', 'c2']);
    const one = await request(app).get('/api/auth/campaigns/c1');
    expect(one.body.characters.slice(0, 2)).toEqual([{ id: 'ch1', name: 'Arwil', hasPassword: true }, { id: 'ch2', name: '', hasPassword: false }]);
  });

  it('passes char-sheet captcha through without caching', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const res = await request(app).get('/api/auth/captcha');
    expect(res.body.image).toMatch(/^data:image\/png/);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('signs a DM in, keeps the char-sheet token on the server, and signs out', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const cookie = await signIn(request, app);
    expect(cookie).toMatch(/^cc_sid=/);
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.body.user).toEqual({ role: 'dm', campaignId: 'c1', campaignName: 'Test Campaign' });
    expect(JSON.stringify(me.body)).not.toContain('rpgs_');
    await request(app).post('/api/auth/logout').set('Cookie', cookie);
    const after = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(after.status).toBe(401);
  });

  it('marks the session cookie Secure only behind HTTPS', async () => {
    const plain = makeApp({ charsheetUrl: cs.url }).app;
    expect(await signIn(request, plain)).toMatch(/^cc_sid=/);
    const cap = await request(plain).get('/api/auth/captcha');
    const r1 = await request(plain).post('/api/auth/login').send({ campaignId: 'c1', type: 'dm', password: 'dmpw', captchaId: cap.body.id, captchaAnswer: '7' });
    expect(r1.headers['set-cookie'][0]).not.toMatch(/Secure/);
    const { loadConfig } = await import('../server/config.js');
    expect(loadConfig({ SSL_KEY: '/k', SSL_CERT: '/c' }).secureCookies).toBe(true);
    expect(loadConfig({}).secureCookies).toBe(false);
  });

  it('signs a player in to their character', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const cookie = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.body.user).toMatchObject({ role: 'character', characterId: 'ch1', characterName: 'Arwil' });
  });

  it('passes char-sheet refusals through with their status and code', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const cap = await request(app).get('/api/auth/captcha');
    const res = await request(app).post('/api/auth/login').send({ campaignId: 'c1', type: 'dm', password: 'dmpw', captchaId: cap.body.id, captchaAnswer: '8' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CAPTCHA_WRONG');
    const cap2 = await request(app).get('/api/auth/captcha');
    const bad = await request(app).post('/api/auth/login').send({ campaignId: 'c1', type: 'dm', password: 'nope', captchaId: cap2.body.id, captchaAnswer: '7' });
    expect(bad.status).toBe(401);
  });

  it('lets a player claim an empty character slot by choosing its password', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const cap = await request(app).get('/api/auth/captcha');
    const first = await request(app).post('/api/auth/login').send({ campaignId: 'c1', type: 'character', characterId: 'ch2', password: '', captchaId: cap.body.id, captchaAnswer: '7' });
    expect(first.body).toMatchObject({ needsSetup: true, characterId: 'ch2', setupTicket: 'ticket-ch2' });
    const setup = await request(app).post('/api/auth/setup-password').send({ campaignId: 'c1', characterId: 'ch2', newPassword: 'secret', setupTicket: first.body.setupTicket });
    expect(setup.status).toBe(200);
    expect(setup.body.user).toMatchObject({ role: 'character', characterId: 'ch2' });
  });

  it('rejects incomplete sign-in requests before calling char-sheet', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const res = await request(app).post('/api/auth/login').send({ campaignId: 'c1', type: 'dm' });
    expect(res.status).toBe(400);
  });

  it('says so when char-sheet cannot be reached', async () => {
    const { app } = makeApp({ charsheetUrl: 'http://127.0.0.1:9' });
    const res = await request(app).get('/api/auth/campaigns');
    expect(res.status).toBe(502);
    expect(res.body.code).toBe('CHARSHEET_DOWN');
  });
});
