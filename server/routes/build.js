// Written by Irmak Hakman — 2026-11-19 19:05
// Wizard data: everything the campaign offers for a level-1 character, and the spells of one class.

import { asyncRouter } from '../lib/router.js';
import { requireSignIn } from '../lib/sessions.js';
import { buildContext, classSpells } from '../lib/rules/build.js';

export function buildRoutes({ db }) {
  const r = asyncRouter();
  r.get('/options', requireSignIn, (req, res) => res.json(buildContext(db, req.session.user.campaignId)));
  r.get('/spells', requireSignIn, (req, res) => {
    const cls = typeof req.query.class === 'string' ? req.query.class : '';
    const max = Math.min(9, Math.max(0, Number(req.query.maxLevel) || 1));
    res.json(classSpells(db, req.session.user.campaignId, cls, max));
  });
  return r;
}
