// Written by Irmak Hakman — 2026-11-19 16:05
// App settings: the version and name come from args/app.yaml (the single source of truth), everything that differs
// per machine comes from the environment (.env). Read once at start-up.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// args/app.yaml keeps a flat "key: value" form under "app:", so a line regex is enough (no YAML dependency).
function readAppArgs() {
  const text = fs.readFileSync(path.join(ROOT, 'args', 'app.yaml'), 'utf8');
  const pick = (key) => {
    const m = text.match(new RegExp(`^\\s+${key}:\\s*([^#\\n]+?)\\s*(?:#.*)?$`, 'm'));
    return m ? m[1].replace(/^["']|["']$/g, '') : '';
  };
  return { name: pick('name'), version: pick('version'), port: Number(pick('port')) || 3000 };
}

export function loadConfig(env = process.env) {
  const args = readAppArgs();
  return {
    root: ROOT,
    name: args.name,
    version: args.version,
    port: Number(env.PORT) || args.port,
    // Inside the dev container, char-sheet on the host is reached through host.docker.internal.
    charsheetUrl: (env.CHARSHEET_URL || 'http://host.docker.internal:3000').replace(/\/+$/, ''),
    dbPath: env.CC_DB_PATH || path.join(ROOT, 'var', 'cc.db'),
  };
}
