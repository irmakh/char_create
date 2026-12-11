// Written by Irmak Hakman — 2026-12-11 15:25
// Sign-in through char-sheet: campaign list, captcha (char-sheet's image, shown by cc), DM or character login,
// a character's first-password setup, sign-out and "who am I".

import { asyncRouter } from '../lib/router.js';
import { csAuth } from '../lib/charsheet.js';
import { setSessionCookie, clearSessionCookie, requireAdmin } from '../lib/sessions.js';

const str = (v, max = 200) => (typeof v === 'string' && v.length <= max ? v : null);

const CLOSED = { error: 'The admin has closed logins to this campaign. Only the admin can sign in to it now.', code: 'CAMPAIGN_CLOSED' };

export function authRoutes({ db, charsheet, sessions, access, live }) {
  const r = asyncRouter();

  r.get('/campaigns', async (req, res) => {
    const list = await charsheet.campaigns();
    res.json((list || []).map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description || '', closed: access.isClosed(c.id) })));
  });

  // The characters a player can sign in to (char-sheet lists PCs publicly).
  r.get('/campaigns/:id', async (req, res) => {
    const c = await charsheet.campaign(req.params.id);
    res.json({
      id: c.id,
      name: c.name,
      characters: (c.characters || []).map((x) => ({ id: x.id, name: x.name, hasPassword: !!x.hasPassword })),
    });
  });

  r.get('/captcha', async (req, res) => {
    const c = await charsheet.captcha({ ip: req.ip });
    res.set('Cache-Control', 'no-store');
    res.json({ id: c.id, image: c.image, expiresIn: c.expiresIn });
  });

  // The admin works in a campaign like its DM (role 'dm', admin: true); its char-sheet token is the super-admin's.
  async function startSession(res, { campaignId, role, token, characterId, characterName, admin }) {
    const campaign = await charsheet.campaign(campaignId).catch(() => null);
    const user = {
      role,
      campaignId: String(campaign ? campaign.id : campaignId),
      campaignName: campaign ? campaign.name : '',
      ...(admin ? { admin: true } : {}),
      ...(role === 'character' ? { characterId: String(characterId), characterName: characterName || '' } : {}),
    };
    setSessionCookie(res, sessions.create(user, token));
    return user;
  }

  r.post('/login', async (req, res) => {
    const b = req.body || {};
    const campaignId = str(b.campaignId, 100);
    const type = ['dm', 'character', 'admin'].includes(b.type) ? b.type : null;
    const password = str(b.password, 500);
    const captchaId = str(b.captchaId, 200);
    const characterId = type === 'character' ? str(String(b.characterId ?? ''), 100) : undefined;
    if (!campaignId || !type || password === null || !captchaId || (type === 'character' && !characterId)) {
      return res.status(400).json({ error: 'Campaign, sign-in type, password and captcha are required', code: 'BAD_REQUEST' });
    }
    if (type === 'admin') {
      const out = await charsheet.adminLogin({ password, captchaId, captchaAnswer: String(b.captchaAnswer ?? ''), ip: req.ip });
      if (!out || !out.token || out.role !== 'admin') return res.status(502).json({ error: 'char-sheet gave an unexpected answer', code: 'CHARSHEET_ODD' });
      const user = await startSession(res, { campaignId, role: 'dm', token: out.token, admin: true });
      return res.json({ ok: true, user });
    }
    // A closed campaign: refused before char-sheet is asked (no session is started there either).
    if (access.isClosed(campaignId)) return res.status(403).json(CLOSED);
    const out = await charsheet.login({
      campaignId, type, characterId, password, captchaId, captchaAnswer: String(b.captchaAnswer ?? ''), ip: req.ip,
    });
    if (out && out.needsSetup) {
      return res.json({ needsSetup: true, characterId: out.characterId, characterName: out.characterName, setupTicket: out.setupTicket });
    }
    if (!out || !out.token || (out.role !== 'dm' && out.role !== 'character')) {
      return res.status(502).json({ error: 'char-sheet gave an unexpected answer', code: 'CHARSHEET_ODD' });
    }
    const user = await startSession(res, {
      campaignId, role: out.role, token: out.token, characterId: out.characterId, characterName: out.characterName,
    });
    res.json({ ok: true, user });
  });

  // First sign-in to an empty character slot: the player chooses its password.
  r.post('/setup-password', async (req, res) => {
    const b = req.body || {};
    const campaignId = str(b.campaignId, 100);
    const characterId = str(String(b.characterId ?? ''), 100);
    const newPassword = str(b.newPassword, 500);
    const setupTicket = str(b.setupTicket, 500);
    if (!campaignId || !characterId || !newPassword || !setupTicket) {
      return res.status(400).json({ error: 'Missing fields', code: 'BAD_REQUEST' });
    }
    if (access.isClosed(campaignId)) return res.status(403).json(CLOSED);
    const out = await charsheet.setupPassword({ campaignId, characterId, newPassword, setupTicket, ip: req.ip });
    if (!out || !out.token) return res.status(502).json({ error: 'char-sheet gave an unexpected answer', code: 'CHARSHEET_ODD' });
    const user = await startSession(res, {
      campaignId, role: 'character', token: out.token, characterId, characterName: out.characterName || out.name,
    });
    res.json({ ok: true, user });
  });

  r.post('/logout', async (req, res) => {
    if (req.session) {
      await charsheet.logout(csAuth(req.session)).catch(() => {});
      sessions.destroy(req.session.id);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  r.get('/me', (req, res) => {
    if (!req.session) return req.closedOut ? res.status(401).json(CLOSED) : res.status(401).json({ error: 'Please sign in', code: 'SIGNED_OUT' });
    const u = req.session.user;
    // The side menu's counts (the DM's pages): imported books and this campaign's homemade feats and backgrounds.
    const counts = u.role === 'dm' && db ? {
      books: db.prepare('SELECT COUNT(*) AS n FROM books').get().n,
      homemade: db.prepare('SELECT COUNT(*) AS n FROM homebrew WHERE campaign_id = ?').get(String(u.campaignId)).n,
    } : undefined;
    res.json({ user: { ...u, ...(u.admin ? { campaignClosed: access.isClosed(u.campaignId) } : {}) }, counts });
  });

  // ── The admin: every campaign with its login state; close or open logins; move to another campaign ──
  r.get('/admin/campaigns', requireAdmin, async (req, res) => {
    const list = (await charsheet.campaigns()) || [];
    const state = access.map();
    const counts = sessions.countByCampaign();
    res.json(list.map((c) => ({
      id: String(c.id), name: c.name, closed: !!(state.get(String(c.id)) || {}).closed, changedAt: (state.get(String(c.id)) || {}).changedAt || null,
      signedIn: (state.get(String(c.id)) || {}).closed ? 0 : counts.get(String(c.id)) || 0, current: String(c.id) === String(req.session.user.campaignId),
    })));
  });

  r.put('/admin/campaigns/:id', requireAdmin, async (req, res) => {
    const closed = !!(req.body && req.body.closed);
    const c = await charsheet.campaign(req.params.id).catch(() => null);
    if (!c) return res.status(404).json({ error: 'No such campaign', code: 'NOT_FOUND' });
    access.set(c.id, closed);
    let signedOut = 0;
    if (closed) {
      // Signed out at once: the char-sheet sessions cc held for them end now, open pages go to the sign-in page, and
      // their cc sessions end at their next request with "the admin has closed logins" (closedOut).
      const ended = sessions.inCampaign(c.id);
      signedOut = ended.length;
      for (const s of ended) {
        charsheet.logout({ campaignId: s.user.campaignId, token: s.csToken, role: s.user.role }).catch(() => {});
      }
      if (live) live.closeCampaign(c.id);
    }
    res.json({ ok: true, id: String(c.id), closed, signedOut });
  });

  r.post('/admin/switch', requireAdmin, async (req, res) => {
    const id = str(String((req.body && req.body.campaignId) || ''), 100);
    const c = id ? await charsheet.campaign(id).catch(() => null) : null;
    if (!c) return res.status(404).json({ error: 'No such campaign', code: 'NOT_FOUND' });
    const user = { ...req.session.user, campaignId: String(c.id), campaignName: c.name };
    sessions.update(req.session.id, user);
    res.json({ ok: true, user });
  });

  return r;
}
