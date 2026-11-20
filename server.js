// Written by Irmak Hakman — 2026-11-20 09:57
// Entry point: loads .env, opens the database and starts the HTTP server, or the HTTPS server when SSL_KEY and
// SSL_CERT point at certificate files (production: cc.kimse.me on port 8443, next to char-sheet on 443).

import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { loadConfig } from './server/config.js';
import { openDb } from './server/db.js';
import { createApp } from './server/app.js';
import { repairSheetFeats } from './server/lib/repair.js';

const config = loadConfig();
const db = openDb(config.dbPath);
const repaired = repairSheetFeats(db);
if (repaired) console.log(`[repair] re-read feats from the sheet text for ${repaired} character(s)`);
const app = createApp({ db, config });
app.get('live').start();   // websocket to char-sheet for every campaign with someone signed in

let server;
if (config.ssl) {
  const read = () => ({ key: fs.readFileSync(config.ssl.key), cert: fs.readFileSync(config.ssl.cert) });
  server = https.createServer(read(), app);
  // A renewed certificate is picked up without a restart: twice a day, if the files changed, new connections get it.
  const stamp = () => { try { return [config.ssl.key, config.ssl.cert].map((f) => fs.statSync(f).mtimeMs).join(':'); } catch { return ''; } };
  let last = stamp();
  setInterval(() => {
    const now = stamp();
    if (!now || now === last) return;
    try { server.setSecureContext(read()); last = now; console.log('[ssl] renewed certificate loaded'); }
    catch (err) { console.error('[ssl] could not load the renewed certificate:', err.message); }
  }, 12 * 60 * 60 * 1000).unref();
} else {
  server = http.createServer(app);
}

server.listen(config.port, '0.0.0.0', () => {
  console.log(`${config.name} ${config.version} listening on ${config.ssl ? 'https' : 'http'} port ${config.port} (char-sheet: ${config.charsheetUrl})`);
});
