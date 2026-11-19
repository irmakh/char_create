// Written by Irmak Hakman — 2026-11-20 07:45
// Wizard data: everything the campaign offers for a level-1 character, and the spells of one class.

import { asyncRouter } from '../lib/router.js';
import { requireSignIn } from '../lib/sessions.js';
import { buildContext, classSpells, filterSpells } from '../lib/rules/build.js';

export function buildRoutes({ db }) {
  const r = asyncRouter();
  r.get('/options', requireSignIn, (req, res) => res.json(buildContext(db, req.session.user.campaignId)));
  r.get('/spells', requireSignIn, (req, res) => {
    const cls = typeof req.query.class === 'string' ? req.query.class : '';
    const max = Math.min(9, Math.max(0, Number(req.query.maxLevel) || 1));
    res.json(classSpells(db, req.session.user.campaignId, cls, max));
  });
  // Spells a feat lets you choose: ?filter=level=0|class=Wizard (5etools filter text).
  r.get('/feat-spells', requireSignIn, (req, res) => {
    const filter = typeof req.query.filter === 'string' ? req.query.filter.slice(0, 200) : '';
    if (!filter) return res.status(400).json({ error: 'filter required' });
    res.json(filterSpells(db, req.session.user.campaignId, filter));
  });
  return r;
}
