// Written by Irmak Hakman — 2026-12-06 17:20
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { list2024Books, parseUniversesBeyond } from '../server/lib/fivee/books.js';
import { resolveCopy, applyMods } from '../server/lib/fivee/copy.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

describe('2024 book list', () => {
  it('keeps sources published on or after the 2024 PHB and drops Universes Beyond', async () => {
    const out = await list2024Books(fakeFivee());
    expect(out.threshold).toBe('2024-09-17');
    expect(out.books.map((b) => b.code)).toEqual(['XPHB', 'NA', 'NSB', 'XUATEST']);
    expect(out.excluded).toEqual(['XO']);
  });

  it('reads the Universes Beyond set from parser.js, literal or by constant', () => {
    expect([...parseUniversesBeyond('Parser.SRC_A = "A"; Parser.SOURCES_UNIVERSES_BEYOND = new Set([Parser.SRC_A, "B"]);')]).toEqual(['A', 'B']);
    expect(parseUniversesBeyond('nothing here')).toBeNull();
  });
});

describe('_copy resolution', () => {
  it('copies the base, lays own fields over it and applies _mod', () => {
    const base = { name: 'Elf', source: 'XPHB', speed: 30, entries: ['A'], srd52: true };
    const copy = { name: 'Treefolk', source: 'NSB', _copy: { name: 'Elf', source: 'XPHB', _mod: { entries: { mode: 'appendArr', items: 'B' } } } };
    const out = resolveCopy(copy, () => base);
    expect(out).toEqual({ name: 'Treefolk', source: 'NSB', speed: 30, entries: ['A', 'B'] });
  });

  it('supports replaceTxt, insertArr, removeArr and counts unknown modes', () => {
    const stats = { skipped: 0 };
    const o = applyMods({ entries: ['the elf', { name: 'X' }, { name: 'Y' }] }, {
      entries: [{ mode: 'replaceTxt', replace: 'elf', with: 'tree' }, { mode: 'removeArr', names: 'X' }, { mode: 'insertArr', index: 0, items: 'first' }, { mode: 'mystery' }],
    }, stats);
    expect(o.entries).toEqual(['first', 'the tree', { name: 'Y' }]);
    expect(stats.skipped).toBe(1);
  });
});

describe('book import', () => {
  it('imports a book: its own entities only, copies resolved, class features kept apart by level', async () => {
    const fivee = fakeFivee();
    const { app, db } = makeApp({ charsheetUrl: cs.url, fivee });
    const cookie = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    const res = await request(app).post('/api/books/XPHB/import').set('Cookie', cookie);
    expect(res.status).toBe(200);
    const rows = db.prepare('SELECT type, key FROM entities WHERE source = ? ORDER BY type, key').all('XPHB');
    expect(rows.filter((r) => r.type === 'classFeature' && r.key.startsWith('Ability')).map((r) => r.key)).toEqual([
      'Ability Score Improvement|Wizard|XPHB|4', 'Ability Score Improvement|Wizard|XPHB|8',
    ]);
    expect(rows.map((r) => r.type)).not.toContain('subspecies');
    expect(rows.filter((r) => r.type === 'subclass').map((r) => r.key)).toEqual(['Eldritch Knight|Fighter|XPHB', 'Evoker|Wizard|XPHB', 'Life Domain|Cleric|XPHB']); // 'Old School' (PHB) is not imported
    const spell = JSON.parse(db.prepare("SELECT data_json FROM entities WHERE type='spell' AND name='Magic Missile'").get().data_json);
    expect(spell._classes).toEqual([{ name: 'Wizard', source: 'XPHB' }]);

    const nsb = await request(app).post('/api/books/NSB/import').set('Cookie', cookie);
    expect(nsb.body.count).toBe(1);
    const tree = JSON.parse(db.prepare("SELECT data_json FROM entities WHERE name='Treefolk'").get().data_json);
    expect(tree.speed).toBe(30);

    const list = await request(app).get('/api/books').set('Cookie', cookie);
    expect(list.body.map((b) => b.code)).toEqual(['XPHB', 'NSB']);
  });

  it('refuses books that are not 2024 or are Universes Beyond', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const cookie = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    expect((await request(app).post('/api/books/PHB/import').set('Cookie', cookie)).status).toBe(404);
    expect((await request(app).post('/api/books/XO/import').set('Cookie', cookie)).status).toBe(404);
  });

  it('re-import replaces, remove deletes the book and its entities', async () => {
    const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const cookie = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    await request(app).post('/api/books/XPHB/import').set('Cookie', cookie);
    const n = db.prepare('SELECT COUNT(*) n FROM entities').get().n;
    await request(app).post('/api/books/XPHB/import').set('Cookie', cookie);
    expect(db.prepare('SELECT COUNT(*) n FROM entities').get().n).toBe(n);
    // A campaign that allowed only this book keeps valid settings after it is deleted.
    const dm = await signIn(request, app);
    expect((await request(app).put('/api/settings').set('Cookie', dm).send({ hpMethod: 'average', abilityMethods: { standardArray: true, pointBuy: true, rolled: false }, multiclass: true, feats: true, allowedBooks: ['XPHB'] })).status).toBe(200);
    await request(app).delete('/api/books/XPHB').set('Cookie', cookie);
    expect((await request(app).get('/api/settings').set('Cookie', dm)).body.settings.allowedBooks).toEqual([]);
    expect((await request(app).put('/api/settings').set('Cookie', dm).send({ hpMethod: 'roll', abilityMethods: { standardArray: true, pointBuy: true, rolled: false }, multiclass: true, feats: true, allowedBooks: [] })).status).toBe(200);
    expect(db.prepare('SELECT COUNT(*) n FROM entities').get().n).toBe(0);
  });

  it('books are the DM’s: players can neither import nor list them', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    // Books are shared by every campaign: a DM may look, only the admin imports or deletes.
    const dm = await signIn(request, app);
    expect((await request(app).post('/api/books/XPHB/import').set('Cookie', dm)).status).toBe(403);
    expect((await request(app).delete('/api/books/XPHB').set('Cookie', dm)).status).toBe(403);
    expect((await request(app).get('/api/books').set('Cookie', dm)).status).toBe(200);
    const cookie = await signIn(request, app, { type: 'character', characterId: 'ch1', password: 'pw1' });
    expect((await request(app).post('/api/books/XPHB/import').set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).get('/api/books').set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).get('/api/books/available').set('Cookie', cookie)).status).toBe(403);
  });

  it('shows the available list with import state', async () => {
    const { app } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const cookie = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    await request(app).post('/api/books/XPHB/import').set('Cookie', cookie);
    const res = await request(app).get('/api/books/available').set('Cookie', cookie);
    expect(res.body.books.map((b) => [b.code, b.imported])).toEqual([['XPHB', true], ['NA', false], ['NSB', false], ['XUATEST', false]]);
  });
});

describe('Unearthed Arcana', () => {
  it('lists 2024-rules playtest documents published since the 2024 PHB; books still list when UA cannot be read', async () => {
    const out = await list2024Books(fakeFivee());
    const ua = out.books.filter((b) => b.kind === 'ua');
    expect(ua.map((b) => [b.code, b.name, b.published])).toEqual([['XUATEST', 'UA Test: Dark Options', '2026-06-18']]); // not XUAOLD (too old) or XUA14 (2014 rules)
    expect(out.uaKnown).toBe(true);
    const f = fakeFivee();
    f.ua = async () => { throw new Error('down'); };
    const down = await list2024Books(f);
    expect(down.uaKnown).toBe(false);
    expect(down.books.map((b) => b.code)).toEqual(['XPHB', 'NA', 'NSB']);
  });

  it('imports a document: subclasses, features, feats (copies from books resolved) and spells with their classes', async () => {
    const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
    const cookie = await signIn(request, app, { type: 'admin', password: 'adminpw' });
    const res = await request(app).post('/api/books/XUATEST/import').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('UA Test: Dark Options');
    const rows = db.prepare("SELECT type, key FROM entities WHERE source = 'XUATEST' ORDER BY type, key").all();
    expect(rows).toEqual([
      { type: 'feat', key: 'Alert Plus' }, { type: 'feat', key: 'Gloom Touched' },
      { type: 'spell', key: 'Night Lance' },
      { type: 'subclass', key: 'Shadow Tradition|Wizard|XPHB' },
      { type: 'subclassFeature', key: 'Shadow Step|Wizard|XPHB|Shadow|XUATEST|3' },
    ]);
    expect(JSON.parse(db.prepare("SELECT data_json FROM entities WHERE name='Alert Plus'").get().data_json).category).toBe('O');
    expect(JSON.parse(db.prepare("SELECT data_json FROM entities WHERE name='Night Lance'").get().data_json)._classes).toEqual([{ name: 'Wizard', source: 'XPHB' }]);
    expect((await request(app).get('/api/books').set('Cookie', cookie)).body.find((b) => b.code === 'XUATEST').published).toBe('2026-06-18');
  });
});
