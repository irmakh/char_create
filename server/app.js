// Written by Irmak Hakman — 2026-11-19 16:05
// Builds the Express app. Kept separate from server.js so tests can create an app with an in-memory database.

import path from 'node:path';
import express from 'express';
import compression from 'compression';

export function createApp({ db, config }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('db', db);
  app.set('config', config);

  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, name: config.name, version: config.version });
  });

  app.use(express.static(path.join(config.root, 'public'), { extensions: ['html'] }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  // Last: errors become a JSON message, never a stack trace.
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    console.error(err);
    res.status(err.status || 500).json({ error: err.expose ? err.message : 'Something went wrong' });
  });
  return app;
}
