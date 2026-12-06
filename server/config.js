// Written by Irmak Hakman — 2026-12-06 17:20
// App settings: the version and name come from args/app.yaml (the single source of truth; a deployed copy sits
// next to server.js as app.yaml, without the GOTCHA folders), everything that differs per machine from the
// environment (.env). Read once at start-up.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// app.yaml keeps a flat "key: value" form under "app:", so a line regex is enough (no YAML dependency).
function readAppArgs() {
  const file = [path.join(ROOT, 'args', 'app.yaml'), path.join(ROOT, 'app.yaml')].find((f) => fs.existsSync(f));
  const text = file ? fs.readFileSync(file, 'utf8') : '';
  const pick = (key) => {
    const m = text.match(new RegExp(`^\\s+${key}:\\s*([^#\\n]+?)\\s*(?:#.*)?$`, 'm'));
    return m ? m[1].replace(/^["']|["']$/g, '') : '';
  };
  return { name: pick('name') || 'Character Creator', version: pick('version') || '0.0.0', port: Number(pick('port')) || 3000 };
}

export function loadConfig(env = process.env) {
  const args = readAppArgs();
  const ssl = env.SSL_KEY && env.SSL_CERT ? { key: env.SSL_KEY, cert: env.SSL_CERT } : null;
  return {
    root: ROOT,
    name: args.name,
    version: args.version,
    port: Number(env.PORT) || args.port,
    // The address to listen on. Production: 127.0.0.1, behind Caddy only. The dev container needs 0.0.0.0 (Docker's
    // port mapping reaches the app from outside the container).
    host: env.HOST || '0.0.0.0',
    ssl,
    // Behind HTTPS the session cookie is marked Secure (never sent over plain HTTP).
    secureCookies: !!ssl || env.COOKIE_SECURE === '1',
    // Inside the dev container, char-sheet on the host is reached through host.docker.internal.
    charsheetUrl: (env.CHARSHEET_URL || 'http://host.docker.internal:3000').replace(/\/+$/, ''),
    // The char-sheet address people's browsers use (production: https://dnd.kimse.me). Pictures are shown straight
    // from char-sheet's /uploads/ files at this address; cc keeps no copies of them.
    charsheetPublicUrl: (env.CHARSHEET_PUBLIC_URL || env.CHARSHEET_URL || 'http://localhost:3000').replace(/\/+$/, ''),
    // In the dev container compose.yaml sets /appdata/cc.db (a Docker volume, outside the project folder).
    dbPath: env.CC_DB_PATH || path.join(ROOT, 'var', 'cc.db'),
    // Public 5etools data (read in memory only, never saved).
    fiveeDataUrl: env.FIVEE_DATA_URL || 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data',
    // 5etools' Unearthed Arcana (playtest) documents live in their own repository; same rule: memory only.
    fiveeUaUrl: env.FIVEE_UA_URL || 'https://raw.githubusercontent.com/TheGiddyLimit/unearthed-arcana/master',
  };
}
