// Written by Irmak Hakman — 2026-12-06 17:20
// Imports one 5etools book into the database: fetches the character-building files in memory, keeps the entities
// whose source is that book, resolves _copy, and replaces the book's rows in one transaction.

import { resolveCopy } from './copy.js';

// 5etools file → { 5etools key: cc entity type }.
const FLAT_FILES = [
  ['races.json', { race: 'species', subrace: 'subspecies' }],
  ['backgrounds.json', { background: 'background' }],
  ['feats.json', { feat: 'feat' }],
  ['optionalfeatures.json', { optionalfeature: 'optionalFeature' }],
  ['items.json', { item: 'item' }],
  ['items-base.json', { baseitem: 'baseItem' }],
  ['languages.json', { language: 'language' }],
  ['skills.json', { skill: 'skill' }],
];
const CLASS_KEYS = { class: 'class', subclass: 'subclass', classFeature: 'classFeature', subclassFeature: 'subclassFeature' };

// Names repeat for class features (per class and level) and subclasses (per class), so the key adds the parent.
export function entityKey(type, e) {
  switch (type) {
    case 'subclass': return `${e.name}|${e.className}|${e.classSource}`;
    case 'classFeature': return `${e.name}|${e.className}|${e.classSource}|${e.level}`;
    case 'subclassFeature': return `${e.name}|${e.className}|${e.classSource}|${e.subclassShortName}|${e.subclassSource}|${e.level}`;
    case 'subspecies': return `${e.name || ''}|${e.raceName}|${e.raceSource}`;
    default: return e.name;
  }
}

// Collects every entity of a file group so copies can find their base (which may be in another book).
function collect(fileJson, keys, into) {
  for (const [k, type] of Object.entries(keys)) {
    for (const e of fileJson[k] || []) into.push({ type, e });
  }
}

// book.kind 'ua' = an Unearthed Arcana document: one file in the UA repository (book.file) holding every data type
// in 5etools' homebrew shape. The main repository's files are still read so its _copy bases are found.
export async function fetchBookEntities(source, code, book = {}) {
  const all = [];
  const flat = await Promise.all(FLAT_FILES.map(([file]) => source.json(file)));
  flat.forEach((json, i) => collect(json, FLAT_FILES[i][1], all));

  const classIndex = await source.json('class/index.json');
  const classFiles = await Promise.all(Object.values(classIndex).map((f) => source.json(`class/${f}`)));
  for (const json of classFiles) collect(json, CLASS_KEYS, all);

  if (book.kind === 'ua') {
    const doc = await source.ua(book.file);
    for (const [, keys] of FLAT_FILES) collect(doc, keys, all);
    collect(doc, CLASS_KEYS, all);
    // A homebrew spell names its classes itself (classes.fromClassList); cc's spells carry them as _classes.
    for (const s of doc.spell || []) {
      const cls = (s.classes && s.classes.fromClassList) || [];
      all.push({ type: 'spell', e: cls.length ? { ...s, _classes: cls, _classVariants: (s.classes && s.classes.fromClassListVariant) || [] } : s });
    }
  }

  const spellIndex = await source.json('spells/index.json');
  if (spellIndex[code]) {
    const [spells, lists] = await Promise.all([source.json(`spells/${spellIndex[code]}`), source.json('spells/sources.json').catch(() => ({}))]);
    const forBook = (lists && lists[code]) || {};
    for (const s of spells.spell || []) {
      const l = forBook[s.name];
      all.push({ type: 'spell', e: l ? { ...s, _classes: l.class || [], _classVariants: l.classVariant || [] } : s });
    }
  }

  // Lookup for _copy: same type, by name and source (subclass copies also match on class).
  const byKey = new Map();
  for (const { type, e } of all) {
    const k = `${type}|${(e.name || '').toLowerCase()}|${(e.source || '').toLowerCase()}`;
    if (!byKey.has(k)) byKey.set(k, e);
  }
  const stats = { skipped: 0, missing: 0 };
  const out = [];
  for (const { type, e } of all) {
    if (e.source !== code) continue;
    const resolved = e._copy
      ? resolveCopy(e, (name, src) => byKey.get(`${type}|${(name || '').toLowerCase()}|${(src || '').toLowerCase()}`), stats)
      : e;
    out.push({ type, key: entityKey(type, resolved), name: resolved.name || '', data: resolved });
  }
  return { entities: out, stats };
}

export function saveBook(db, book, entities, now = new Date().toISOString()) {
  const types = [...new Set(entities.map((x) => x.type))].sort();
  const upsertBook = db.prepare(`INSERT INTO books (code, name, published, data_types, imported_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET name = excluded.name, published = excluded.published, data_types = excluded.data_types, imported_at = excluded.imported_at`);
  const clear = db.prepare('DELETE FROM entities WHERE source = ?');
  const insert = db.prepare('INSERT OR REPLACE INTO entities (type, key, name, source, data_json) VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => {
    upsertBook.run(book.code, book.name, book.published || null, JSON.stringify(types), now);
    clear.run(book.code);
    for (const x of entities) insert.run(x.type, x.key, x.name, book.code, JSON.stringify(x.data));
  })();
  return { types, count: entities.length };
}
