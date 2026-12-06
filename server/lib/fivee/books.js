// Written by Irmak Hakman — 2026-12-06 17:20
// Which 5etools books are "2024", decided from the data on every check (no book list in cc):
// a source counts as 2024 when it was published on or after the 2024 Player's Handbook, the rule 5etools itself
// uses (Parser.isClassicSource in js/utils.js). Sources 5etools groups as "Universes Beyond" are left out
// (decided 2026-11-19); that group is read from 5etools' own js/parser.js. Unearthed Arcana playtest documents
// marked as 2024 rules join the list by the same date rule (user, 2026-12-06).

// The 2024 Player's Handbook is the anchor of the rule, found by its id or, failing that, its name.
function findThreshold(books) {
  const phb = books.find((b) => b.id === 'XPHB' || b.source === 'XPHB')
    || books.find((b) => /player'?s handbook \(2024\)/i.test(b.name || ''));
  return phb && phb.published ? phb.published.slice(0, 10) : null;
}

// Parser.SOURCES_UNIVERSES_BEYOND = new Set([Parser.SRC_WoW, ...]) with Parser.SRC_WoW = "WoW".
export function parseUniversesBeyond(parserJs) {
  const set = parserJs.match(/SOURCES_UNIVERSES_BEYOND\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  if (!set) return null;
  const out = new Set();
  for (const ref of set[1].split(',').map((s) => s.trim()).filter(Boolean)) {
    const lit = ref.match(/^["'`]([^"'`]+)["'`]$/);
    if (lit) { out.add(lit[1]); continue; }
    const name = ref.replace(/^Parser\./, '');
    const def = parserJs.match(new RegExp(`Parser\\.${name}\\s*=\\s*["'\`]([^"'\`]+)["'\`]`));
    if (def) out.add(def[1]);
  }
  return out;
}

// Unearthed Arcana (playtest) documents, from the UA repository's own indexes: index-sources (source code → file),
// index-meta (file name → { n: names, e: 1 for 2024-rules documents }) and index-timestamps (file → { p: published,
// unix seconds }). Kept: 2024-rules documents published on or after the threshold. Any failure → null (the books
// still list; the page says Unearthed Arcana could not be read).
export async function listUaDocuments(source, threshold) {
  if (!source.ua) return null;
  try {
    const [sources, meta, stamps] = await Promise.all(['sources', 'meta', 'timestamps'].map((n) => source.ua(`_generated/index-${n}.json`)));
    const out = [];
    for (const [code, file] of Object.entries(sources || {})) {
      const m = meta[file.split('/').pop()] || meta[file] || {};
      const p = (stamps[file] || {}).p;
      if (m.e !== 1 || !p) continue;
      const published = new Date(p * 1000).toISOString().slice(0, 10);
      if (published < threshold) continue;
      out.push({ code, name: (m.n && m.n[0]) || code, published, group: 'Unearthed Arcana', kind: 'ua', file });
    }
    return out;
  } catch {
    return null;
  }
}

export async function list2024Books(source) {
  const [books, adventures, parserJs] = await Promise.all([
    source.json('books.json'),
    source.json('adventures.json'),
    source.repoText('js/parser.js').catch(() => ''),
  ]);
  const all = [
    ...(books.book || []).map((b) => ({ ...b, kind: 'book' })),
    ...(adventures.adventure || []).map((b) => ({ ...b, kind: 'adventure' })),
  ];
  const threshold = findThreshold(all);
  if (!threshold) throw Object.assign(new Error('The 2024 Player\u2019s Handbook was not found in 5etools books.json'), { status: 502, expose: true });
  const ub = parseUniversesBeyond(parserJs) || new Set();
  const list = all
    .filter((b) => b.published && b.published.slice(0, 10) >= threshold)
    .filter((b) => !ub.has(b.source || b.id))
    .map((b) => ({ code: b.source || b.id, name: b.name, published: b.published.slice(0, 10), group: b.group || '', kind: b.kind }));
  const ua = await listUaDocuments(source, threshold);
  if (ua) list.push(...ua);
  const seen = new Set();
  return {
    threshold,
    excluded: [...ub].sort(),
    universesBeyondKnown: !!parserJs && ub.size > 0,
    uaKnown: !!ua,
    books: list.filter((b) => (seen.has(b.code) ? false : seen.add(b.code))).sort((a, b) => a.published.localeCompare(b.published) || a.code.localeCompare(b.code)),
  };
}
