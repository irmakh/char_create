// Written by Irmak Hakman — 2026-11-20 16:06
// Robustness fixes from the review: a cookie cc cannot read, char-sheet ending a session, a damaged backup file,
// and a closed campaign's sessions no longer used for the live link.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { openDb } from '../server/db.js';
import { createLiveHub } from '../server/lib/live.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

describe('robustness', () => {
  it('a cookie this app cannot read (set by another kimse.me site) does not break any page', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const dm = await signIn(request, app);
    const res = await request(app).get('/api/auth/me').set('Cookie', `other=%E0%A4%A; ${dm}`);
    expect(res.status).toBe(200);
    expect((await request(app).get('/api/health').set('Cookie', 'x=%')).status).toBe(200);
  });

  it('when char-sheet no longer knows the session, cc signs the person out with a message', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    const dm = await signIn(request, app);
    cs.state.tokens = {};   // char-sheet restarted: every session it had is gone
    const res = await request(app).get('/api/characters').set('Cookie', dm);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('SESSION_ENDED');
    expect((await request(app).get('/api/auth/me').set('Cookie', dm)).body.code).toBe('SIGNED_OUT');
  });

  it('a damaged backup file is refused, and one bad stored copy never breaks the Characters list', async () => {
    const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const dm = await signIn(request, app);
    await importBook(request, app);
    const file = { format: 'character-creator/character', version: 1, character: { name: 'X', classes: [null], derived: {} } };
    const res = await request(app).post('/api/characters/ch1/import').set('Cookie', dm).send({ file });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_FILE');
    // A damaged copy already in the database (from before this check): the list still loads.
    db.prepare("INSERT INTO characters (campaign_id, owner, name, data_json, charsheet_id, created_at, updated_at) VALUES ('c1', 'ch2', 'Broken', ?, 'ch2', 'x', 'x')")
      .run(JSON.stringify({ name: 'Broken', classes: [null], derived: {} }));
    expect((await request(app).get('/api/characters').set('Cookie', dm)).status).toBe(200);
  });

  it('char-sheet’s sign-in sees each person’s own address (as Caddy passes it), not cc as one caller', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url });
    cs.state.seen.length = 0;
    const cap = await request(app).get('/api/auth/captcha').set('X-Forwarded-For', '203.0.113.7');
    await request(app).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.7')
      .send({ campaignId: 'c1', type: 'dm', password: 'dmpw', captchaId: cap.body.id, captchaAnswer: '7' });
    const login = cs.state.seen.find((x) => x.path === '/api/auth/login');
    expect(login.forwardedFor).toBe('203.0.113.7');
  });

  it('a closed campaign’s people are not used for the live link; the admin still is', () => {
    const db = openDb(':memory:');
    const exp = new Date(Date.now() + 3600e3).toISOString();
    const add = (id, user, token) => db.prepare('INSERT INTO sessions (id, user_json, cs_token, expires_at) VALUES (?, ?, ?, ?)').run(id, JSON.stringify(user), token, exp);
    add('s1', { campaignId: 'c1', role: 'dm' }, 'tok-dm');
    const urls = [];
    let closed = true;
    const hub = createLiveHub({ db, charsheetUrl: 'http://x', connect: (u) => { urls.push(u); return { close() {} }; }, log: { warn() {} }, isClosed: () => closed });
    hub.reconcile();
    expect(urls).toEqual([]);                                  // the DM of a closed campaign: no link
    add('s2', { campaignId: 'c1', role: 'dm', admin: true }, 'tok-admin');
    hub.reconcile();
    expect(urls).toEqual(['ws://x/ws?campaign=c1&token=tok-admin']);
    closed = false;
  });
});
