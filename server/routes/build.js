// Written by Irmak Hakman — 2026-12-11 15:50
// Wizard data: everything the campaign offers for a level-1 character, the spells of one class, and a rules check
// of a draft that saves nothing (the wizard's Review step lists what is still wrong).

import { asyncRouter } from '../lib/router.js';
import { requireSignIn } from '../lib/sessions.js';
import { buildContext, classSpells, filterSpells, checkDraft, allSpells } from '../lib/rules/build.js';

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
  // The same check as saving a build, without saving: { errors: ['…'] } (empty when the draft can be saved).
  r.post('/check', requireSignIn, (req, res) => {
    const id = req.session.user.campaignId;
    const draft = req.body && req.body.draft;
    if (!draft || typeof draft !== 'object') return res.status(400).json({ error: 'draft required' });
    const { errors } = checkDraft(buildContext(db, id), draft, (cls) => classSpells(db, id, cls, 1), { spellIndex: allSpells(db, id) });
    res.json({ errors });
  });
  return r;
}
