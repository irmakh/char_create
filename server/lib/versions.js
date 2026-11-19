// Written by Irmak Hakman — 2026-11-19 22:10
// Character versions: before any change, cc's copy and the char-sheet sheet are saved, so every earlier state can
// be restored. Versions are kept until someone deletes them.

import crypto from 'node:crypto';

const hash = (s) => crypto.createHash('sha256').update(s || '').digest('hex').slice(0, 32);

function summaryOf(data) {
  if (!data) return '';
  const classes = (data.classes || []).map((c) => `${c.name} ${c.level}`).join(' / ');
  return [classes, data.species && data.species.name, data.background && data.background.name].filter(Boolean).join(' · ');
}
const levelOf = (data) => (data ? (data.classes || []).reduce((n, c) => n + (Number(c.level) || 0), 0) : null);

export function createVersionStore(db) {
  const last = db.prepare('SELECT cc_json, sheet_json FROM character_versions WHERE campaign_id = ? AND charsheet_id = ? ORDER BY id DESC LIMIT 1');
  const insert = db.prepare(`INSERT INTO character_versions (campaign_id, charsheet_id, created_at, reason, actor, level, summary, cc_json, sheet_json, synced)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  return {
    // row: cc's characters row (or undefined); sheet: the char-sheet data object (or null when unreadable).
    save({ campaignId, charsheetId, reason, actor, row, sheet }) {
      const ccJson = row ? row.data_json : null;
      const sheetJson = sheet ? JSON.stringify(sheet) : null;
      if (!ccJson && !sheetJson) return null;
      const prev = last.get(String(campaignId), String(charsheetId));
      if (prev && prev.cc_json === ccJson && prev.sheet_json === sheetJson) return null; // nothing changed since
      const data = ccJson ? JSON.parse(ccJson) : null;
      const synced = row && row.synced_hash && row.synced_hash === hash(row.data_json) ? 1 : 0;
      const out = insert.run(String(campaignId), String(charsheetId), new Date().toISOString(), reason, actor || null,
        levelOf(data) ?? (sheet && Number(sheet.level)) ?? null, summaryOf(data) || (sheet ? [sheet.class, sheet.species, sheet.background].filter(Boolean).join(' · ') : ''),
        ccJson, sheetJson, synced);
      return out.lastInsertRowid;
    },
    list(campaignId, charsheetId) {
      return db.prepare(`SELECT id, created_at, reason, actor, level, summary, cc_json IS NOT NULL AS has_cc, sheet_json IS NOT NULL AS has_sheet, synced
        FROM character_versions WHERE campaign_id = ? AND charsheet_id = ? ORDER BY id DESC`).all(String(campaignId), String(charsheetId))
        .map((r) => ({ id: r.id, at: r.created_at, reason: r.reason, actor: r.actor, level: r.level, summary: r.summary, hasCc: !!r.has_cc, hasSheet: !!r.has_sheet, synced: !!r.synced }));
    },
    get(campaignId, charsheetId, id) {
      return db.prepare('SELECT * FROM character_versions WHERE campaign_id = ? AND charsheet_id = ? AND id = ?').get(String(campaignId), String(charsheetId), Number(id));
    },
    remove(campaignId, charsheetId, id) {
      return db.prepare('DELETE FROM character_versions WHERE campaign_id = ? AND charsheet_id = ? AND id = ?').run(String(campaignId), String(charsheetId), Number(id)).changes;
    },
  };
}
