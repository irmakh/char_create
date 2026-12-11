// Written by Irmak Hakman — 2026-12-11 15:25
// Builds the Express app. Kept separate from server.js so tests can create an app with an in-memory database and
// fake char-sheet / 5etools clients.

import path from 'node:path';
import express from 'express';
import compression from 'compression';
import { createCharsheetClient } from './lib/charsheet.js';
import { createSessionStore, sessionMiddleware } from './lib/sessions.js';
import { authRoutes } from './routes/auth.js';
import { characterRoutes } from './routes/characters.js';
import { bookRoutes } from './routes/books.js';
import { settingsRoutes } from './routes/settings.js';
import { homebrewRoutes } from './routes/homebrew.js';
import { rulesRoutes } from './routes/rules.js';
import { buildRoutes } from './routes/build.js';
import { createFiveeSource } from './lib/fivee/source.js';
import { createLiveHub } from './lib/live.js';
import { requireSignIn, closedOut, clearSessionCookie } from './lib/sessions.js';
import { createAccess } from './lib/access.js';

export function createApp({ db, config, charsheet, sessions, fivee, live }) {
  charsheet = charsheet || createCharsheetClient({ baseUrl: config.charsheetUrl });
  fivee = fivee || createFiveeSource({ dataUrl: config.fiveeDataUrl, uaUrl: config.fiveeUaUrl });
  sessions = sessions || createSessionStore(db);
  // Live sync with char-sheet (lib/live.js); server.js starts it. Tests pass their own hub or use this one unstarted.
  // isClosed: a closed campaign's sessions (everyone but the admin) are never used for the live link.
  live = live || createLiveHub({ db, charsheetUrl: config.charsheetUrl, isClosed: (id) => access.isClosed(id) });

  const app = express();
  app.disable('x-powered-by');
  // Behind Caddy on the same machine: req.ip is the person's address (Caddy's X-Forwarded-For). Only a proxy on this
  // machine is believed, so nobody can claim an address by sending the header themselves.
  app.set('trust proxy', 'loopback');
  app.set('db', db);
  app.set('config', config);
  app.set('live', live);

  app.use(compression());
  // Character files (import) can hold a whole char-sheet sheet with a portrait: a larger limit there only.
  const smallJson = express.json({ limit: '1mb' });
  const bigJson = express.json({ limit: '25mb' });
  app.use((req, res, next) => (/^\/api\/characters\/[^/]+\/import$/.test(req.path) ? bigJson : smallJson)(req, res, next));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    res.set('X-Frame-Options', 'SAMEORIGIN');
    if (config.ssl) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use(sessionMiddleware(sessions));
  // Campaigns the admin closed: everyone but the admin is signed out at their next request.
  const access = createAccess(db);
  app.set('access', access);
  app.use(closedOut(sessions, access));

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, name: config.name, version: config.version });
  });
  app.use('/api/auth', authRoutes({ db, charsheet, sessions, access, live }));
  // Open cc pages listen here for changes char-sheet announced (server-sent events).
  app.get('/api/live', requireSignIn, (req, res) => live.addBrowser(req, res));
  app.use('/api/characters', characterRoutes({ charsheet, db, live, charsheetPublicUrl: config.charsheetPublicUrl }));
  app.use('/api/books', bookRoutes({ db, fivee }));
  app.use('/api/settings', settingsRoutes({ db }));
  app.use('/api/homebrew', homebrewRoutes({ db }));
  app.use('/api/rules', rulesRoutes({ db }));
  app.use('/api/build', buildRoutes({ db }));

  // The old History page: backups now live on the character screen.
  app.get(['/history', '/history.html'], (req, res) => res.redirect(302, `/character?id=${encodeURIComponent(String(req.query.id || ''))}#backups`));
  app.use(express.static(path.join(config.root, 'public'), { extensions: ['html'] }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  // Last: errors become a JSON message, never a stack trace. char-sheet errors keep their status and code.
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const status = err.status || 500;
    // char-sheet no longer knows the session cc holds for this person (char-sheet restarted, or the session expired):
    // sign them out of cc too, with a message, instead of failing every action until they sign out by hand.
    const isCharsheet = err.name === 'CharsheetError' || err.constructor?.name === 'CharsheetError';
    if (isCharsheet && status === 401 && req.session && !req.path.startsWith('/api/auth/')) {
      sessions.destroy(req.session.id);
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Your char-sheet session has ended (char-sheet was restarted or the session expired). Please sign in again.', code: 'SESSION_ENDED' });
    }
    if (err.code === 'BACKUP_FAILED') {
      console.warn(`backup refused a change: ${err.message}`);
    } else if (err.name === 'CharsheetError' || err.constructor?.name === 'CharsheetError') {
      if (status >= 500) console.warn(`char-sheet: ${err.message}`);
    } else if (status >= 500) {
      console.error(err);
    }
    // Codes only for errors meant for people (not a database's or Node's internal codes).
    res.status(status).json({
      error: err.expose ? err.message : 'Something went wrong',
      ...(err.expose && err.code && typeof err.code === 'string' ? { code: err.code } : {}),
    });
  });
  return app;
}
