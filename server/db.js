// Written by Irmak Hakman — 2026-11-21 15:55
// The app database (SQLite via better-sqlite3). Schema changes are numbered migrations: append a new entry to
// MIGRATIONS, never edit one that has shipped. user_version records how far a database has been migrated.

import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const MIGRATIONS = [
  // 1: books and their entities imported from 5etools, campaign settings, homemade content, characters, sessions.
  `
  CREATE TABLE books (
    code        TEXT PRIMARY KEY,           -- 5etools source code, e.g. XPHB
    name        TEXT NOT NULL,
    published   TEXT,
    data_types  TEXT NOT NULL DEFAULT '[]', -- JSON array of entity types imported from this book
    imported_at TEXT NOT NULL
  );
  CREATE TABLE entities (
    id        INTEGER PRIMARY KEY,
    type      TEXT NOT NULL,                -- class, subclass, classFeature, species, background, feat, spell, item...
    name      TEXT NOT NULL,
    source    TEXT NOT NULL REFERENCES books(code) ON DELETE CASCADE,
    data_json TEXT NOT NULL,                -- the 5etools object whole, _copy already resolved
    UNIQUE (type, name, source)
  );
  CREATE INDEX entities_type ON entities(type, source);

  CREATE TABLE campaign_settings (
    campaign_id   TEXT PRIMARY KEY,         -- char-sheet campaign id
    settings_json TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    updated_by    TEXT
  );

  CREATE TABLE homebrew (
    id          INTEGER PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('feat', 'background')),
    name        TEXT NOT NULL,
    data_json   TEXT NOT NULL,
    shown       INTEGER NOT NULL DEFAULT 0, -- 1 = players can pick it
    created_by  TEXT,
    updated_at  TEXT NOT NULL
  );
  CREATE INDEX homebrew_campaign ON homebrew(campaign_id, kind);

  CREATE TABLE characters (
    id           INTEGER PRIMARY KEY,
    campaign_id  TEXT NOT NULL,
    owner        TEXT NOT NULL,             -- char-sheet user the character belongs to
    name         TEXT NOT NULL,
    data_json    TEXT NOT NULL,
    charsheet_id TEXT,                      -- id of the linked character in char-sheet, once added there
    synced_hash  TEXT,                      -- hash of data_json at the last sync, to show "changed here"
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );
  CREATE INDEX characters_campaign ON characters(campaign_id, owner);

  CREATE TABLE sessions (
    id         TEXT PRIMARY KEY,            -- random id in the cc cookie
    user_json  TEXT NOT NULL,               -- who is signed in, as char-sheet reported it
    cs_token   TEXT NOT NULL,               -- char-sheet session token, never sent to the browser
    expires_at TEXT NOT NULL
  );
  `,
  // 2: entities get a key: class features and subclasses share names, so (type, name, source) is not unique.
  `
  DROP TABLE entities;
  CREATE TABLE entities (
    id        INTEGER PRIMARY KEY,
    type      TEXT NOT NULL,
    key       TEXT NOT NULL,                -- name, plus parent class/subclass/level where names repeat
    name      TEXT NOT NULL,
    source    TEXT NOT NULL REFERENCES books(code) ON DELETE CASCADE,
    data_json TEXT NOT NULL,                -- the 5etools object whole, _copy already resolved
    UNIQUE (type, key, source)
  );
  CREATE INDEX entities_type ON entities(type, source);
  CREATE INDEX entities_name ON entities(type, name);
  `,
  // 3: character versions: before every change, cc's copy and the char-sheet sheet as they were.
  `
  CREATE TABLE character_versions (
    id           INTEGER PRIMARY KEY,
    campaign_id  TEXT NOT NULL,
    charsheet_id TEXT NOT NULL,
    created_at   TEXT NOT NULL,
    reason       TEXT NOT NULL,             -- e.g. "Before level up"
    actor        TEXT,                      -- "DM" or the character's name
    level        INTEGER,
    summary      TEXT,
    cc_json      TEXT,                      -- cc's copy (null: cc did not have the character yet)
    sheet_json   TEXT,                      -- the char-sheet sheet (null: could not be read)
    synced       INTEGER NOT NULL DEFAULT 0 -- cc's copy and the sheet were in sync at that moment
  );
  CREATE INDEX character_versions_char ON character_versions(campaign_id, charsheet_id, id);
  `,
  // 4: cc's copy as it was when it last matched char-sheet (after a download, a confirm or a send). A send after
  // level ups writes only the difference from this onto the sheet, never recalculating what is already there.
  `
  ALTER TABLE characters ADD COLUMN synced_json TEXT;
  `,
  // 5: a fingerprint of the char-sheet sheet at the last sync, to see when it changed in char-sheet since.
  `
  ALTER TABLE characters ADD COLUMN synced_sheet_hash TEXT;
  `,
  // 6: complete versions. A version now always holds the whole char-sheet record: the character's name, every sheet
  // field and its pictures (media_json lists them; the bytes are in version_media, stored once per content hash and
  // shared by every version that has them). complete = 0 marks versions saved before this (half versions: no sheet,
  // or no pictures); they stay, labelled Incomplete, and cannot be restored in full.
  `
  ALTER TABLE character_versions ADD COLUMN cs_name TEXT;
  ALTER TABLE character_versions ADD COLUMN media_json TEXT;
  ALTER TABLE character_versions ADD COLUMN complete INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE version_media (
    hash TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    data BLOB NOT NULL
  );
  `,
  // 7: when cc's copy was last sent to char-sheet (the Send button) and last downloaded from it (the Download button,
  // downloaded_how 'button', or an automatic update when char-sheet changed, 'auto'). Filled for existing characters
  // from the versions saved right before those actions.
  `
  ALTER TABLE characters ADD COLUMN sent_at TEXT;
  ALTER TABLE characters ADD COLUMN downloaded_at TEXT;
  ALTER TABLE characters ADD COLUMN downloaded_how TEXT;
  UPDATE characters SET sent_at = (SELECT MAX(v.created_at) FROM character_versions v
    WHERE v.campaign_id = characters.campaign_id AND v.charsheet_id = characters.charsheet_id AND v.reason = 'Before sending to char-sheet');
  UPDATE characters SET
    downloaded_at = (SELECT v.created_at FROM character_versions v WHERE v.campaign_id = characters.campaign_id AND v.charsheet_id = characters.charsheet_id
      AND v.reason IN ('Before downloading from char-sheet', 'Before syncing from char-sheet') ORDER BY v.id DESC LIMIT 1),
    downloaded_how = (SELECT CASE v.reason WHEN 'Before syncing from char-sheet' THEN 'auto' ELSE 'button' END FROM character_versions v
      WHERE v.campaign_id = characters.campaign_id AND v.charsheet_id = characters.charsheet_id
      AND v.reason IN ('Before downloading from char-sheet', 'Before syncing from char-sheet') ORDER BY v.id DESC LIMIT 1);
  `,
  // 8: the admin (char-sheet's super-admin) can close logins to a campaign: only the admin can sign in to it then.
  `
  CREATE TABLE campaign_access (
    campaign_id TEXT PRIMARY KEY,
    closed INTEGER NOT NULL DEFAULT 0,
    changed_at TEXT
  );
  `,
  // 9: undo for level ups: cc's copy as it was before each level up. An undo puts it back while cc's copy is still
  // exactly what that level up made (not sent to char-sheet, not changed since).
  `
  CREATE TABLE level_undo (
    id           INTEGER PRIMARY KEY,
    campaign_id  TEXT NOT NULL,
    charsheet_id TEXT NOT NULL,
    level        INTEGER NOT NULL,          -- the level the level up reached
    class_name   TEXT,
    before_json  TEXT NOT NULL,             -- cc's copy before the level up
    before_synced_hash TEXT,                -- characters.synced_hash before it ("in sync" comes back with an undo)
    after_hash   TEXT NOT NULL,             -- hash of cc's copy right after it
    after_synced_hash TEXT,                 -- characters.synced_hash right after it (a Send changes it)
    created_at   TEXT NOT NULL
  );
  CREATE INDEX level_undo_char ON level_undo(campaign_id, charsheet_id, id);
  `,
];

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  if (file !== ':memory:') copyBeforeUpgrade(db, file);
  migrate(db);
  return db;
}

// Before a migration changes an existing database, a copy of it is kept next to it:
// cc.db.before-v<version>-<date>. The newest KEEP_COPIES copies stay; older ones are removed.
const KEEP_COPIES = 5;
export function copyBeforeUpgrade(db, file, now = new Date()) {
  const current = db.pragma('user_version', { simple: true });
  if (current === 0 || current >= MIGRATIONS.length) return null;   // a new database, or nothing to migrate
  db.pragma('wal_checkpoint(TRUNCATE)');                             // everything into the main file first
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const copy = `${file}.before-v${current}-${stamp}`;
  fs.copyFileSync(file, copy);
  const dir = path.dirname(file), base = path.basename(file) + '.before-v';
  const old = fs.readdirSync(dir).filter((f) => f.startsWith(base)).sort((a, b) => fs.statSync(path.join(dir, b)).mtimeMs - fs.statSync(path.join(dir, a)).mtimeMs);
  for (const f of old.slice(KEEP_COPIES)) fs.rmSync(path.join(dir, f), { force: true });
  return copy;
}

export function migrate(db) {
  const current = db.pragma('user_version', { simple: true });
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
