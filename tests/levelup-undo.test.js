// Written by Irmak Hakman — 2026-11-21 16:20
// Level up: every choice is mandatory (new spells too, unless the list runs out), and the last level up can be
// undone while it is not sent to char-sheet.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const draft = {
  class: { name: 'Wizard', source: 'XPHB' }, background: { name: 'Sage', source: 'XPHB' },
  species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage', speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
  skills: ['Investigation', 'Insight'], equipment: 'A', spells: { cantrips: [], prepared: [] }, name: 'Arwil',
};
const W = { name: 'Wizard', source: 'XPHB' };
const SHIELD = { name: 'Shield', source: 'XPHB' };
const MM = { name: 'Magic Missile', source: 'XPHB' };

async function setup() {
  cs.state.characters.find((c) => c.id === 'ch1').data = {};
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee(), autoSpells: false });
  const dm = await signIn(request, app);
  await importBook(request, app);
  const b = await request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft });
  if (b.status !== 200) throw new Error(JSON.stringify(b.body));
  const up = (choice) => request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send(choice);
  const undo = (body = {}) => request(app).post('/api/characters/ch1/levelup/undo').set('Cookie', dm).send(body);
  const view = async () => (await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body;
  return { app, db, dm, up, undo, view };
}

describe('every level-up choice is mandatory', () => {
  it('refuses a level up with new spells left unchosen, preview included', async () => {
    const { up } = await setup();
    for (const preview of [true, false]) {
      const res = await up({ class: W, preview });
      expect(res.status).toBe(400);
      expect(res.body.errors).toContain('Choose 1 new spell (0 chosen).');
    }
    expect((await up({ class: W, spells: { prepared: [SHIELD, MM] } })).body.errors).toContain('Choose at most 1 new spells.');
    expect((await up({ class: W, spells: { prepared: [SHIELD] } })).status).toBe(200);
  });

  it('asks only for what is left when the list has fewer spells than the level gives', async () => {
    const { up } = await setup();
    await up({ class: W, spells: { prepared: [SHIELD] } });
    await up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' }, spells: { prepared: [MM] } });
    // Level 4: a cantrip and a spell to choose (only Misty Step is left of the level 1–2 Wizard spells).
    const o = (await up({ class: W, asi: { mode: 'asi', increases: { int: 2 } }, preview: true }));
    expect(o.body.errors || []).toContain('Choose 1 new spell (0 chosen).');
    const ok = await up({ class: W, asi: { mode: 'asi', increases: { int: 2 } }, spells: { cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }], prepared: [{ name: 'Misty Step', source: 'XPHB' }] } });
    expect(ok.body.errors).toBe(undefined);
    expect(ok.status).toBe(200);
    // Level 5: nothing left on the list, so nothing is asked.
    const five = await up({ class: W, preview: true });
    expect(five.body.errors).toBe(undefined);
    expect(five.status).toBe(200);
  });
});

describe('undo a level up', () => {
  it('puts cc’s copy back as it was, "in sync" included, and can go back level by level', async () => {
    const { app, dm, up, undo, view } = await setup();
    await request(app).post('/api/characters/ch1/push').set('Cookie', dm);
    const before = await view();
    expect(before.status).toBe('synced');
    expect(before.undo).toBe(null);

    const two = await up({ class: W, spells: { prepared: [SHIELD] } });
    expect(two.body.undo).toMatchObject({ level: 2, toLevel: 1, className: 'Wizard' });
    await up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' }, spells: { prepared: [MM] } });
    const v3 = await view();
    expect(v3.character.derived.level).toBe(3);
    expect(v3.undo).toMatchObject({ level: 3, toLevel: 2 });

    expect((await undo({ level: 2 })).status).toBe(409);   // the page saw another level up
    const u3 = await undo({ level: 3 });
    expect(u3.status).toBe(200);
    expect(u3.body.character.derived.level).toBe(2);
    expect(u3.body.character.classes[0].subclass).toBe(null);
    expect(u3.body.undo).toMatchObject({ level: 2, toLevel: 1 });
    const u2 = await undo();
    expect(u2.body.character).toEqual(before.character);
    expect(u2.body.status).toBe('synced');
    expect((await view()).undo).toBe(null);
    expect((await undo()).body.code).toBe('NO_UNDO');
  });

  it('is not offered once the level up is sent to char-sheet', async () => {
    const { app, dm, up, undo, view } = await setup();
    await up({ class: W, spells: { prepared: [SHIELD] } });
    expect((await view()).undo).toMatchObject({ level: 2 });
    expect((await request(app).post('/api/characters/ch1/push').set('Cookie', dm)).status).toBe(200);
    expect((await view()).undo).toBe(null);
    const res = await undo();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NO_UNDO');
    expect((await view()).character.derived.level).toBe(2);
  });
});
