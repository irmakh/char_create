// Written by Irmak Hakman — 2026-11-19 17:05
// Characters: the campaign's char-sheet characters joined with cc's own copies. A DM sees every character and can
// add empty slots; a player sees only the character they signed in to.

import crypto from 'node:crypto';
import { asyncRouter } from '../lib/router.js';
import { csAuth } from '../lib/charsheet.js';
import { requireSignIn, requireDm } from '../lib/sessions.js';
import { buildContext, classSpells, checkDraft } from '../lib/rules/build.js';
import { toSheet, mergeIntoSheet, fromSheet } from '../lib/rules/sheet.js';
import { levelUpOptions, applyLevelUp } from '../lib/rules/levelup.js';

// The full 5etools objects of chosen spells (for the char-sheet sheet).
function spellObjectsFor(db, refs) {
  const q = db.prepare("SELECT data_json FROM entities WHERE type = 'spell' AND name = ? AND source = ?");
  return refs.map((s) => q.get(s.name, s.source)).filter(Boolean).map((r) => JSON.parse(r.data_json));
}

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

  const rowFor = (campaignId, csId) => db.prepare('SELECT * FROM characters WHERE campaign_id = ? AND charsheet_id = ?').get(String(campaignId), String(csId));
  function guard(req, res) {
    if (!canSee(req.session.user, req.params.id)) { res.status(403).json({ error: 'Not your character', code: 'NOT_YOURS' }); return false; }
    return true;
  }
  function saveRow(user, csId, character, syncedHash) {
    const json = JSON.stringify(character);
    const now = new Date().toISOString();
    const row = rowFor(user.campaignId, csId);
    if (row) {
      db.prepare('UPDATE characters SET name = ?, data_json = ?, updated_at = ?, synced_hash = COALESCE(?, synced_hash) WHERE id = ?')
        .run(character.name, json, now, syncedHash === undefined ? null : syncedHash, row.id);
    } else {
      db.prepare('INSERT INTO characters (campaign_id, owner, name, data_json, charsheet_id, synced_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(String(user.campaignId), String(csId), character.name, json, String(csId), syncedHash || null, now, now);
    }
    return rowFor(user.campaignId, csId);
  }
  const statusOf = (row) => (row.synced_hash === hashData(row.data_json) ? 'synced' : 'changed');

  // cc's copy of one character (null when not built here yet), plus its char-sheet name.
  r.get('/:id', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const row = rowFor(req.session.user.campaignId, req.params.id);
    res.json({ charsheetId: String(req.params.id), character: row ? JSON.parse(row.data_json) : null, status: row ? statusOf(row) : 'empty' });
  });

  // Save a finished level-1 build (checked on the server).
  r.put('/:id/build', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const existing = rowFor(user.campaignId, req.params.id);
    if (existing && levelOf(JSON.parse(existing.data_json)) > 1 && !(req.body && req.body.restart)) {
      return res.status(409).json({ error: 'This character is above level 1: saving a new level-1 build would undo its level ups.', code: 'LEVELED' });
    }
    const ctx = buildContext(db, user.campaignId);
    const { errors, character } = checkDraft(ctx, req.body && req.body.draft, (cls) => classSpells(db, user.campaignId, cls, 1));
    if (errors.length) return res.status(400).json({ error: errors[0], errors, code: 'BAD_DRAFT' });
    const row = saveRow(user, req.params.id, character);
    res.json({ character, status: statusOf(row) });
  });

  // What the next level offers.
  r.get('/:id/levelup', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const row = rowFor(req.session.user.campaignId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Build the character here first', code: 'NOT_BUILT' });
    const ch = JSON.parse(row.data_json);
    if (ch.importedFromSheet) return res.status(409).json({ error: 'This character was downloaded from char-sheet without its build details, so it cannot be levelled up here. Build it in the wizard first.', code: 'NO_BUILD' });
    res.json({ character: ch, ...levelUpOptions(db, req.session.user.campaignId, ch) });
  });

  // Apply one level.
  r.post('/:id/levelup', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const row = rowFor(user.campaignId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Build the character here first', code: 'NOT_BUILT' });
    const ch = JSON.parse(row.data_json);
    if (ch.importedFromSheet) return res.status(409).json({ error: 'Build this character in the wizard first.', code: 'NO_BUILD' });
    const out = applyLevelUp(db, user.campaignId, ch, req.body || {});
    if (out.errors.length) return res.status(400).json({ error: out.errors[0], errors: out.errors, code: 'BAD_LEVELUP' });
    const saved = saveRow(user, req.params.id, out.character);
    res.json({ character: out.character, gain: out.gain, rolled: out.rolled, status: statusOf(saved) });
  });

  // Send cc's copy to char-sheet: cc's keys over the sheet char-sheet has.
  r.post('/:id/push', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const row = rowFor(user.campaignId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Build the character here first', code: 'NOT_BUILT' });
    const ch = JSON.parse(row.data_json);
    const auth = csAuth(req.session);
    const current = await charsheet.getCharacter(auth, req.params.id);
    const spellObjs = spellObjectsFor(db, [...(ch.spells.cantrips || []), ...(ch.spells.prepared || [])]);
    await charsheet.putCharacter(auth, req.params.id, mergeIntoSheet(current && current.data, toSheet(ch, spellObjs)));
    db.prepare('UPDATE characters SET synced_hash = ? WHERE id = ?').run(hashData(row.data_json), row.id);
    res.json({ ok: true, status: 'synced' });
  });

  // Take the sheet from char-sheet into cc (replaces cc's copy).
  r.post('/:id/download', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const got = await charsheet.getCharacter(csAuth(req.session), req.params.id);
    const ch = fromSheet((got && got.data) || {});
    if (!ch.name) ch.name = (got && got.name) || 'Unnamed';
    const json = JSON.stringify(ch);
    saveRow(user, req.params.id, ch, hashData(json));
    res.json({ character: ch, status: 'synced' });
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
