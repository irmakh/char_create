// Written by Irmak Hakman — 2026-12-08 17:53
// Campaign settings: the character-building rules of the signed-in campaign. Everyone in the campaign reads them;
// only its DM changes them. allowedBooks null = every imported book.

import { asyncRouter } from '../lib/router.js';
import { requireSignIn, requireDm } from '../lib/sessions.js';

export const DEFAULT_SETTINGS = Object.freeze({
  hpMethod: 'average',                   // average | roll | choose
  abilityMethods: { standardArray: true, pointBuy: true, rolled: false },
  multiclass: true,
  feats: true,                           // other feats instead of Ability Score Improvement at level up
  rareLanguages: false,                  // rare languages may be chosen at creation too (the rules: standard only)
  playerRestart: false,                  // players may start their own characters over from level 1 (the DM always may)
  allowedBooks: null,                    // null = all imported books; else a list of imported book codes
});

export function readSettings(db, campaignId) {
  const row = db.prepare('SELECT settings_json FROM campaign_settings WHERE campaign_id = ?').get(String(campaignId));
  const saved = row ? JSON.parse(row.settings_json) : {};
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    abilityMethods: { ...DEFAULT_SETTINGS.abilityMethods, ...(saved.abilityMethods || {}) },
  };
}

// The book codes a campaign may use: its allowed list, limited to what is imported now.
export function allowedBookCodes(db, settings) {
  const imported = db.prepare('SELECT code FROM books').all().map((r) => r.code);
  return settings.allowedBooks ? imported.filter((c) => settings.allowedBooks.includes(c)) : imported;
}

export function settingsRoutes({ db }) {
  const r = asyncRouter();

  r.get('/', requireSignIn, (req, res) => {
    const s = readSettings(db, req.session.user.campaignId);
    res.json({ settings: s, allowedNow: allowedBookCodes(db, s) });
  });

  r.put('/', requireDm, (req, res) => {
    const b = req.body || {};
    const errors = [];
    if (!['average', 'roll', 'choose'].includes(b.hpMethod)) errors.push('hpMethod');
    const am = b.abilityMethods || {};
    const methods = { standardArray: !!am.standardArray, pointBuy: !!am.pointBuy, rolled: !!am.rolled };
    if (!methods.standardArray && !methods.pointBuy && !methods.rolled) errors.push('abilityMethods: keep at least one');
    const imported = new Set(db.prepare('SELECT code FROM books').all().map((x) => x.code));
    let allowedBooks = null;
    if (b.allowedBooks !== null && b.allowedBooks !== undefined) {
      if (!Array.isArray(b.allowedBooks) || b.allowedBooks.some((c) => !imported.has(c))) errors.push('allowedBooks: only imported books');
      else allowedBooks = [...new Set(b.allowedBooks)];
    }
    if (errors.length) return res.status(400).json({ error: `Invalid settings: ${errors.join(', ')}`, code: 'BAD_SETTINGS' });
    const s = { hpMethod: b.hpMethod, abilityMethods: methods, multiclass: !!b.multiclass, feats: !!b.feats, rareLanguages: !!b.rareLanguages, playerRestart: !!b.playerRestart, allowedBooks };
    db.prepare(`INSERT INTO campaign_settings (campaign_id, settings_json, updated_at, updated_by) VALUES (?, ?, ?, ?)
      ON CONFLICT(campaign_id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
      .run(String(req.session.user.campaignId), JSON.stringify(s), new Date().toISOString(), 'dm');
    res.json({ settings: s, allowedNow: allowedBookCodes(db, s) });
  });

  return r;
}
