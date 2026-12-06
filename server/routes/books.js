// Written by Irmak Hakman — 2026-12-06 17:20
// Books: what is imported (a campaign's DM may look), the 2024 books 5etools has now, and import / remove (admin only).

import { asyncRouter } from '../lib/router.js';
import { requireDm, requireAdmin } from '../lib/sessions.js';
import { list2024Books } from '../lib/fivee/books.js';
import { fetchBookEntities, saveBook } from '../lib/fivee/importer.js';

export function bookRoutes({ db, fivee }) {
  const r = asyncRouter();
  const imported = db.prepare(`SELECT b.code, b.name, b.published, b.data_types, b.imported_at,
    (SELECT COUNT(*) FROM entities e WHERE e.source = b.code) AS entity_count FROM books b ORDER BY b.published, b.code`);
  let busy = null;
  let lastCheck = null;

  const shape = (b) => ({ code: b.code, name: b.name, published: b.published, types: JSON.parse(b.data_types), entityCount: b.entity_count, importedAt: b.imported_at });

  r.get('/', requireDm, (req, res) => res.json(imported.all().map(shape)));

  r.get('/available', requireDm, async (req, res) => {
    const out = await list2024Books(fivee);
    lastCheck = { at: new Date().toISOString(), ...out };
    const have = new Map(imported.all().map((b) => [b.code, b]));
    res.json({
      checkedAt: lastCheck.at,
      threshold: out.threshold,
      excluded: out.excluded,
      universesBeyondKnown: out.universesBeyondKnown,
      uaKnown: out.uaKnown,
      books: out.books.map((b) => ({ ...b, imported: have.has(b.code), importedAt: have.get(b.code)?.imported_at || null })),
      importing: busy,
    });
  });

  r.post('/:code/import', requireAdmin, async (req, res) => {
    if (busy) return res.status(409).json({ error: `Already importing ${busy}`, code: 'BUSY' });
    const code = String(req.params.code);
    busy = code;
    try {
      const list = await list2024Books(fivee);
      const book = list.books.find((b) => b.code === code);
      if (!book) return res.status(404).json({ error: `${code} is not a 2024 book in 5etools`, code: 'NOT_2024' });
      const { entities, stats } = await fetchBookEntities(fivee, code, book);
      const saved = saveBook(db, book, entities);
      res.json({ code, name: book.name, ...saved, unresolvedCopies: stats.missing, skippedMods: stats.skipped });
    } finally {
      busy = null;
    }
  });

  // A book is shared by every campaign: only the admin imports or deletes one. A deleted book also leaves every
  // campaign's allowed-books list, so those settings stay valid (and can be saved again).
  r.delete('/:code', requireAdmin, (req, res) => {
    const code = String(req.params.code);
    const out = db.transaction(() => {
      const del = db.prepare('DELETE FROM books WHERE code = ?').run(code);
      if (del.changes) {
        for (const row of db.prepare('SELECT campaign_id, settings_json FROM campaign_settings').all()) {
          const s = JSON.parse(row.settings_json || '{}');
          if (Array.isArray(s.allowedBooks) && s.allowedBooks.includes(code)) {
            s.allowedBooks = s.allowedBooks.filter((c) => c !== code);
            db.prepare('UPDATE campaign_settings SET settings_json = ? WHERE campaign_id = ?').run(JSON.stringify(s), row.campaign_id);
          }
        }
      }
      return del;
    })();
    if (!out.changes) return res.status(404).json({ error: 'Not imported' });
    res.json({ ok: true });
  });

  return r;
}
