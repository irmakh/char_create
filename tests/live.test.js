// Written by Irmak Hakman — 2026-11-20 13:53
// Live sync: cc's websocket to char-sheet (fake sockets here) pulls announced changes and tells open cc pages.
import { describe, it, expect } from 'vitest';
import { openDb } from '../server/db.js';
import { createLiveHub } from '../server/lib/live.js';

function fakeSocket(url) {
  const s = { url, closed: false, close() { s.closed = true; } };
  return s;
}
function setup() {
  const db = openDb(':memory:');
  const exp = new Date(Date.now() + 3600e3).toISOString();
  const add = (id, user, token) => db.prepare('INSERT INTO sessions (id, user_json, cs_token, expires_at) VALUES (?, ?, ?, ?)').run(id, JSON.stringify(user), token, exp);
  add('s1', { campaignId: 'c1', role: 'character', characterId: 'ch1', characterName: 'Arwil' }, 'tok-player');
  add('s2', { campaignId: 'c1', role: 'dm' }, 'tok-dm');
  db.prepare("INSERT INTO characters (campaign_id, owner, name, data_json, charsheet_id, created_at, updated_at) VALUES ('c1', 'ch1', 'Arwil', '{}', 'ch1', 'x', 'x')").run();
  const sockets = [];
  const hub = createLiveHub({ db, charsheetUrl: 'http://127.0.0.1:3000', connect: (u) => { const s = fakeSocket(u); sockets.push(s); return s; }, log: { warn() {} } });
  const synced = [];
  hub.setSyncer(async (sess, csId) => { synced.push([sess.user.role, csId]); return { pulled: ['HP 10 → 7'] }; });
  // An open cc page of the player and one of the DM.
  const pages = {};
  for (const [name, user] of [['player', { campaignId: 'c1', role: 'character', characterId: 'ch1' }], ['dm', { campaignId: 'c1', role: 'dm' }], ['other', { campaignId: 'c1', role: 'character', characterId: 'ch9' }]]) {
    const out = [];
    pages[name] = out;
    hub.addBrowser({ session: { user }, on() {} }, { set() {}, write: (t) => out.push(t) });
  }
  const events = (name) => pages[name].filter((t) => t.startsWith('event: cc')).map((t) => JSON.parse(t.split('data: ')[1]));
  return { db, hub, sockets, synced, events };
}

describe('live sync with char-sheet', () => {
  it('connects to char-sheet’s websocket with the DM’s token for the campaign', () => {
    const { sockets } = setup();
    expect(sockets).toHaveLength(1);
    expect(sockets[0].url).toBe('ws://127.0.0.1:3000/ws?campaign=c1&token=tok-dm');
  });

  it('a change char-sheet announces is pulled into cc and the pages that may see it are told', async () => {
    const { hub, sockets, synced, events } = setup();
    sockets[0].onmessage({ data: JSON.stringify({ event: 'characters', data: { action: 'updated', id: 'ch1', keys: ['hpcur'] } }) });
    await hub._characterChanged('c1', 'nothing-pending');   // wait for the queue
    await new Promise((r) => setTimeout(r, 10));
    expect(synced).toEqual([['dm', 'ch1']]);
    expect(events('player')).toEqual([{ type: 'character', id: 'ch1', pulled: ['HP 10 → 7'], needsConfirm: false, conflict: false }]);
    expect(events('dm').filter((e) => e.id === 'ch1')).toHaveLength(1);
    expect(events('other').filter((e) => e.id === 'ch1')).toEqual([]);   // another player's page hears nothing about ch1
  });

  it('does not pull back a change cc wrote itself', async () => {
    const { hub, synced, events } = setup();
    hub.ownWrite('c1', 'ch1');
    await hub._characterChanged('c1', 'ch1');
    expect(synced).toEqual([]);
    expect(events('player')).toEqual([]);
  });

  it('when char-sheet ends the session behind the socket, it reconnects with another person’s token', async () => {
    const { sockets } = setup();
    sockets[0].onclose({ code: 4401 });
    await new Promise((r) => setTimeout(r, 150));
    expect(sockets).toHaveLength(2);
    expect(sockets[1].url).toMatch(/token=tok-player$/);
  });

  it('closing a campaign tells every open page but the admin’s, and ends those streams', () => {
    const { hub, events } = setup();
    const adminOut = [];
    hub.addBrowser({ session: { user: { campaignId: 'c1', role: 'dm', admin: true } }, on() {} }, { set() {}, write: (t) => adminOut.push(t), end() {} });
    hub.closeCampaign('c1');
    for (const p of ['player', 'dm', 'other']) expect(events(p)).toEqual([{ type: 'closed' }]);
    expect(adminOut.filter((t) => t.startsWith('event: cc'))).toEqual([]);
  });

  it('a new or deleted character makes open lists reload', () => {
    const { sockets, events } = setup();
    sockets[0].onmessage({ data: JSON.stringify({ event: 'characters', data: { action: 'created', id: 'ch7' } }) });
    expect(events('other')).toEqual([{ type: 'list' }]);
  });
});
