// Written by Irmak Hakman — 2026-11-20 05:00
// Sending links sheet spells to char-sheet's campaign spell library (libId), adding missing ones to it first.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });
beforeEach(() => {
  cs.state.characters.find((c) => c.id === 'ch1').data = {};
  cs.state.spellLib = [{ id: 'lib-mm', name: 'Magic Missile', source: 'XPHB', level: 1 }];
  cs.state.spellImports = 0;
});

const draft = {
  class: { name: 'Wizard', source: 'XPHB' }, background: { name: 'Sage', source: 'XPHB' },
  species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage', speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
  skills: ['Investigation', 'Insight'], equipment: 'A', name: 'Arwil',
  spells: { cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }], prepared: [{ name: 'Magic Missile', source: 'XPHB' }] },
};
const sheet = () => cs.state.characters.find((c) => c.id === 'ch1').data;
const spells = () => JSON.parse(sheet()._spells || '[]');

async function setup() {
  const { app } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await request(app).post('/api/books/XPHB/import').set('Cookie', dm);
  await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  return { app, dm };
}

describe('spell library links on send', () => {
  it('the preview lists links and library additions, and changes nothing', async () => {
    const { app, dm } = await setup();
    const pv = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(pv.body.changes).toEqual(expect.arrayContaining([
      "added to the campaign's spell library: Fire Bolt",
      'linked to the spell library: Fire Bolt, Magic Missile',
    ]));
    expect(cs.state.spellImports).toBe(0);
    expect(sheet()).toEqual({});
  });

  it('links spells to the library by name and book, importing the missing one first', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const bySpell = Object.fromEntries(spells().map((s) => [s.name, s]));
    expect(bySpell['Magic Missile'].libId).toBe('lib-mm');
    expect(bySpell['Fire Bolt'].libId).toMatch(/^lib-/);
    expect(cs.state.spellLib.map((x) => x.name)).toContain('Fire Bolt');
    expect(bySpell['Magic Missile'].book).toMatch(/^XPHB/);
  });

  it('links earlier unlinked spells on the sheet too, and leaves linked ones and book-less ones alone', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    // Make an unlinked spell (as an earlier version wrote it), a linked one, and a player-typed one without a book.
    const list = spells().map((s) => (s.name === 'Magic Missile' ? { ...s, libId: '' } : s));
    list.push({ name: 'Mystery Spell', level: 1 }, { name: 'Shield', level: 1, book: 'XPHB', libId: 'kept-id' });
    sheet()._spells = JSON.stringify(list);
    await request(app).get('/api/characters').set('Cookie', dm); // sync the edit in
    const pv = await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(pv.body.changes).toEqual(['linked to the spell library: Magic Missile']);
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const by = Object.fromEntries(spells().map((s) => [s.name, s]));
    expect(by['Magic Missile'].libId).toBe('lib-mm');
    expect(by.Shield.libId).toBe('kept-id');
    expect(by['Mystery Spell'].libId).toBeUndefined();
  });
});
