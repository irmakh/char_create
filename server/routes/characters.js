// Written by Irmak Hakman — 2026-11-20 14:35
// Characters: the campaign's char-sheet characters joined with cc's own copies. A DM sees every character and can
// add empty slots; a player sees only the character they signed in to.

import crypto from 'node:crypto';
import { asyncRouter } from '../lib/router.js';
import { csAuth } from '../lib/charsheet.js';
import { requireSignIn, requireDm } from '../lib/sessions.js';
import { buildContext, classSpells, checkDraft, allSpells } from '../lib/rules/build.js';
import { fromSheet, refreshFromSheet, sheetDiff, makeSame } from '../lib/rules/sheet.js';
import { levelUpOptions, applyLevelUp, describeChanges } from '../lib/rules/levelup.js';
import { proposeAdoption, applyAdoption } from '../lib/rules/adopt.js';
import { createVersionStore, BackupError, mediaList } from '../lib/versions.js';
import { linkSheetSpell } from '../lib/charsheet-spells.js';

// The full 5etools objects of chosen spells (for the char-sheet sheet).
function spellObjectsFor(db, refs) {
  const q = db.prepare("SELECT data_json FROM entities WHERE type = 'spell' AND name = ? AND source = ?");
  return refs.map((s) => q.get(s.name, s.source)).filter(Boolean).map((r) => JSON.parse(r.data_json));
}

export const hashData = (json) => crypto.createHash('sha256').update(json).digest('hex').slice(0, 32);

// One line for a character card: "Wizard 3 / Rogue 1 · Elf · Sage".
export function summaryOf(data) {
  const classes = (data.classes || []).map((c) => `${c.name} ${c.level}`).join(' / ');
  return [classes, data.species && data.species.name, data.background && data.background.name].filter(Boolean).join(' · ');
}
export const levelOf = (data) => (data.classes || []).reduce((n, c) => n + (Number(c.level) || 0), 0);

// Does a char-sheet sheet already hold a character (not just an empty slot)?
export function sheetHasStats(data) {
  if (!data || typeof data !== 'object') return false;
  return ['class', 'level', 'species', 'race', 'background', 'str', 'dex', 'con', 'int', 'wis', 'cha', 'hpmax']
    .some((k) => data[k] !== undefined && String(data[k]).trim() !== '');
}

export function canSee(user, charsheetId) {
  return user.role === 'dm' || String(user.characterId) === String(charsheetId);
}

export function characterRoutes({ charsheet, db, live }) {
  const r = asyncRouter();
  const byCampaign = db.prepare('SELECT * FROM characters WHERE campaign_id = ?');
  const versions = createVersionStore(db);

  // When cc's copy last went to char-sheet (Send) and came from it (Download, or an automatic update), and what the
  // next Send puts back when a version or a file was restored here (restoredFrom).
  function transfers(row) {
    const data = JSON.parse(row.data_json);
    return {
      sentAt: row.sent_at || null, downloadedAt: row.downloaded_at || null, downloadedHow: row.downloaded_how || null,
      pendingRestore: data.restoredFrom ? { at: data.restoredFrom.at, what: data.restoredFrom.what || null } : null,
    };
  }

  // The status people see. "synced" only when char-sheet holds every value cc has (sheetDiff finds nothing);
  // "changed" when cc has changes not sent yet, "different" when the two differ otherwise. Without the sheet
  // (char-sheet not reachable) or for a download not confirmed yet, only whether cc changed since the last match.
  // → { status, diff: [{ key, label, cc, sheet }] | null }
  function compare(row, sheet) {
    const ch = JSON.parse(row.data_json);
    if (!sheet || ch.importedFromSheet) return { status: statusOf(row), diff: null };
    const diff = sheetHasStats(sheet) ? sheetDiff(ch, sheet) : [{ key: '*', label: 'The whole character', cc: 'in Character Creator', sheet: 'empty sheet' }];
    if (!diff.length && !ch.restoredFrom) {
      // The same on both sides: remember it as the last match, so later changes are told apart correctly.
      if (statusOf(row) !== 'synced' || row.synced_sheet_hash !== sheetHash(sheet)) {
        db.prepare('UPDATE characters SET synced_hash = ?, synced_json = ?, synced_sheet_hash = ? WHERE id = ?').run(hashData(row.data_json), row.data_json, sheetHash(sheet), row.id);
      }
      return { status: 'synced', diff: [] };
    }
    return { status: statusOf(row) === 'changed' ? 'changed' : 'different', diff };
  }

  // status: synced / changed / different (cc has it; see compare), charsheet-only (char-sheet has stats, cc does
  // not), empty (a bare slot).
  function card(cs, row, sheetHasStats, cmp) {
    const data = row ? JSON.parse(row.data_json) : null;
    let status = 'empty';
    if (row) status = cmp ? cmp.status : statusOf(row);
    else if (sheetHasStats) status = 'charsheet-only';
    return {
      charsheetId: String(cs.id),
      name: (data && data.name) || cs.name || '',
      hasPassword: !!cs.has_password,
      status, differences: cmp && cmp.diff ? cmp.diff.length : 0,
      cc: row ? {
        id: row.id, level: levelOf(data), summary: summaryOf(data), updatedAt: row.updated_at,
        fromSheet: !!(data.importedFromSheet || data.adopted), needsConfirm: !!data.importedFromSheet,
        ...transfers(row),
      } : null,
    };
  }

  r.get('/', requireSignIn, async (req, res) => {
    const user = req.session.user;
    const auth = csAuth(req.session);
    const list = (await charsheet.listCharacters(auth)) || [];
    const rows = new Map(byCampaign.all(user.campaignId).map((x) => [String(x.charsheet_id), x]));
    const visible = list.filter((c) => (c.char_type || 'pc') === 'pc' && canSee(user, c.id));
    // For characters cc does not have yet, look at the sheet: a bare slot can be built, a filled sheet must be
    // downloaded (building would overwrite its stats).
    // Every visible sheet is read: cc's copies are synced from char-sheet first (shown right after sign-in), and for
    // characters cc does not have yet, a bare slot can be built while a filled sheet must be downloaded.
    const checked = await Promise.all(visible.map(async (c) => {
      const got = await charsheet.getCharacter(auth, c.id).catch(() => null);
      const sheet = got ? got.data : null;
      if (!rows.has(String(c.id))) return { stats: sheetHasStats(sheet), sync: null };
      const sync = await syncFromSheet(req, String(c.id), sheet);
      return { stats: true, sync, sheet: got ? sheet || {} : null };
    }));
    const fresh = new Map(byCampaign.all(user.campaignId).map((x) => [String(x.charsheet_id), x]));
    res.json(visible.map((c, i) => ({
      ...card(c, fresh.get(String(c.id)), checked[i].stats, fresh.get(String(c.id)) ? compare(fresh.get(String(c.id)), checked[i].sheet) : null),
      sync: checked[i].sync ? { pulled: checked[i].sync.pulled, needsConfirm: !!checked[i].sync.needsConfirm, conflict: !!checked[i].sync.conflict } : null,
    })));
  });

  const rowFor = (campaignId, csId) => db.prepare('SELECT * FROM characters WHERE campaign_id = ? AND charsheet_id = ?').get(String(campaignId), String(csId));
  function guard(req, res) {
    if (!canSee(req.session.user, req.params.id)) { res.status(403).json({ error: 'Not your character', code: 'NOT_YOURS' }); return false; }
    return true;
  }
  function saveRow(user, csId, character, syncedHash) {
    const json = JSON.stringify(character);
    const now = new Date().toISOString();
    const row = rowFor(user.campaignId, csId);
    if (row) {
      db.prepare('UPDATE characters SET name = ?, data_json = ?, updated_at = ?, synced_hash = COALESCE(?, synced_hash) WHERE id = ?')
        .run(character.name, json, now, syncedHash === undefined ? null : syncedHash, row.id);
    } else {
      db.prepare('INSERT INTO characters (campaign_id, owner, name, data_json, charsheet_id, synced_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(String(user.campaignId), String(csId), character.name, json, String(csId), syncedHash || null, now, now);
    }
    return rowFor(user.campaignId, csId);
  }
  const statusOf = (row) => (row.synced_hash === hashData(row.data_json) ? 'synced' : 'changed');

  const sheetHash = (sheet) => hashData(JSON.stringify(sheet || {}));

  // Sync before doing anything with an existing character: when char-sheet changed since the last sync and cc has
  // nothing unsent, cc's copy is brought up to date from the sheet first. Nothing in
  // char-sheet changes. Returns { pulled: [..], needsConfirm, conflict } (empty when nothing to do).
  async function syncFromSheet(req, csId = req.params.id, sheetIn) {
    const user = req.session.user;
    const row = rowFor(user.campaignId, csId);
    if (!row) return { pulled: [] };
    let sheet = sheetIn;
    if (sheet === undefined) {
      const got = await charsheet.getCharacter(csAuth(req.session), csId).catch(() => null);
      sheet = got ? got.data : null;
    }
    if (!sheetHasStats(sheet)) return { pulled: [] };
    const sh = sheetHash(sheet);
    if (row.synced_sheet_hash === sh) return { pulled: [] };
    const inSync = row.synced_hash === hashData(row.data_json);
    if (!inSync) {
      // Both sides changed: never overwrite; a send adds only cc's changes on top of the current sheet.
      return row.synced_sheet_hash ? { pulled: [], conflict: true } : { pulled: [] };
    }
    const out = refreshFromSheet(JSON.parse(row.data_json), sheet);
    if (!out.changes.length && !out.needsConfirm) {
      db.prepare('UPDATE characters SET synced_sheet_hash = ? WHERE id = ?').run(sh, row.id);
      return { pulled: [] };
    }
    // No backup here: cc had nothing unsent, so its copy only follows what char-sheet already holds.
    const json = JSON.stringify(out.character);
    const now = new Date().toISOString();
    db.prepare("UPDATE characters SET name = ?, data_json = ?, synced_hash = ?, synced_json = ?, synced_sheet_hash = ?, updated_at = ?, downloaded_at = ?, downloaded_how = 'auto' WHERE id = ?")
      .run(out.character.name, json, hashData(json), json, sh, now, now, row.id);
    return { pulled: out.changes, needsConfirm: !!out.needsConfirm };
  }
  // char-sheet announced a change over its websocket (lib/live.js): the same sync, as the signed-in person it found.
  if (live) live.setSyncer((session, csId) => syncFromSheet({ session, params: { id: csId } }, csId));
  const syncNote = (s) =>(s.pulled.length || s.conflict ? s : undefined);
  // A picture from char-sheet or a version, sent so that it can only ever show as a picture: an uploaded file of
  // another type (an SVG with script, an HTML page) is not run on cc's site.
  function sendPicture(res, mime, data, maxAge) {
    const image = /^image\/(png|jpeg|gif|webp|avif|bmp|svg\+xml)$/i.test(String(mime || ''));
    res.set({ 'Cache-Control': `private, max-age=${maxAge}`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
    if (!image) res.set('Content-Disposition', 'attachment');
    res.type(image ? mime : 'application/octet-stream').send(data);
  }

  // A complete backup: cc's copy and the whole char-sheet record (name, sheet, pictures) as they are now. Taken only
  // before a Send to char-sheet and when the DM saves one by hand; other changes touch only cc's copy and save none.
  // Throws BackupError (503 BACKUP_FAILED) when char-sheet cannot be read completely: the Send is then refused, so a
  // half backup is never saved. Returns the record it read.
  async function snapshot(req, reason) {
    const user = req.session.user;
    let record;
    try { record = await charsheet.readRecord(csAuth(req.session), req.params.id); } catch (err) { throw new BackupError(err); }
    versions.save({
      campaignId: user.campaignId, charsheetId: req.params.id, reason,
      actor: user.role === 'dm' ? 'DM' : (user.characterName || 'Player'),
      row: rowFor(user.campaignId, req.params.id), record,
    });
    return record;
  }

  // Makes the character's pictures in char-sheet match `wanted` ([{ hash, name, mime, isPortrait, data }]); `now` is
  // the record just read (snapshot). Pictures char-sheet lost before the backup (no data) are left out.
  // → { added, removed } (counts)
  async function restorePictures(auth, csId, wanted, now) {
    const want = wanted.filter((m) => m.data);
    const have = mediaList(now).map((m, i) => ({ ...m, id: now.media[i].id }));
    const wantHashes = new Set(want.map((m) => m.hash));
    let removed = 0, added = 0;
    for (const m of have) if (!m.hash || !wantHashes.has(m.hash)) { await charsheet.deleteMedia(auth, csId, m.id); removed++; }
    const kept = new Map(have.filter((m) => m.hash && wantHashes.has(m.hash)).map((m) => [m.hash, m]));
    for (const m of want) {
      const k = kept.get(m.hash);
      if (k) {
        if (m.isPortrait && !k.isPortrait) await charsheet.setPortrait(auth, csId, k.id);
        continue;
      }
      // Added as a plain picture, then made the portrait: char-sheet deletes the files of the old portrait when a new
      // one is uploaded as portrait, which would break a kept picture.
      const made = await charsheet.addMedia(auth, csId, { dataUrl: `data:${m.mime};base64,${Buffer.from(m.data).toString('base64')}`, originalName: m.name, isPortrait: false });
      if (m.isPortrait && made && made.id) await charsheet.setPortrait(auth, csId, made.id);
      added++;
    }
    return { added, removed };
  }

  // cc's copy of one character (null when not built here yet), plus its char-sheet name.
  r.get('/:id', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const sync = await syncFromSheet(req);
    const row = rowFor(req.session.user.campaignId, req.params.id);
    res.json({ charsheetId: String(req.params.id), character: row ? JSON.parse(row.data_json) : null, status: row ? statusOf(row) : 'empty', sync: syncNote(sync) });
  });

  // Everything that is not the same in cc and char-sheet: value by value (rows: before = char-sheet now, after =
  // Character Creator, which a Send writes), what a Send would write (send), and the copy char-sheet last matched
  // (sent: the page marks values changed since). null when both sides are the same.
  function unsentChanges(req, row, sheet, cmp) {
    if (!cmp || cmp.status === 'synced') return null;
    const ch = JSON.parse(row.data_json);
    const sent = row.synced_json ? JSON.parse(row.synced_json) : null;
    let rows;
    if (cmp.diff) rows = cmp.diff.filter((d) => d.key !== '*').map((d) => ({ label: d.label, before: d.sheet, after: d.cc }));
    else { try { rows = sent ? describeChanges(sent, ch) : []; } catch { rows = []; } }
    let plan = null;
    if (sheet) { try { plan = planSend(sheet, sent, ch, false, req.session.user.campaignId, req.params.id); } catch { plan = null; } }
    return {
      rows, sent, never: !!sheet && !sheetHasStats(sheet), unsent: cmp.status === 'changed',
      send: plan && !plan.error ? (plan.nothing ? [] : plan.changes) : null,
      sendError: plan && plan.error ? plan.error : null,
    };
  }

  // The whole character as it is now, for the character screen: cc's copy, the char-sheet sheet and its pictures.
  r.get('/:id/view', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const auth = csAuth(req.session);
    const sync = await syncFromSheet(req);
    const row = rowFor(req.session.user.campaignId, req.params.id);
    const got = await charsheet.getCharacter(auth, req.params.id).catch(() => null);
    const media = got ? await charsheet.listMedia(auth, req.params.id).catch(() => null) : null;
    const q = encodeURIComponent(req.params.id);
    const sheet = got ? got.data || {} : null;
    const cmp = row ? compare(row, sheet) : null;
    const now = row ? rowFor(req.session.user.campaignId, req.params.id) : null;   // compare() may have recorded a match
    res.json({
      charsheetId: String(req.params.id), at: new Date().toISOString(),
      name: (row && JSON.parse(row.data_json).name) || (got && got.name) || '',
      character: row ? JSON.parse(row.data_json) : null, status: cmp ? cmp.status : 'empty', ...(now ? transfers(now) : {}),
      changes: row ? unsentChanges(req, now, sheet, cmp) : null,
      ...(row ? sheetView(JSON.parse(now.data_json), sheet) : {}),
      sheet: got ? got.data || {} : null, sheetError: got ? null : 'char-sheet could not be reached: the sheet is not shown.',
      pictures: Array.isArray(media) ? media.map((m) => ({ name: m.name || 'picture', isPortrait: !!m.isPortrait, url: `/api/characters/${q}/pictures/${encodeURIComponent(m.id)}` })) : null,
      sync: syncNote(sync),
    });
  });

  // One picture of the character, read from char-sheet (cc's pages never call char-sheet themselves).
  r.get('/:id/pictures/:mid', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const auth = csAuth(req.session);
    const m = ((await charsheet.listMedia(auth, req.params.id)) || []).find((x) => String(x.id) === String(req.params.mid));
    const file = m ? await charsheet.fetchFile(m.dataUrl) : null;
    if (!file) return res.status(404).json({ error: 'No such picture' });
    sendPicture(res, file.mime, file.data, 300);
  });

  // Save a finished level-1 build (checked on the server).
  r.put('/:id/build', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const existing = rowFor(user.campaignId, req.params.id);
    const restart = !!(req.body && req.body.restart);
    if (existing && levelOf(JSON.parse(existing.data_json)) > 1 && !restart) {
      return res.status(409).json({ error: 'This character is above level 1: saving a new level-1 build would undo its level ups.', code: 'LEVELED' });
    }
    const existingData = existing ? JSON.parse(existing.data_json) : null;
    if (existingData && (existingData.importedFromSheet || existingData.adopted) && !restart) {
      return res.status(409).json({ error: 'This character came from char-sheet: a new build would overwrite its stats. Level it up instead.', code: 'FROM_SHEET' });
    }
    if (!existing && !restart) {
      const got = await charsheet.getCharacter(csAuth(req.session), req.params.id).catch(() => null);
      if (sheetHasStats(got && got.data)) {
        return res.status(409).json({ error: 'This character already has stats in char-sheet: download it instead of building it (a build would overwrite them).', code: 'EXISTS_IN_CHARSHEET' });
      }
    }
    const ctx = buildContext(db, user.campaignId);
    const { errors, character } = checkDraft(ctx, req.body && req.body.draft, (cls) => classSpells(db, user.campaignId, cls, 1), { spellIndex: allSpells(db, user.campaignId) });
    if (errors.length) return res.status(400).json({ error: errors[0], errors, code: 'BAD_DRAFT' });
    const row = saveRow(user, req.params.id, character);
    res.json({ character, status: statusOf(row) });
  });

  // What the next level offers.
  r.get('/:id/levelup', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const sync = await syncFromSheet(req);
    const row = rowFor(req.session.user.campaignId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Build the character here first', code: 'NOT_BUILT' });
    const ch = JSON.parse(row.data_json);
    if (ch.importedFromSheet) return res.status(409).json({ error: sync.needsConfirm ? `${sync.pulled[0]}.` : 'Confirm this character’s details first.', code: 'NEEDS_ADOPT' });
    res.json({ character: ch, ...levelUpOptions(db, req.session.user.campaignId, ch), sync: syncNote(sync) });
  });

  // A downloaded character: what cc could match from the sheet.
  r.get('/:id/adopt', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const row = rowFor(req.session.user.campaignId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Download it from char-sheet first', code: 'NOT_BUILT' });
    const ch = JSON.parse(row.data_json);
    res.json({ name: ch.name, level: ch.derived.level, proposal: proposeAdoption(db, req.session.user.campaignId, ch) });
  });

  // Confirm the matched details; unmatched feats and backgrounds become hidden homemade drafts.
  r.post('/:id/adopt', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const row = rowFor(user.campaignId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Download it from char-sheet first', code: 'NOT_BUILT' });
    const out = applyAdoption(db, user.campaignId, JSON.parse(row.data_json), req.body || {});
    if (out.errors.length) return res.status(400).json({ error: out.errors[0], errors: out.errors, code: 'BAD_ADOPT' });
    const json = JSON.stringify(out.character);
    // Nothing new for char-sheet yet: the copy stays "in sync" if it was.
    const wasInSync = row.synced_hash === hashData(row.data_json);
    saveRow(user, req.params.id, out.character, wasInSync ? hashData(json) : undefined);
    // The sheet did not change: the confirmed copy is what char-sheet holds now.
    if (wasInSync) db.prepare('UPDATE characters SET synced_json = ? WHERE id = ?').run(json, row.id);
    res.json({ character: out.character, created: out.created });
  });

  // Apply one level.
  r.post('/:id/levelup', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const sync = await syncFromSheet(req);
    if (sync.needsConfirm) return res.status(409).json({ error: `${sync.pulled[0]}.`, code: 'NEEDS_ADOPT' });
    if (sync.pulled.length && !(req.body && req.body.preview)) {
      return res.status(409).json({ error: `char-sheet changed meanwhile (${sync.pulled.join(', ')}); Character Creator updated its copy. Check the changes again.`, code: 'SYNCED_CHANGED' });
    }
    const row = rowFor(user.campaignId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Build the character here first', code: 'NOT_BUILT' });
    const ch = JSON.parse(row.data_json);
    if (ch.importedFromSheet) return res.status(409).json({ error: 'Confirm this character’s details first.', code: 'NEEDS_ADOPT' });
    const preview = !!(req.body && req.body.preview);
    const out = applyLevelUp(db, user.campaignId, ch, req.body || {}, preview ? null : undefined);
    if (out.errors.length) return res.status(400).json({ error: out.errors[0], errors: out.errors, code: 'BAD_LEVELUP' });
    if (preview) {
      // Nothing is saved: the confirmation window shows these first.
      const changes = describeChanges(ch, out.character);
      if (out.rollLater) changes.unshift({ label: 'Max HP', before: String(ch.derived.hpMax), after: `+ d${out.hpDie.faces}${out.hpDie.conMod ? ` ${out.hpDie.conMod > 0 ? '+' : '−'} ${Math.abs(out.hpDie.conMod)}` : ''} (rolled when you confirm)` });
      // A level up changes only cc's copy; char-sheet changes only with the Send to char-sheet button.
      return res.json({ preview: true, changes, sync: syncNote(sync) });
    }
    // Characters that were in sync before cc kept a "last matched" copy get one now, so a send adds only this.
    if (!row.synced_json && row.synced_hash === hashData(row.data_json)) {
      db.prepare('UPDATE characters SET synced_json = ? WHERE id = ?').run(row.data_json, row.id);
    }
    const saved = saveRow(user, req.params.id, out.character);
    res.json({ character: out.character, gain: out.gain, rolled: out.rolled, status: statusOf(saved) });
  });

  // Send cc's copy to char-sheet: cc's keys over the sheet char-sheet has.
  r.post('/:id/push', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const sync = await syncFromSheet(req);
    if (sync.needsConfirm) return res.status(409).json({ error: `${sync.pulled[0]}.`, code: 'NEEDS_ADOPT' });
    const row = rowFor(user.campaignId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Build the character here first', code: 'NOT_BUILT' });
    const ch = JSON.parse(row.data_json);
    const auth = csAuth(req.session);
    const current = await charsheet.getCharacter(auth, req.params.id);
    const sheet = (current && current.data) || {};
    if (ch.adopted && !ch.sheetText) {
      // Adopted before cc kept the sheet's text: keep what char-sheet has now, add cc's new lines below it.
      ch.sheetText = { feats: String(sheet.feats || ''), features: String(sheet.features || '') };
    }
    const inSync = row.synced_hash === hashData(row.data_json);
    const plan = planSend(sheet, row.synced_json ? JSON.parse(row.synced_json) : null, ch, inSync, user.campaignId, req.params.id);
    if (plan.error) return res.status(409).json({ error: plan.error, code: plan.code });
    // Spells on the sheet without a link to the campaign's spell library get one (same name and book); a spell the
    // library lacks is added to it first. In a preview nothing is added or linked, only listed.
    const preview = !!(req.body && req.body.preview);
    const link = await linkSpellLibrary(auth, plan.nothing ? sheet : plan.sheet, preview, ch.classes.map((k) => k.name));
    if (link.changes.length) {
      plan.sheet = link.sheet;
      plan.changes = [...(plan.nothing ? [] : plan.changes), ...link.changes];
      plan.nothing = false;
    }
    // Preview: what would be written, nothing sent (the confirmation window shows it first).
    if (preview) return res.json({ preview: true, changes: plan.changes, nothing: !!plan.nothing, sync: syncNote(sync) });
    if (plan.nothing) return res.json({ ok: true, status: 'synced', changes: [], sync: syncNote(sync) });
    const before = await snapshot(req, 'Before sending to char-sheet');
    if (live) live.ownWrite(user.campaignId, req.params.id);
    // Only the changed keys (char-sheet's partial save): open copies of the sheet reload them over the websocket.
    await charsheet.saveCharacter(auth, req.params.id, plan.sheet, sheet);
    // A copy restored from a complete version: its pictures go back too, so the sheet is that whole moment again.
    if (plan.restored && plan.version) await restorePictures(auth, req.params.id, versions.pictures(plan.version), before);
    // Read back what char-sheet stored, for the sync fingerprint.
    const stored = await charsheet.getCharacter(auth, req.params.id).catch(() => null);
    delete ch.restoredFrom;   // the snapshot is on the sheet now; the next send is a normal one
    const json = JSON.stringify(ch);
    db.prepare('UPDATE characters SET data_json = ?, synced_hash = ?, synced_json = ?, synced_sheet_hash = ?, sent_at = ? WHERE id = ?')
      .run(json, hashData(json), json, sheetHash(stored ? stored.data : plan.sheet), new Date().toISOString(), row.id);
    res.json({ ok: true, status: 'synced', changes: plan.changes });
  });

  // Links sheet spells to char-sheet's campaign spell library (libId), by name and book (the first word of "book",
  // e.g. "XPHB p245"). Spells the library lacks are imported into it first, from cc's 5etools data. Spells that
  // already have a link, or no book, are left as they are. dryRun: only list what would happen.
  async function linkSpellLibrary(auth, sheetObj, dryRun, charClassNames) {
    let spells;
    try { spells = JSON.parse((sheetObj && sheetObj._spells) || '[]'); } catch { return { sheet: sheetObj, changes: [] }; }
    const bookOf = (s) => String(s.book || '').trim().split(/\s+/)[0].toUpperCase();
    const unlinked = spells.filter((s) => s && s.name && !s.libId && bookOf(s));
    if (!unlinked.length) return { sheet: sheetObj, changes: [] };
    const lib = await charsheet.listSpellLibrary(auth).catch(() => null);
    if (!Array.isArray(lib)) return { sheet: sheetObj, changes: [] };
    const key = (name, src) => `${String(name).trim().toLowerCase()}|${String(src || '').toUpperCase()}`;
    const byKey = new Map(lib.map((x) => [key(x.name, x.source), x]));
    const q = db.prepare("SELECT data_json FROM entities WHERE type = 'spell' AND lower(name) = lower(?) AND upper(source) = ?");
    const missing = unlinked.filter((s) => !byKey.has(key(s.name, bookOf(s))));
    const toImport = missing.map((s) => q.get(s.name, bookOf(s))).filter(Boolean).map((r) => JSON.parse(r.data_json));
    const changes = [];
    const willHave = new Set(toImport.map((o) => key(o.name, o.source)));
    if (toImport.length) {
      if (!dryRun) {
        const out = await charsheet.importSpells(auth, toImport.map(({ _classes, _classVariants, ...o }) => o)).catch(() => null); // eslint-disable-line no-unused-vars
        for (const x of (out && out.spells) || []) if (x && x.id) byKey.set(key(x.name, x.source), x);
      }
      changes.push(`added to the campaign's spell library: ${toImport.map((o) => o.name).join(', ')}`);
    }
    // Linked the way char-sheet links: the library's facts (name, book, text, casting, range…) come in; prepared,
    // notes, uses and source stay. Library rows carry the 5etools object in .data; a just-imported one uses cc's copy.
    const ccData = new Map(toImport.map((o) => [key(o.name, o.source), o]));
    const classNames = (charClassNames || []);
    const linked = [];
    const out = spells.map((s) => {
      if (!s || s.libId || !bookOf(s)) return s;
      const k = key(s.name, bookOf(s));
      const hit = byKey.get(k);
      if (hit && hit.id) {
        linked.push(s.name);
        const own = q.get(s.name, bookOf(s));
        const data = (hit.data && hit.data.name ? hit.data : null) || ccData.get(k) || (own ? JSON.parse(own.data_json) : null);
        return dryRun ? s : linkSheetSpell(s, { id: String(hit.id), data }, classNames);
      }
      if (dryRun && willHave.has(k)) linked.push(s.name);
      return s;
    });
    if (linked.length) changes.push(`linked to the spell library: ${linked.join(', ')}`);
    return { sheet: { ...sheetObj, _spells: JSON.stringify(out) }, changes };
  }

  // What a send would write: { sheet, changes } | { nothing } | { error, code }. Never recalculates values already
  // on a sheet: a sheet with stats only gets what changed since cc's copy last matched it (prev).
  // 5etools objects of cc's spells that the sheet `base` does not have yet (a Send adds them).
  function missingSpellObjects(ch, base) {
    const all = [...(ch.spells.cantrips || []), ...(ch.spells.prepared || []), ...(ch.spells.known || []), ...(ch.spells.granted || [])];
    let have = [];
    try { have = JSON.parse((base && base._spells) || '[]').filter(Boolean).map((x) => String(x.name || '').toLowerCase()); } catch { have = []; }
    return spellObjectsFor(db, all.filter((s) => !have.includes(s.name.toLowerCase())));
  }

  // For the character screen: cc's copy in the char-sheet sheet's own shape (the values a Send writes, only the keys
  // cc holds), so both tabs can be drawn the same way, and the keys that differ (marked on both tabs).
  const SHEET_ONLY = ['hpcur', 'hptemp', 'ac', '_items', 'pp2', 'gp', 'ep', 'sp', 'cp', 'notes'];
  function sheetView(ch, sheet) {
    if (!ch || ch.importedFromSheet) return { ccSheet: null, diff: [] };
    const base = sheet || {};
    const made = makeSame(base, ch, missingSpellObjects(ch, base)).sheet;
    for (const k of SHEET_ONLY) delete made[k];
    return { ccSheet: made, diff: sheet ? sheetDiff(ch, sheet).map((d) => ({ key: d.key, cc: d.cc, sheet: d.sheet })) : [] };
  }

  // A Send makes char-sheet hold exactly what cc has (makeSame): every value cc keeps is written as cc has it, so
  // afterwards the two are the same; char-sheet's own values (current HP, items, coins, notes…) stay.
  // (prev and inSync are no longer needed: kept so callers do not change.)
  function planSend(sheet, prev, ch, inSync, campaignId, csId) {
    const objsFor = (base) => missingSpellObjects(ch, base);
    // A copy restored from a backup: the whole sheet of that moment goes back, then made the same as cc's copy.
    if (ch.restoredFrom && campaignId) {
      const v = versions.get(campaignId, csId, ch.restoredFrom.versionId);
      if (v && v.complete && v.sheet_json && v.cc_json) {
        const snap = JSON.parse(v.sheet_json);
        const at = new Date(v.created_at).toISOString().slice(0, 16).replace('T', ' ');
        const { restoredFrom, ...cur } = ch; // eslint-disable-line no-unused-vars
        const out = makeSame(snap, cur, objsFor(snap));
        const what = ch.restoredFrom.what === 'file' ? `from the uploaded backup file (saved ${at} UTC)` : `as it was on ${at} UTC`;
        return {
          sheet: out.sheet,
          changes: [`the whole char-sheet sheet ${what} (HP, items, coins, spells, notes, pictures, everything)`, ...out.changes.map((x) => `then: ${x}`)],
          restored: true, version: v,
        };
      }
    }
    if (sheetHasStats(sheet)) {
      const out = makeSame(sheet, ch, objsFor(sheet));
      if (!out.changes.length) return { nothing: true, changes: [] };
      return { sheet: out.sheet, changes: out.changes };
    }
    // An empty slot: the whole character goes in (the same way, so both sides are the same afterwards).
    return { sheet: makeSame(sheet, ch, objsFor(sheet)).sheet, changes: ['the whole character (the sheet was empty)'] };
  }

  // Take the sheet from char-sheet into cc (replaces cc's copy, unsent changes included: the page warns first).
  r.post('/:id/download', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const got = await charsheet.getCharacter(csAuth(req.session), req.params.id);
    const ch = fromSheet((got && got.data) || {});
    if (!ch.name) ch.name = (got && got.name) || 'Unnamed';
    const json = JSON.stringify(ch);
    saveRow(user, req.params.id, ch, hashData(json));
    db.prepare("UPDATE characters SET synced_json = ?, synced_sheet_hash = ?, downloaded_at = ?, downloaded_how = 'button' WHERE campaign_id = ? AND charsheet_id = ?")
      .run(json, sheetHash(got && got.data), new Date().toISOString(), String(user.campaignId), String(req.params.id));
    res.json({ character: ch, status: 'synced' });
  });

  // ── Export / import / print ───────────────────────────────────────────────
  const FILE_FORMAT = 'character-creator/character';

  // One character as a file: cc's copy and the char-sheet sheet as it is now.
  r.get('/:id/export', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const row = rowFor(user.campaignId, req.params.id);
    // The whole char-sheet record (sheet and pictures) or no file at all: never half a backup.
    let got;
    try { got = await charsheet.readRecord(csAuth(req.session), req.params.id); } catch (err) { throw new BackupError(err); }
    const character = row ? JSON.parse(row.data_json) : null;
    const sheet = got.data || {};
    if (!character && !Object.keys(sheet).length && !got.media.length) return res.status(404).json({ error: 'Nothing to export yet', code: 'EMPTY' });
    const name = (character && character.name) || sheet.name || got.name || 'character';
    const file = {
      format: FILE_FORMAT, version: 1, complete: true, exportedAt: new Date().toISOString(), app: `${req.app.get('config').name} ${req.app.get('config').version}`,
      campaign: { id: user.campaignId, name: user.campaignName }, charsheetId: String(req.params.id), name, character, sheet,
      // Pictures as data URLs (portrait first-class); a picture char-sheet had lost is listed with no data.
      media: req.query.inline ? undefined : got.media.map((m) => ({ name: m.name, isPortrait: m.isPortrait, mime: m.file ? m.file.mime : m.mimeType,
        dataUrl: m.file ? `data:${m.file.mime};base64,${m.file.data.toString('base64')}` : null })),
    };
    const safe = name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'character';
    if (req.query.inline) return res.json(file); // the print page reads it this way
    res.set('Content-Disposition', `attachment; filename="${safe}-${file.exportedAt.slice(0, 10)}.json"`);
    res.type('application/json').send(JSON.stringify(file, null, 2));
  });

  // Upload a backup file into this character: preview first (nothing changes), then cc's copy becomes the file's.
  // The file's char-sheet sheet and pictures wait in Backups ("Uploaded backup file") for the next Send. No backup is
  // taken first: the page warns when unsent changes would be replaced.
  r.post('/:id/import', requireSignIn, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const f = req.body && req.body.file;
    if (!f || f.format !== FILE_FORMAT || f.version !== 1 || (typeof f.character !== 'object' && typeof f.sheet !== 'object')) {
      return res.status(400).json({ error: 'This is not a Character Creator character file.', code: 'BAD_FILE' });
    }
    const character = f.character && typeof f.character === 'object' && Array.isArray(f.character.classes) && f.character.derived ? f.character : null;
    const sheet = f.sheet && typeof f.sheet === 'object' && !Array.isArray(f.sheet) ? f.sheet : null;
    if (!character && !sheet) return res.status(400).json({ error: 'The file holds no character data.', code: 'BAD_FILE' });
    const pictures = Array.isArray(f.media) ? f.media.map((m) => {
      const hit = m && typeof m.dataUrl === 'string' && m.dataUrl.match(/^data:([\w.+-]+\/[\w.+-]+);base64,([A-Za-z0-9+/=]+)$/);
      if (!hit) return null;
      const data = Buffer.from(hit[2], 'base64');
      return { hash: crypto.createHash('sha256').update(data).digest('hex'), name: String(m.name || 'picture'), mime: hit[1], isPortrait: !!m.isPortrait, data };
    }).filter(Boolean) : null;
    const row = rowFor(user.campaignId, req.params.id);
    const now = row ? JSON.parse(row.data_json) : null;
    const got = await charsheet.getCharacter(csAuth(req.session), req.params.id).catch(() => null);
    const nowSheet = (got && got.data) || {};

    if (req.body.preview) {
      const lv = (c) => (c ? String(c.derived.level) : '–');
      const cls = (c) => (c ? c.classes.map((k) => `${k.name} ${k.level}`).join(' / ') : '–');
      const ccRows = character ? [
        { label: 'Name', before: now ? now.name : '–', after: character.name },
        { label: 'Level', before: lv(now), after: lv(character) },
        { label: 'Classes', before: cls(now), after: cls(character) },
        { label: 'Max HP', before: now ? String(now.derived.hpMax) : '–', after: String(character.derived.hpMax) },
      ] : [];
      const sheetRows = sheet ? ['name', 'class', 'level', 'hpcur', 'hpmax', 'gp'].map((k) => ({ label: k, before: String(nowSheet[k] ?? '–'), after: String(sheet[k] ?? '–') })) : [];
      return res.json({
        preview: true, name: f.name, exportedAt: f.exportedAt, fromCampaign: f.campaign && f.campaign.name,
        otherCharacter: String(f.charsheetId) !== String(req.params.id) || (f.campaign && String(f.campaign.id) !== String(user.campaignId)),
        cc: ccRows, sheet: sheetRows, unsent: !!row && statusOf(row) === 'changed',
        pictures: sheet ? (pictures ? `${pictures.length} picture(s) from the file replace the sheet's pictures when you send` : 'not in this file: the sheet keeps its pictures') : null,
      });
    }

    if (!character && !row) return res.status(400).json({ error: 'This file has no Character Creator copy and this character is not in Character Creator yet, so there is nothing to import into. Download it from char-sheet first.', code: 'NOTHING_TO_IMPORT' });
    // Only cc's copy changes. The file's sheet and pictures are kept in Backups, and the next Send to char-sheet puts
    // them on char-sheet (the same way a restored backup does).
    const ch = character ? { ...character } : JSON.parse(row.data_json);
    delete ch.restoredFrom;
    if (sheet) {
      // An older file without pictures keeps the pictures char-sheet has now.
      let media;
      if (pictures) media = pictures.map((p) => ({ name: p.name, mimeType: p.mime, isPortrait: p.isPortrait, file: { mime: p.mime, data: p.data } }));
      else {
        try { media = (await charsheet.readRecord(csAuth(req.session), req.params.id)).media; } catch (err) { throw new BackupError(err); }
      }
      const record = { name: f.name || (got && got.name) || '', data: sheet, media };
      const vid = versions.save({ campaignId: user.campaignId, charsheetId: req.params.id, reason: `Uploaded backup file (from ${String(f.exportedAt || '').slice(0, 10)})`,
        actor: user.role === 'dm' ? 'DM' : (user.characterName || 'Player'), row: { data_json: JSON.stringify(ch) }, record })
        || versions.list(user.campaignId, req.params.id)[0].id;   // the same as the version just saved
      const v = versions.get(user.campaignId, req.params.id, vid);
      ch.restoredFrom = { versionId: v.id, at: v.created_at, what: 'file' };
    }
    saveRow(user, req.params.id, ch);
    db.prepare('UPDATE characters SET synced_hash = NULL WHERE campaign_id = ? AND charsheet_id = ?').run(String(user.campaignId), String(req.params.id));
    res.json({ ok: true, imported: { cc: !!character, sheetOnSend: !!sheet } });
  });

  // ── Backups (stored as "versions"; DM only). Taken before every Send to char-sheet and by hand. ──
  r.get('/:id/versions', requireDm, (req, res) => {
    if (!guard(req, res)) return;
    res.json(versions.list(req.session.user.campaignId, req.params.id));
  });

  // Save a version now, on purpose (no change made).
  r.post('/:id/versions', requireDm, async (req, res) => {
    if (!guard(req, res)) return;
    await snapshot(req, 'Saved by hand');
    res.status(201).json(versions.list(req.session.user.campaignId, req.params.id)[0] || null);
  });

  r.get('/:id/versions/:vid', requireDm, (req, res) => {
    if (!guard(req, res)) return;
    const v = versions.get(req.session.user.campaignId, req.params.id, req.params.vid);
    if (!v) return res.status(404).json({ error: 'No such version' });
    const base = `/api/characters/${encodeURIComponent(req.params.id)}/versions/${v.id}/pictures/`;
    const character = v.cc_json ? JSON.parse(v.cc_json) : null;
    const sheet = v.sheet_json ? JSON.parse(v.sheet_json) : null;
    res.json({
      id: v.id, at: v.created_at, reason: v.reason, actor: v.actor, complete: !!v.complete, name: v.cs_name,
      character, sheet, ...sheetView(character, sheet),
      pictures: v.complete ? JSON.parse(v.media_json || '[]').map((m, i) => ({ name: m.name, isPortrait: !!m.isPortrait, missing: !!m.missing, ...(m.missing ? {} : { url: base + i }) })) : null,
    });
  });

  // A picture as a version saved it (the bytes are kept in cc).
  r.get('/:id/versions/:vid/pictures/:n', requireDm, (req, res) => {
    if (!guard(req, res)) return;
    const v = versions.get(req.session.user.campaignId, req.params.id, req.params.vid);
    const p = v ? versions.pictures(v)[Number(req.params.n)] : null;
    if (!p || !p.data) return res.status(404).json({ error: 'No such picture' });
    sendPicture(res, p.mime, p.data, 86400);
  });

  // Restore a version into cc's copy. char-sheet does not change here: for a complete version, the next Send to
  // char-sheet puts back the whole char-sheet record of that moment (sheet and pictures), plus any level ups since.
  // No backup is taken first: the page warns when unsent changes would be replaced.
  r.post('/:id/versions/:vid/restore', requireDm, async (req, res) => {
    if (!guard(req, res)) return;
    const user = req.session.user;
    const v = versions.get(user.campaignId, req.params.id, req.params.vid);
    if (!v) return res.status(404).json({ error: 'No such version' });
    if (req.body && req.body.charsheet) return res.status(400).json({ error: 'Restoring changes only Character Creator. Use Send to char-sheet afterwards to put it on char-sheet.', code: 'SEND_ONLY' });
    if (!v.cc_json) return res.status(400).json({ error: 'Character Creator had no copy of this character in that version, so there is nothing to restore here.', code: 'NO_CC_COPY' });
    const ch = JSON.parse(v.cc_json);
    // Only a complete version can put char-sheet back on Send: an Incomplete one (saved before complete backups)
    // lacks the sheet or its pictures.
    if (v.complete && v.sheet_json) ch.restoredFrom = { versionId: v.id, at: v.created_at };
    else delete ch.restoredFrom;
    saveRow(user, req.params.id, ch);
    db.prepare('UPDATE characters SET synced_hash = NULL WHERE campaign_id = ? AND charsheet_id = ?').run(String(user.campaignId), String(req.params.id));
    res.json({ ok: true, restored: { cc: true, sheetOnSend: !!ch.restoredFrom } });
  });

  r.delete('/:id/versions/:vid', requireDm, (req, res) => {
    const n = versions.remove(req.session.user.campaignId, req.params.id, req.params.vid);
    if (!n) return res.status(404).json({ error: 'No such version' });
    res.json({ ok: true });
  });

  // DM: a new empty character slot in char-sheet, for a player to claim and build.
  r.post('/slots', requireDm, async (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
    const password = typeof req.body.password === 'string' && req.body.password ? req.body.password.slice(0, 500) : undefined;
    const out = await charsheet.createCharacter(csAuth(req.session), { name: name || 'New character', password });
    res.status(201).json({ charsheetId: String(out.id), name: out.name });
  });

  return r;
}
