// Written by Irmak Hakman — 2026-11-19 16:05
// Entry point: loads .env, opens the database and starts the HTTP server.

import 'dotenv/config';
import { loadConfig } from './server/config.js';
import { openDb } from './server/db.js';
import { createApp } from './server/app.js';

const config = loadConfig();
const db = openDb(config.dbPath);
const app = createApp({ db, config });

app.listen(config.port, '0.0.0.0', () => {
  console.log(`${config.name} ${config.version} listening on port ${config.port} (char-sheet: ${config.charsheetUrl})`);
});
