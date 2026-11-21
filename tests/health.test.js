// Written by Irmak Hakman — 2026-11-21 16:20
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { loadConfig } from '../server/config.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { openDb, copyBeforeUpgrade } from '../server/db.js';
import { createApp } from '../server/app.js';

function makeApp() {
  const config = loadConfig({ CC_DB_PATH: ':memory:' });
  return createApp({ db: openDb(':memory:'), config });
}

describe('health', () => {
  it('reports name and version from args/app.yaml', async () => {
    const res = await request(makeApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, name: 'Character Creator', version: loadConfig({}).version });
    expect(res.body.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('answers unknown API paths with JSON 404', async () => {
    const res = await request(makeApp()).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Not found');
  });
});

describe('database copy before an upgrade', () => {
  it('copies an existing database before migrating it, and keeps only the newest five copies', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-db-'));
    const file = path.join(dir, 'cc.db');
    const db = openDb(file);                                   // a new database: no copy
    expect(fs.readdirSync(dir).filter((f) => f.includes('.before-v'))).toEqual([]);
    db.prepare("INSERT INTO campaign_access (campaign_id, closed) VALUES ('c1', 1)").run();
    db.pragma('user_version = 7');                             // as if a migration were pending
    for (let i = 0; i < 7; i++) copyBeforeUpgrade(db, file, new Date(Date.UTC(2026, 10, 20, 10, i)));
    const copies = fs.readdirSync(dir).filter((f) => f.includes('.before-v'));
    expect(copies).toHaveLength(5);
    expect(copies.every((f) => f.startsWith('cc.db.before-v7-'))).toBe(true);
    db.close();
    const copy = new Database(path.join(dir, copies[0]), { readonly: true });
    expect(copy.prepare('SELECT closed FROM campaign_access').get().closed).toBe(1);   // the data is in the copy
    copy.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('database', () => {
  it('migrates a new database to the latest version', () => {
    const db = openDb(':memory:');
    expect(db.pragma('user_version', { simple: true })).toBe(9);
    const cols = db.prepare('PRAGMA table_info(characters)').all().map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(['sent_at', 'downloaded_at', 'downloaded_how']));
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((r) => r.name);
    expect(tables).toEqual(['books', 'campaign_access', 'campaign_settings', 'character_versions', 'characters', 'entities', 'homebrew', 'level_undo', 'sessions', 'version_media']);
  });
});
