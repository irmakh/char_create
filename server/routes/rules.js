// Written by Irmak Hakman — 2026-11-19 18:20
// Read-only rules lookups for pages, limited to the campaign's allowed books (plus homemade content where it fits).

import { asyncRouter } from '../lib/router.js';
import { requireSignIn } from '../lib/sessions.js';
import { readSettings, allowedBookCodes } from './settings.js';
import { shownHomebrew } from './homebrew.js';

export function entitiesOf(db, type, codes) {
  if (!codes.length) return [];
  const q = `SELECT name, source, data_json FROM entities WHERE type = ? AND source IN (${codes.map(() => '?').join(',')}) ORDER BY name`;
  return db.prepare(q).all(type, ...codes).map((r) => ({ name: r.name, source: r.source, data: JSON.parse(r.data_json) }));
}

export function campaignBooks(db, campaignId) {
  return allowedBookCodes(db, readSettings(db, campaignId));
}

export function rulesRoutes({ db }) {
  const r = asyncRouter();

  r.get('/feats', requireSignIn, (req, res) => {
    const codes = campaignBooks(db, req.session.user.campaignId);
    const category = typeof req.query.category === 'string' ? req.query.category : null;
    const fromBooks = entitiesOf(db, 'feat', codes)
      .filter((f) => !category || (f.data.category || '') === category)
      .map((f) => ({ name: f.name, source: f.source, category: f.data.category || '', homemade: false }));
    const home = (req.session.user.role === 'dm'
      ? db.prepare("SELECT data_json FROM homebrew WHERE campaign_id = ? AND kind = 'feat'").all(String(req.session.user.campaignId)).map((x) => JSON.parse(x.data_json))
      : shownHomebrew(db, req.session.user.campaignId, 'feat'))
      .filter((f) => !category || f.category === category)
      .map((f) => ({ name: f.name, source: 'Homemade', category: f.category, homemade: true }));
    res.json([...fromBooks, ...home]);
  });

  r.get('/skills', requireSignIn, (req, res) => {
    const codes = campaignBooks(db, req.session.user.campaignId);
    const names = [...new Set(entitiesOf(db, 'skill', codes).map((s) => s.name))];
    res.json(names);
  });

  return r;
}
