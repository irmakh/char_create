// Written by Irmak Hakman — 2026-11-19 17:05
// Characters: the campaign's char-sheet characters joined with cc's own copies. A DM sees every character and can
// add empty slots; a player sees only the character they signed in to.

import crypto from 'node:crypto';
import { asyncRouter } from '../lib/router.js';
import { csAuth } from '../lib/charsheet.js';
import { requireSignIn, requireDm } from '../lib/sessions.js';

export const hashData = (json) => crypto.createHash('sha256').update(json).digest('hex').slice(0, 32);

// One line for a character card: "Wizard 3 / Rogue 1 · Elf · Sage".
export function summaryOf(data) {
  const classes = (data.classes || []).map((c) => `${c.name} ${c.level}`).join(' / ');
  return [classes, data.species && data.species.name, data.background && data.background.name].filter(Boolean).join(' · ');
}
export const levelOf = (data) => (data.classes || []).reduce((n, c) => n + (Number(c.level) || 0), 0);

export function canSee(user, charsheetId) {
  return user.role === 'dm' || String(user.characterId) === String(charsheetId);
}

export function characterRoutes({ charsheet, db }) {
  const r = asyncRouter();
  const byCampaign = db.prepare('SELECT * FROM characters WHERE campaign_id = ?');

  function card(cs, row) {
    const data = row ? JSON.parse(row.data_json) : null;
    let status = 'empty';
    if (row) status = row.synced_hash === hashData(row.data_json) ? 'synced' : 'changed';
    else if (cs.name) status = 'charsheet-only';
    return {
      charsheetId: String(cs.id),
      name: (data && data.name) || cs.name || '',
      hasPassword: !!cs.has_password,
      status,
      cc: row ? { id: row.id, level: levelOf(data), summary: summaryOf(data), updatedAt: row.updated_at } : null,
    };
  }

  r.get('/', requireSignIn, async (req, res) => {
    const user = req.session.user;
    const list = (await charsheet.listCharacters(csAuth(req.session))) || [];
    const rows = new Map(byCampaign.all(user.campaignId).map((x) => [String(x.charsheet_id), x]));
    const visible = list.filter((c) => (c.char_type || 'pc') === 'pc' && canSee(user, c.id));
    res.json(visible.map((c) => card(c, rows.get(String(c.id)))));
  });

  // DM: a new empty character slot in char-sheet, for a player to claim and build.
  r.post('/slots', requireDm, async (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
    const password = typeof req.body.password === 'string' && req.body.password ? req.body.password.slice(0, 500) : undefined;
    const out = await charsheet.createCharacter(csAuth(req.session), { name: name || 'New character', password });
    res.status(201).json({ charsheetId: String(out.id), name: out.name });
  });

  return r;
}
