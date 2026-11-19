// Written by Irmak Hakman — 2026-11-19 16:30
// Sign-in through char-sheet: campaign list, captcha (char-sheet's image, shown by cc), DM or character login,
// a character's first-password setup, sign-out and "who am I".

import { asyncRouter } from '../lib/router.js';
import { csAuth } from '../lib/charsheet.js';
import { setSessionCookie, clearSessionCookie } from '../lib/sessions.js';

const str = (v, max = 200) => (typeof v === 'string' && v.length <= max ? v : null);

export function authRoutes({ charsheet, sessions }) {
  const r = asyncRouter();

  r.get('/campaigns', async (req, res) => {
    const list = await charsheet.campaigns();
    res.json((list || []).map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description || '' })));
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
    const c = await charsheet.captcha();
    res.set('Cache-Control', 'no-store');
    res.json({ id: c.id, image: c.image, expiresIn: c.expiresIn });
  });

  async function startSession(res, { campaignId, role, token, characterId, characterName }) {
    const campaign = await charsheet.campaign(campaignId).catch(() => null);
    const user = {
      role,
      campaignId: String(campaign ? campaign.id : campaignId),
      campaignName: campaign ? campaign.name : '',
      ...(role === 'character' ? { characterId: String(characterId), characterName: characterName || '' } : {}),
    };
    setSessionCookie(res, sessions.create(user, token));
    return user;
  }

  r.post('/login', async (req, res) => {
    const b = req.body || {};
    const campaignId = str(b.campaignId, 100);
    const type = b.type === 'dm' || b.type === 'character' ? b.type : null;
    const password = str(b.password, 500);
    const captchaId = str(b.captchaId, 200);
    const characterId = type === 'character' ? str(String(b.characterId ?? ''), 100) : undefined;
    if (!campaignId || !type || password === null || !captchaId || (type === 'character' && !characterId)) {
      return res.status(400).json({ error: 'Campaign, sign-in type, password and captcha are required', code: 'BAD_REQUEST' });
    }
    const out = await charsheet.login({
      campaignId, type, characterId, password, captchaId, captchaAnswer: String(b.captchaAnswer ?? ''),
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
    const out = await charsheet.setupPassword({ campaignId, characterId, newPassword, setupTicket });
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
    if (!req.session) return res.status(401).json({ error: 'Please sign in', code: 'SIGNED_OUT' });
    res.json({ user: req.session.user });
  });

  return r;
}
