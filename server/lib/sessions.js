// Written by Irmak Hakman — 2026-11-20 15:58
// cc sessions: a random id in an HttpOnly cookie points at a row holding who is signed in and their char-sheet
// token. The char-sheet token never goes to the browser.

import crypto from 'node:crypto';

export const COOKIE = 'cc_sid';
const LIFETIME_MS = 24 * 60 * 60 * 1000; // matches char-sheet's 24-hour idle session

function parseCookies(header) {
  const out = {};
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    // A cookie this app cannot read (e.g. one set by another kimse.me site) is skipped, never an error for every page.
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* not ours */ }
  }
  return out;
}

export function createSessionStore(db, now = () => Date.now()) {
  const insert = db.prepare('INSERT INTO sessions (id, user_json, cs_token, expires_at) VALUES (?, ?, ?, ?)');
  const select = db.prepare('SELECT * FROM sessions WHERE id = ?');
  const touch = db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?');
  const remove = db.prepare('DELETE FROM sessions WHERE id = ?');
  const purge = db.prepare('DELETE FROM sessions WHERE expires_at < ?');

  return {
    create(user, csToken) {
      purge.run(new Date(now()).toISOString());
      const id = crypto.randomBytes(32).toString('base64url');
      insert.run(id, JSON.stringify(user), csToken, new Date(now() + LIFETIME_MS).toISOString());
      return id;
    },
    get(id) {
      if (!id) return null;
      const row = select.get(id);
      if (!row) return null;
      if (row.expires_at < new Date(now()).toISOString()) { remove.run(id); return null; }
      touch.run(new Date(now() + LIFETIME_MS).toISOString(), id);
      return { id, user: JSON.parse(row.user_json), csToken: row.cs_token };
    },
    destroy(id) { remove.run(id); },
    // campaignId → number of people signed in to it now (the admin excepted).
    countByCampaign() {
      const out = new Map();
      for (const r of db.prepare('SELECT user_json FROM sessions WHERE expires_at > ?').all(new Date(now()).toISOString())) {
        const u = JSON.parse(r.user_json);
        if (!u.admin) out.set(String(u.campaignId), (out.get(String(u.campaignId)) || 0) + 1);
      }
      return out;
    },
    // The admin moved to another campaign: the same session, a new campaign.
    update(id, user) { db.prepare('UPDATE sessions SET user_json = ? WHERE id = ?').run(JSON.stringify(user), id); },
    // Everyone signed in to a campaign except the admin ({ id, user, csToken }). When the admin closes it, their
    // char-sheet sessions are ended at once and closedOut() ends their cc sessions at their next request, telling
    // them why.
    inCampaign(campaignId) {
      return db.prepare('SELECT id, user_json, cs_token FROM sessions WHERE expires_at > ?').all(new Date(now()).toISOString())
        .map((r) => ({ id: r.id, user: JSON.parse(r.user_json), csToken: r.cs_token }))
        .filter((s) => String(s.user.campaignId) === String(campaignId) && !s.user.admin);
    },
  };
}

// Express middleware: req.session is the signed-in session or null.
export function sessionMiddleware(store) {
  return (req, res, next) => {
    req.session = store.get(parseCookies(req.headers.cookie)[COOKIE]);
    next();
  };
}

// Secure (HTTPS only) when the app runs behind HTTPS (config.secureCookies).
const secure = (res) => !!(res.req && res.req.app && res.req.app.get('config') && res.req.app.get('config').secureCookies);

export function setSessionCookie(res, id) {
  res.cookie(COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: LIFETIME_MS, secure: secure(res) });
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE, { path: '/', secure: secure(res) });
}

// Signed out because the admin closed logins to the campaign (closedOut middleware), or simply not signed in.
const signedOut = (req, res) => (req.closedOut
  ? res.status(401).json({ error: 'The admin has closed logins to this campaign. Only the admin can sign in to it now.', code: 'CAMPAIGN_CLOSED' })
  : res.status(401).json({ error: 'Please sign in', code: 'SIGNED_OUT' }));

export function requireSignIn(req, res, next) {
  if (!req.session) return signedOut(req, res);
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.session) return signedOut(req, res);
  if (!req.session.user.admin) return res.status(403).json({ error: 'Only the admin can do this', code: 'ADMIN_ONLY' });
  next();
}

// A session in a campaign the admin has closed (the admin's own excepted) ends at its next request.
export function closedOut(store, access) {
  return (req, res, next) => {
    if (req.session && !req.session.user.admin && access.isClosed(req.session.user.campaignId)) {
      store.destroy(req.session.id);
      req.session = null;
      req.closedOut = true;
      clearSessionCookie(res);
    }
    next();
  };
}

export function requireDm(req, res, next) {
  if (!req.session) return signedOut(req, res);
  if (req.session.user.role !== 'dm') return res.status(403).json({ error: 'Only the DM can do this', code: 'DM_ONLY' });
  next();
}
