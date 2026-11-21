// Written by Irmak Hakman — 2026-11-21 15:40
// Test helpers: an app with an in-memory database, and a fake char-sheet server that behaves like the real API
// for the routes cc uses (context/charsheet_api_requests.md). The real char-sheet is never called from tests.

import http from 'node:http';
import express from 'express';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { createCharsheetClient } from '../server/lib/charsheet.js';
import { levelUpOptions } from '../server/lib/rules/levelup.js';
import { classSpells } from '../server/lib/rules/build.js';

export async function startFakeCharsheet() {
  const app = express();
  app.use(express.json());
  const state = {
    campaigns: [{ id: 'c1', name: 'Test Campaign', slug: 'test', description: '' }, { id: 'c2', name: 'Second Campaign', slug: 'second', description: '' }],
    characters: [
      { id: 'ch1', name: 'Arwil', password: 'pw1', data: {} },
      { id: 'ch2', name: '', password: null, data: {} },
      { id: 'ch21', name: 'Zara', password: 'pw21', data: { name: 'Zara' }, campaign: 'c2' },
      { id: 'ch3', name: 'Borin', password: 'pw3', data: { name: 'Borin', class: 'Wizard', subclass: 'Evoker', level: '5', species: 'Elf (Wood Lineage)', background: 'Lamplighter', str: '8', dex: '14', con: '14', int: '18', wis: '12', cha: '10', hpmax: '32', feats: 'Alert (Background: Sage)\nMystery Feat', features: 'My own notes', 'sk-prof-2': true, 'sk-exp-2': true, 'prof-armor': 'Light' } },
    ],
    dmPassword: 'dmpw',
    dmPasswords: { c2: 'dmpw2' },
    tokens: {},
    captchas: {},
    nextId: 4,
    seen: [],
  };
  // Like char-sheet, a session belongs to one campaign (the admin's to none: it works in every campaign).
  const tok = (role, extra) => { const t = 'rpgs_' + Math.random().toString(36).slice(2); state.tokens[t] = { role, ...extra }; return t; };
  const camp = (req) => req.get('X-Campaign-Id');
  const inCamp = (ch, req) => (ch.campaign || 'c1') === camp(req);
  const findCh = (req, id = req.params.id) => state.characters.find((x) => x.id === id && inCamp(x, req));
  const needCampaign = (req, res) => {
    state.seen.push({ path: req.path, campaign: req.get('X-Campaign-Id'), forwardedFor: req.get('X-Forwarded-For') });
    if (!state.campaigns.some((c) => c.id === camp(req))) { res.status(409).json({ error: 'No campaign', code: 'NO_CAMPAIGN' }); return false; }
    return true;
  };
  const who = (req) => {
    const t = state.tokens[req.get('X-Master-Password') || req.get('X-Character-Password')];
    return t && (t.admin || t.campaign === camp(req)) ? t : undefined;
  };

  // Like char-sheet's session gate: a request that carries a session token char-sheet does not know (it restarted, or
  // the session expired) is refused on every route.
  app.use((req, res, next) => {
    const t = req.get('X-Master-Password') || req.get('X-Character-Password');
    if (t && !state.tokens[t]) return res.status(401).json({ error: 'Session expired', code: 'SESSION_EXPIRED' });
    next();
  });
  app.get('/api/campaigns', (req, res) => res.json(state.campaigns));
  app.get('/api/campaigns/:id', (req, res) => {
    const c = state.campaigns.find((x) => x.id === req.params.id);
    if (!c) return res.status(404).json({ error: 'Not found' });
    res.json({ ...c, characters: state.characters.filter((x) => (x.campaign || 'c1') === c.id).map((x) => ({ id: x.id, name: x.name, hasPassword: !!x.password })) });
  });
  app.get('/api/auth/captcha', (req, res) => {
    const id = 'cap' + Object.keys(state.captchas).length;
    state.captchas[id] = '7';
    res.json({ id, image: 'data:image/png;base64,AAAA', expiresIn: 300 });
  });
  app.post('/api/auth/login', (req, res) => {
    if (!needCampaign(req, res)) return;
    const b = req.body;
    if (state.captchas[b.captchaId] !== String(b.captchaAnswer)) return res.status(400).json({ error: 'Wrong captcha', code: 'CAPTCHA_WRONG' });
    delete state.captchas[b.captchaId];
    if (b.type === 'dm') {
      if (b.password !== (state.dmPasswords[camp(req)] || state.dmPassword)) return res.status(401).json({ error: 'Wrong password' });
      return res.json({ ok: true, role: 'dm', token: tok('dm', { campaign: camp(req) }), expiresAt: 'x' });
    }
    const ch = findCh(req, b.characterId);
    if (!ch) return res.status(404).json({ error: 'No such character' });
    if (!ch.password) return res.json({ needsSetup: true, characterId: ch.id, characterName: ch.name, setupTicket: 'ticket-' + ch.id });
    if (b.password !== ch.password) return res.status(401).json({ error: 'Wrong password' });
    res.json({ ok: true, role: 'character', characterId: ch.id, characterName: ch.name, token: tok('character', { characterId: ch.id, campaign: camp(req) }), expiresAt: 'x' });
  });
  app.put('/api/characters/:id/password', (req, res) => {
    if (!needCampaign(req, res)) return;
    const ch = findCh(req);
    if (!ch || req.body.setupTicket !== 'ticket-' + ch.id) return res.status(400).json({ error: 'Bad ticket' });
    ch.password = req.body.new_password;
    res.json({ ok: true, role: 'character', characterId: ch.id, characterName: ch.name, token: tok('character', { characterId: ch.id, campaign: camp(req) }) });
  });
  // char-sheet's super-admin: no campaign; the token works as the DM's in every campaign.
  state.adminPassword = 'adminpw';
  app.post('/api/auth/admin-login', (req, res) => {
    const b = req.body;
    if (state.captchas[b.captchaId] !== String(b.captchaAnswer)) return res.status(400).json({ error: 'Wrong captcha', code: 'CAPTCHA_WRONG' });
    delete state.captchas[b.captchaId];
    if (b.password !== state.adminPassword) return res.status(401).json({ error: 'Wrong admin password' });
    res.json({ ok: true, role: 'admin', token: tok('dm', { admin: true }), expiresAt: 'x' });
  });
  app.post('/api/auth/logout', (req, res) => { delete state.tokens[req.body.token]; res.json({ ok: true }); });
  app.get('/api/characters', (req, res) => {
    if (!needCampaign(req, res)) return;
    res.json(state.characters.filter((c) => inCamp(c, req)).map((c) => ({ id: c.id, name: c.name, has_password: !!c.password, char_type: 'pc' })));
  });
  // state.delayMs slows reading a sheet, to let two cc requests overlap in tests.
  state.delayMs = 0;
  app.get('/api/characters/:id', async (req, res) => {
    if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
    if (!needCampaign(req, res)) return;
    const w = who(req), ch = findCh(req);
    if (!ch) return res.status(404).json({ error: 'Not found' });
    if (!w || (w.role !== 'dm' && w.characterId !== ch.id)) return res.status(401).json({ locked: true });
    res.json({ id: ch.id, name: ch.name, data: ch.data });
  });
  app.post('/api/characters', (req, res) => {
    if (!needCampaign(req, res)) return;
    const w = who(req);
    if (!w || w.role !== 'dm') return res.status(403).json({ error: 'DM only' });
    const ch = { id: 'ch' + state.nextId++, name: req.body.name, password: req.body.password || null, data: {}, campaign: camp(req) };
    state.characters.push(ch);
    res.json({ id: ch.id, name: ch.name });
  });
  app.put('/api/characters/:id', (req, res) => {
    if (!needCampaign(req, res)) return;
    const w = who(req), ch = findCh(req);
    if (!ch) return res.status(404).json({ error: 'Not found' });
    if (!w || (w.role !== 'dm' && w.characterId !== ch.id)) return res.status(401).json({ locked: true });
    ch.data = req.body.data; ch.name = req.body.data.name || ch.name;
    res.json({ ok: true });
  });

  // The campaign's spell library (char-sheet "Import from books").
  // char-sheet's partial save: merges the keys and (in char-sheet) broadcasts them to open sheets.
  state.patches = [];
  app.patch('/api/characters/:id', (req, res) => {
    if (!needCampaign(req, res)) return;
    const w = who(req), ch = findCh(req);
    if (!ch) return res.status(404).json({ error: 'Not found' });
    if (!w || (w.role !== 'dm' && w.characterId !== ch.id)) return res.status(401).json({ locked: true });
    const patch = req.body.patch || {};
    ch.data = { ...ch.data, ...patch };
    if (patch.name) ch.name = patch.name;
    state.patches.push(Object.keys(patch));
    res.json({ ok: true });
  });

  // Pictures (char_media): files are served from /uploads/ like char-sheet's static mount.
  state.media = {};     // charId → [{ id, name, mimeType, dataUrl, isPortrait }]
  state.files = {};     // '/uploads/…' → { mime, data: Buffer }
  state.mediaDown = false;
  let mediaN = 1;
  const charOk = (req, res) => {
    if (!needCampaign(req, res)) return null;
    const w = who(req), ch = findCh(req);
    if (!ch) { res.status(404).json({ error: 'Not found' }); return null; }
    if (!w || (w.role !== 'dm' && w.characterId !== ch.id)) { res.status(401).json({ error: 'Unauthorized' }); return null; }
    return ch;
  };
  app.get('/api/characters/:id/media', (req, res) => {
    if (state.mediaDown) return res.status(500).json({ error: 'Server error' });
    if (!charOk(req, res)) return;
    res.json(state.media[req.params.id] || []);
  });
  app.post('/api/characters/:id/media', (req, res) => {
    if (!charOk(req, res)) return;
    const m = String(req.body.dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return res.status(400).json({ error: 'Invalid data URL' });
    const id = 'm' + mediaN++, url = `/uploads/c1/characters/${id}`;
    state.files[url] = { mime: m[1], data: Buffer.from(m[2], 'base64') };
    const list = (state.media[req.params.id] = state.media[req.params.id] || []);
    if (req.body.isPortrait) for (const x of list) x.isPortrait = false;
    list.push({ id, name: req.body.originalName, mimeType: m[1], dataUrl: url, isPortrait: !!req.body.isPortrait });
    res.json({ id, name: req.body.originalName });
  });
  app.delete('/api/characters/:id/media/:mid', (req, res) => {
    if (!charOk(req, res)) return;
    state.media[req.params.id] = (state.media[req.params.id] || []).filter((x) => x.id !== req.params.mid);
    res.json({ ok: true });
  });
  app.put('/api/characters/:id/media/:mid/portrait', (req, res) => {
    if (!charOk(req, res)) return;
    for (const x of state.media[req.params.id] || []) x.isPortrait = x.id === req.params.mid;
    res.json({ ok: true });
  });
  app.get(/^\/uploads\/.+/, (req, res) => {
    const f = state.files[req.path];
    if (!f) return res.status(404).send('Not found');
    res.type(f.mime).send(f.data);
  });

  state.spellLib = [{ id: 'lib-mm', name: 'Magic Missile', source: 'XPHB', level: 1 }];
  state.spellImports = 0;
  app.get('/api/spells', (req, res) => {
    if (!needCampaign(req, res)) return;
    if (!who(req)) return res.status(401).json({ error: 'Unauthorized' });
    res.json(state.spellLib);
  });
  app.post('/api/spells/import', (req, res) => {
    if (!needCampaign(req, res)) return;
    if (!who(req)) return res.status(401).json({ error: 'Unauthorized' });
    state.spellImports++;
    const out = [];
    for (const s of [].concat(req.body.spells || [])) {
      let row = state.spellLib.find((x) => x.name.toLowerCase() === String(s.name).toLowerCase() && x.source === s.source);
      if (!row) { row = { id: `lib-${state.spellLib.length + 1}`, name: s.name, source: s.source, level: s.level || 0 }; state.spellLib.push(row); }
      out.push(row);
    }
    res.json({ imported: out.length, spells: out });
  });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, state, close: () => new Promise((r) => server.close(r)) };
}

// autoSpells: a level up that leaves new cantrips or spells unchosen gets them topped up from the class list
// (alphabetically), so tests about other things need not pick spells. Every choice is mandatory in the app; the
// tests of that rule pass autoSpells: false.
export function makeApp({ charsheetUrl = 'http://127.0.0.1:9', fivee, autoSpells = true } = {}) { // fivee: fake 5etools source (tests/fivee.js)
  const config = loadConfig({ CC_DB_PATH: ':memory:', CHARSHEET_URL: charsheetUrl });
  const db = openDb(':memory:');
  const charsheet = createCharsheetClient({ baseUrl: config.charsheetUrl });
  const app = createApp({ db, config, charsheet, fivee });
  if (!autoSpells) return { app, db };
  const outer = express();
  for (const [k, v] of Object.entries(app.settings)) if (!(k in outer.settings)) outer.set(k, v);   // app.get('access') and the like
  outer.use(express.json({ limit: '30mb' }));
  outer.post('/api/characters/:id/levelup', (req, res, next) => { try { topUpSpells(db, req); } catch { /* the app answers */ } next(); });
  outer.use(app);
  return { app: outer, db };
}

function topUpSpells(db, req) {
  const b = req.body;
  if (!b || !b.class) return;
  const row = db.prepare('SELECT * FROM characters WHERE charsheet_id = ?').get(String(req.params.id));
  if (!row) return;
  const ch = JSON.parse(row.data_json);
  if (ch.importedFromSheet) return;
  const opts = levelUpOptions(db, row.campaign_id, ch);
  const o = (opts.options || []).find((x) => x.name === b.class.name && x.source === b.class.source);
  if (!o) return;
  const picked = b.subclass && o.bySubclass && o.bySubclass[`${b.subclass.name}|${b.subclass.source}`];
  const sp = picked && !o.spells.caster ? picked.spells : o.spells;
  if (!sp || !(sp.cantrips || sp.prepared)) return;
  const key = (s) => `${s.name}|${s.source}`.toLowerCase();
  const s0 = ch.spells || {};
  const swapIn = Object.values(b.swap || {}).filter((w) => w && w.in).map((w) => w.in);
  const taken = new Set([...(s0.cantrips || []), ...(s0.prepared || []), ...(s0.known || []), ...(s0.granted || []), ...(o.granted || []),
    ...((picked && picked.granted) || []), ...swapIn].filter((s) => s && s.name).map(key));
  const swapNames = new Set(swapIn.map((s) => s.name));
  const list = classSpells(db, row.campaign_id, sp.listClass, sp.maxLevel).sort((x, y) => x.name.localeCompare(y.name));
  const spells = { cantrips: [...((b.spells && b.spells.cantrips) || [])], prepared: [...((b.spells && b.spells.prepared) || [])] };
  for (const s of [...spells.cantrips, ...spells.prepared]) taken.add(key(s));
  for (const [k, n, ok] of [['cantrips', sp.cantrips || 0, (l) => l === 0], ['prepared', sp.prepared || 0, (l) => l >= 1]]) {
    for (const s of list) {
      if (spells[k].length >= n) break;
      if (ok(s.level) && !taken.has(key(s)) && !swapNames.has(s.name)) { spells[k].push({ name: s.name, source: s.source }); taken.add(key(s)); }
    }
  }
  b.spells = spells;
}

// Imports a book the way the admin does (books are admin-only). Returns the import answer.
export async function importBook(request, app, code = 'XPHB') {
  const admin = await signIn(request, app, { type: 'admin', password: 'adminpw' });
  return request(app).post(`/api/books/${code}/import`).set('Cookie', admin);
}

// Signs in through the app and returns the cc session cookie.
export async function signIn(request, app, { type = 'dm', characterId, password = 'dmpw', campaignId = 'c1' } = {}) {
  const cap = await request(app).get('/api/auth/captcha');
  const res = await request(app).post('/api/auth/login').send({
    campaignId, type, characterId, password, captchaId: cap.body.id, captchaAnswer: '7',
  });
  if (res.status !== 200) throw new Error(`sign-in failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.headers['set-cookie'][0].split(';')[0];
}
