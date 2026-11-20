// Written by Irmak Hakman — 2026-11-20 13:53
// The admin (char-sheet's super-admin) can close logins to a campaign: everyone else in it is signed out at once and
// cannot sign in until it opens again; the admin keeps working in it freely.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

describe('campaign logins (admin)', () => {
  it('the admin signs in with char-sheet’s admin password and works in the campaign as its DM', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const admin = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    const me = (await request(app).get('/api/auth/me').set('Cookie', admin)).body.user;
    expect(me).toMatchObject({ role: 'dm', admin: true, campaignId: 'c1', campaignName: 'Test Campaign', campaignClosed: false });
    expect((await request(app).get('/api/characters').set('Cookie', admin)).status).toBe(200);
    const bad = await request(app).post('/api/auth/login').send({ campaignId: 'c1', type: 'admin', password: 'nope', captchaId: (await request(app).get('/api/auth/captcha')).body.id, captchaAnswer: '7' });
    expect(bad.status).toBe(401);
  });

  it('closing signs out the DM and players at once, refuses their sign-ins, and leaves the admin in', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const admin = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    const dm = await signIn(request, app);
    const player = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    const list = (await request(app).get('/api/auth/admin/campaigns').set('Cookie', admin)).body;
    expect(list[0]).toMatchObject({ id: 'c1', closed: false, signedIn: 2, current: true });

    // Only the admin may close.
    expect((await request(app).put('/api/auth/admin/campaigns/c1').set('Cookie', dm).send({ closed: true })).status).toBe(403);
    const out = await request(app).put('/api/auth/admin/campaigns/c1').set('Cookie', admin).send({ closed: true });
    expect(out.body).toMatchObject({ closed: true, signedOut: 2 });

    for (const who of [dm, player]) {
      const res = await request(app).get('/api/characters').set('Cookie', who);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('CAMPAIGN_CLOSED');
    }
    await expect(signIn(request, app)).rejects.toThrow(/CAMPAIGN_CLOSED/);
    await expect(signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' })).rejects.toThrow(/CAMPAIGN_CLOSED/);
    expect((await request(app).get('/api/auth/campaigns')).body[0].closed).toBe(true);

    // The admin still works in it, and can sign in to it again.
    expect((await request(app).get('/api/characters').set('Cookie', admin)).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Cookie', admin)).body.user.campaignClosed).toBe(true);
    await signIn(request, app, { type: 'admin', password: 'adminpw' });

    // Open again: everyone can sign in.
    await request(app).put('/api/auth/admin/campaigns/c1').set('Cookie', admin).send({ closed: false });
    const back = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    expect((await request(app).get('/api/characters').set('Cookie', back)).status).toBe(200);
  });

  it('a session started before the close (another cc page still open) ends at its next request', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const admin = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    const dm = await signIn(request, app);
    // Closed straight in the database, as if by another server process: the session gate still catches it.
    app.get('access').set('c1', true);
    expect((await request(app).get('/api/auth/me').set('Cookie', dm)).body.code).toBe('CAMPAIGN_CLOSED');
    app.get('access').set('c1', false);
    expect((await request(app).get('/api/auth/me').set('Cookie', admin)).status).toBe(200);
  });
});
