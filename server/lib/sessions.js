// Written by Irmak Hakman — 2026-11-19 16:30
// cc sessions: a random id in an HttpOnly cookie points at a row holding who is signed in and their char-sheet
// token. The char-sheet token never goes to the browser.

import crypto from 'node:crypto';

export const COOKIE = 'cc_sid';
const LIFETIME_MS = 24 * 60 * 60 * 1000; // matches char-sheet's 24-hour idle session

function parseCookies(header) {
  const out = {};
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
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

export function requireSignIn(req, res, next) {
  if (!req.session) return res.status(401).json({ error: 'Please sign in', code: 'SIGNED_OUT' });
  next();
}

export function requireDm(req, res, next) {
  if (!req.session) return res.status(401).json({ error: 'Please sign in', code: 'SIGNED_OUT' });
  if (req.session.user.role !== 'dm') return res.status(403).json({ error: 'Only the DM can do this', code: 'DM_ONLY' });
  next();
}
