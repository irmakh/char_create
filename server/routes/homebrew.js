// Written by Irmak Hakman — 2026-11-19 18:15
// Homemade feats and backgrounds of the signed-in campaign. The DM creates, edits, shows/hides and deletes them;
// players see only the shown ones (in character creation and level up).

import { asyncRouter } from '../lib/router.js';
import { requireSignIn, requireDm } from '../lib/sessions.js';

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const FEAT_CATEGORIES = { O: 'Origin', G: 'General', FS: 'Fighting Style', EB: 'Epic Boon' };
const text = (v, max = 4000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function cleanHomebrew(kind, b) {
  const errors = [];
  const name = text(b.name, 100);
  if (!name) errors.push('name');
  if (kind === 'background') {
    const abilities = Array.isArray(b.abilities) ? [...new Set(b.abilities.filter((a) => ABILITIES.includes(a)))] : [];
    if (abilities.length !== 3) errors.push('abilities: pick 3');
    const skills = Array.isArray(b.skills) ? [...new Set(b.skills.map((s) => text(s, 40)).filter(Boolean))] : [];
    if (skills.length !== 2) errors.push('skills: pick 2');
    const feat = b.feat && typeof b.feat === 'object' ? { name: text(b.feat.name, 100), source: text(b.feat.source, 40) } : null;
    if (!feat || !feat.name) errors.push('origin feat');
    return { errors, data: { name, abilities, skills, feat, tool: text(b.tool, 100), equipment: text(b.equipment, 1000), description: text(b.description) } };
  }
  const category = Object.keys(FEAT_CATEGORIES).includes(b.category) ? b.category : null;
  if (!category) errors.push('category');
  const increase = Array.isArray(b.abilityIncrease) ? [...new Set(b.abilityIncrease.filter((a) => ABILITIES.includes(a)))] : [];
  return {
    errors,
    data: {
      name, category, prerequisite: text(b.prerequisite, 200),
      minLevel: category === 'EB' ? 19 : category === 'G' ? 4 : 1,
      abilityIncrease: increase, repeatable: !!b.repeatable, benefits: text(b.benefits),
    },
  };
}

export function shownHomebrew(db, campaignId, kind) {
  return db.prepare('SELECT id, name, data_json FROM homebrew WHERE campaign_id = ? AND kind = ? AND shown = 1 ORDER BY name')
    .all(String(campaignId), kind).map((r) => ({ id: r.id, ...JSON.parse(r.data_json) }));
}

export function homebrewRoutes({ db }) {
  const r = asyncRouter();
  const shape = (row) => ({ id: row.id, kind: row.kind, shown: !!row.shown, updatedAt: row.updated_at, ...JSON.parse(row.data_json) });
  const own = (req) => db.prepare('SELECT * FROM homebrew WHERE id = ? AND campaign_id = ?').get(Number(req.params.id), String(req.session.user.campaignId));

  r.get('/', requireSignIn, (req, res) => {
    const dm = req.session.user.role === 'dm';
    const rows = db.prepare(`SELECT * FROM homebrew WHERE campaign_id = ? ${dm ? '' : 'AND shown = 1'} ORDER BY kind, name`).all(String(req.session.user.campaignId));
    res.json(rows.map(shape));
  });

  r.post('/', requireDm, (req, res) => {
    const kind = req.body.kind;
    if (kind !== 'feat' && kind !== 'background') return res.status(400).json({ error: 'kind must be feat or background' });
    const { errors, data } = cleanHomebrew(kind, req.body);
    if (errors.length) return res.status(400).json({ error: `Missing or invalid: ${errors.join(', ')}`, code: 'BAD_HOMEBREW' });
    const out = db.prepare('INSERT INTO homebrew (campaign_id, kind, name, data_json, shown, created_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(String(req.session.user.campaignId), kind, data.name, JSON.stringify(data), req.body.shown ? 1 : 0, 'dm', new Date().toISOString());
    res.status(201).json(shape(db.prepare('SELECT * FROM homebrew WHERE id = ?').get(out.lastInsertRowid)));
  });

  r.put('/:id', requireDm, (req, res) => {
    const row = own(req);
    if (!row) return res.status(404).json({ error: 'Not found' });
    const { errors, data } = cleanHomebrew(row.kind, req.body);
    if (errors.length) return res.status(400).json({ error: `Missing or invalid: ${errors.join(', ')}`, code: 'BAD_HOMEBREW' });
    db.prepare('UPDATE homebrew SET name = ?, data_json = ?, shown = ?, updated_at = ? WHERE id = ?')
      .run(data.name, JSON.stringify(data), req.body.shown ? 1 : 0, new Date().toISOString(), row.id);
    res.json(shape(db.prepare('SELECT * FROM homebrew WHERE id = ?').get(row.id)));
  });

  r.delete('/:id', requireDm, (req, res) => {
    const row = own(req);
    if (!row) return res.status(404).json({ error: 'Not found' });
    db.prepare('DELETE FROM homebrew WHERE id = ?').run(row.id);
    res.json({ ok: true });
  });

  return r;
}
