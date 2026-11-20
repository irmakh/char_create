// Written by Irmak Hakman — 2026-11-20 13:53
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

function makeApp() {
  const config = loadConfig({ CC_DB_PATH: ':memory:' });
  return createApp({ db: openDb(':memory:'), config });
}

describe('health', () => {
  it('reports name and version from args/app.yaml', async () => {
    const res = await request(makeApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, name: 'Character Creator', version: '0.0.1' });
  });

  it('answers unknown API paths with JSON 404', async () => {
    const res = await request(makeApp()).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Not found');
  });
});

describe('database', () => {
  it('migrates a new database to the latest version', () => {
    const db = openDb(':memory:');
    expect(db.pragma('user_version', { simple: true })).toBe(8);
    const cols = db.prepare('PRAGMA table_info(characters)').all().map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(['sent_at', 'downloaded_at', 'downloaded_how']));
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((r) => r.name);
    expect(tables).toEqual(['books', 'campaign_access', 'campaign_settings', 'character_versions', 'characters', 'entities', 'homebrew', 'sessions', 'version_media']);
  });
});
