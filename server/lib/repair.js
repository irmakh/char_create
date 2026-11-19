// Written by Irmak Hakman — 2026-11-20 00:40
// One-off data repairs run at start-up. Each is idempotent (running it again changes nothing).

import crypto from 'node:crypto';
import { featLines } from './rules/adopt.js';

const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 32);

// Feats taken from a char-sheet sheet were once split wrongly (explanation sections counted as feats). Re-read
// them from the sheet's own text (sheetText.feats) with the shared reader; feats added by level ups stay as they are.
export function fixSheetFeats(ch) {
  if (!ch || !ch.sheetText || !Array.isArray(ch.feats)) return null;
  const names = featLines(ch.sheetText.feats).filter((f) => f.name).map((f) => f.name);
  const fromSheet = (f) => f.fromSheet || f.from === 'char-sheet';
  const old = ch.feats.filter(fromSheet);
  const rebuilt = names.map((n) => old.find((f) => f.name.toLowerCase() === n.toLowerCase())
    || { name: n, source: '', from: 'char-sheet', fromSheet: true, notFound: true });
  const next = [...rebuilt, ...ch.feats.filter((f) => !fromSheet(f))];
  if (JSON.stringify(next) === JSON.stringify(ch.feats)) return null;
  return { ...ch, feats: next };
}

export function repairSheetFeats(db) {
  const rows = db.prepare('SELECT id, data_json, synced_json, synced_hash FROM characters').all();
  const update = db.prepare('UPDATE characters SET data_json = ?, synced_json = ?, synced_hash = ? WHERE id = ?');
  let changed = 0;
  for (const r of rows) {
    const data = fixSheetFeats(JSON.parse(r.data_json));
    const base = r.synced_json ? fixSheetFeats(JSON.parse(r.synced_json)) : null;
    if (!data && !base) continue;
    const dataJson = data ? JSON.stringify(data) : r.data_json;
    const baseJson = base ? JSON.stringify(base) : r.synced_json;
    const wasInSync = r.synced_hash && r.synced_hash === hash(r.data_json);
    update.run(dataJson, baseJson, wasInSync ? hash(dataJson) : r.synced_hash, r.id);
    changed++;
  }
  return changed;
}
