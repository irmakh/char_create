// Written by Irmak Hakman — 2026-11-19 17:35
// Books: what is imported (any signed-in user), the 2024 books 5etools has now, and import / remove (campaign DM).

import { asyncRouter } from '../lib/router.js';
import { requireSignIn, requireDm } from '../lib/sessions.js';
import { list2024Books } from '../lib/fivee/books.js';
import { fetchBookEntities, saveBook } from '../lib/fivee/importer.js';

export function bookRoutes({ db, fivee }) {
  const r = asyncRouter();
  const imported = db.prepare(`SELECT b.code, b.name, b.published, b.data_types, b.imported_at,
    (SELECT COUNT(*) FROM entities e WHERE e.source = b.code) AS entity_count FROM books b ORDER BY b.published, b.code`);
  let busy = null;
  let lastCheck = null;

  const shape = (b) => ({ code: b.code, name: b.name, published: b.published, types: JSON.parse(b.data_types), entityCount: b.entity_count, importedAt: b.imported_at });

  r.get('/', requireSignIn, (req, res) => res.json(imported.all().map(shape)));

  r.get('/available', requireDm, async (req, res) => {
    const out = await list2024Books(fivee);
    lastCheck = { at: new Date().toISOString(), ...out };
    const have = new Map(imported.all().map((b) => [b.code, b]));
    res.json({
      checkedAt: lastCheck.at,
      threshold: out.threshold,
      excluded: out.excluded,
      universesBeyondKnown: out.universesBeyondKnown,
      books: out.books.map((b) => ({ ...b, imported: have.has(b.code), importedAt: have.get(b.code)?.imported_at || null })),
      importing: busy,
    });
  });

  r.post('/:code/import', requireDm, async (req, res) => {
    if (busy) return res.status(409).json({ error: `Already importing ${busy}`, code: 'BUSY' });
    const code = String(req.params.code);
    busy = code;
    try {
      const list = await list2024Books(fivee);
      const book = list.books.find((b) => b.code === code);
      if (!book) return res.status(404).json({ error: `${code} is not a 2024 book in 5etools`, code: 'NOT_2024' });
      const { entities, stats } = await fetchBookEntities(fivee, code);
      const saved = saveBook(db, book, entities);
      res.json({ code, name: book.name, ...saved, unresolvedCopies: stats.missing, skippedMods: stats.skipped });
    } finally {
      busy = null;
    }
  });

  r.delete('/:code', requireDm, (req, res) => {
    const out = db.prepare('DELETE FROM books WHERE code = ?').run(String(req.params.code));
    if (!out.changes) return res.status(404).json({ error: 'Not imported' });
    res.json({ ok: true });
  });

  return r;
}
