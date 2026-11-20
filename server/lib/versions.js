// Written by Irmak Hakman — 2026-11-20 13:42
// Character backups ("versions"): taken before every Send to char-sheet and when the DM takes one by hand; an uploaded
// backup file waits here for the next Send too. Each is COMPLETE: cc's copy (or the fact that cc had none) and the
// whole char-sheet record (the character's name, every sheet field and its pictures). Never half of one: when
// char-sheet cannot be read completely, save() throws and the Send is refused (BACKUP_FAILED). Pictures are kept
// once per content hash in version_media and shared by every version that has them. Versions saved before complete
// backups existed (complete = 0) are kept and shown as Incomplete. Versions are kept until someone deletes them.

import crypto from 'node:crypto';

const hash = (s) => crypto.createHash('sha256').update(s || '').digest('hex').slice(0, 32);
const fileHash = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function summaryOf(data) {
  if (!data) return '';
  const classes = (data.classes || []).map((c) => `${c.name} ${c.level}`).join(' / ');
  return [classes, data.species && data.species.name, data.background && data.background.name].filter(Boolean).join(' · ');
}
const levelOf = (data) => (data ? (data.classes || []).reduce((n, c) => n + (Number(c.level) || 0), 0) : null);

export class BackupError extends Error {
  constructor(cause) {
    super(`Character Creator could not take a complete backup from char-sheet${cause && cause.message ? ` (${cause.message})` : ''}, so nothing was changed. Try again in a moment.`);
    this.status = 503;
    this.code = 'BACKUP_FAILED';
    this.expose = true;
    this.cause = cause;
  }
}

// A picture list as stored in a version: [{ hash, name, mime, isPortrait, missing }] (missing: char-sheet had lost
// the file itself when the backup was taken).
export function mediaList(record) {
  return (record.media || []).map((m) => (m.file
    ? { hash: fileHash(m.file.data), name: m.name, mime: m.file.mime || m.mimeType, isPortrait: !!m.isPortrait }
    : { hash: null, name: m.name, mime: m.mimeType, isPortrait: !!m.isPortrait, missing: true }));
}

export function createVersionStore(db) {
  const last = db.prepare('SELECT cc_json, sheet_json, cs_name, media_json, complete FROM character_versions WHERE campaign_id = ? AND charsheet_id = ? ORDER BY id DESC LIMIT 1');
  const insert = db.prepare(`INSERT INTO character_versions (campaign_id, charsheet_id, created_at, reason, actor, level, summary, cc_json, sheet_json, synced, cs_name, media_json, complete)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`);
  const putFile = db.prepare('INSERT OR IGNORE INTO version_media (hash, mime, data) VALUES (?, ?, ?)');
  const getFile = db.prepare('SELECT mime, data FROM version_media WHERE hash = ?');

  const store = {
    // row: cc's characters row (undefined: cc has no copy, which is recorded as such); record: the whole char-sheet
    // record from charsheet.readRecord(). Returns the version id, or null when nothing changed since the last one.
    save({ campaignId, charsheetId, reason, actor, row, record }) {
      if (!record || typeof record.data !== 'object' || !Array.isArray(record.media)) throw new BackupError(new Error('no char-sheet record'));
      const ccJson = row ? row.data_json : null;
      const sheetJson = JSON.stringify(record.data || {});
      const list = mediaList(record);
      const mediaJson = JSON.stringify(list);
      const prev = last.get(String(campaignId), String(charsheetId));
      if (prev && prev.complete && prev.cc_json === ccJson && prev.sheet_json === sheetJson && prev.media_json === mediaJson && prev.cs_name === record.name) return null; // nothing changed since
      const data = ccJson ? JSON.parse(ccJson) : null;
      const synced = row && row.synced_hash && row.synced_hash === hash(row.data_json) ? 1 : 0;
      const sheet = record.data || {};
      return db.transaction(() => {
        for (const m of record.media) if (m.file) putFile.run(fileHash(m.file.data), m.file.mime || m.mimeType || 'application/octet-stream', m.file.data);
        const out = insert.run(String(campaignId), String(charsheetId), new Date().toISOString(), reason, actor || null,
          levelOf(data) ?? (Number(sheet.level) || null), summaryOf(data) || [sheet.class, sheet.species, sheet.background].filter(Boolean).join(' · '),
          ccJson, sheetJson, synced, record.name || '', mediaJson);
        return out.lastInsertRowid;
      })();
    },
    list(campaignId, charsheetId) {
      return db.prepare(`SELECT id, created_at, reason, actor, level, summary, cc_json IS NOT NULL AS has_cc, sheet_json IS NOT NULL AS has_sheet, synced, complete, media_json
        FROM character_versions WHERE campaign_id = ? AND charsheet_id = ? ORDER BY created_at DESC, id DESC`).all(String(campaignId), String(charsheetId))
        .map((r) => ({
          id: r.id, at: r.created_at, reason: r.reason, actor: r.actor, level: r.level, summary: r.summary,
          hasCc: !!r.has_cc, hasSheet: !!r.has_sheet, synced: !!r.synced, complete: !!r.complete,
          pictures: r.complete ? JSON.parse(r.media_json || '[]').length : null,
        }));
    },
    get(campaignId, charsheetId, id) {
      return db.prepare('SELECT * FROM character_versions WHERE campaign_id = ? AND charsheet_id = ? AND id = ?').get(String(campaignId), String(charsheetId), Number(id));
    },
    // A complete version's pictures with their bytes: [{ hash, name, mime, isPortrait, data: Buffer | null }].
    pictures(version) {
      return JSON.parse((version && version.media_json) || '[]').map((m) => {
        const f = m.hash ? getFile.get(m.hash) : null;
        return { ...m, data: f ? f.data : null };
      });
    },
    remove(campaignId, charsheetId, id) {
      const n = db.prepare('DELETE FROM character_versions WHERE campaign_id = ? AND charsheet_id = ? AND id = ?').run(String(campaignId), String(charsheetId), Number(id)).changes;
      if (n) store.dropUnusedPictures();
      return n;
    },
    // Pictures no version refers to any more.
    dropUnusedPictures() {
      const used = new Set();
      for (const r of db.prepare('SELECT media_json FROM character_versions WHERE media_json IS NOT NULL').all()) {
        for (const m of JSON.parse(r.media_json || '[]')) if (m.hash) used.add(m.hash);
      }
      const del = db.prepare('DELETE FROM version_media WHERE hash = ?');
      for (const { hash: h } of db.prepare('SELECT hash FROM version_media').all()) if (!used.has(h)) del.run(h);
    },
  };
  return store;
}
