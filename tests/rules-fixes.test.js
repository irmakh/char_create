// Written by Irmak Hakman — 2026-11-20 18:53
// Rules fixes from the review: one-third casters' spell levels, the score cap checking only raised scores, and
// Resilient making its saving throw proficient.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { maxSpellLevel } from '../server/lib/rules/levelup.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });
const W = { name: 'Wizard', source: 'XPHB' };

// A level 3 Wizard downloaded from char-sheet and confirmed, ready for its level 4 ASI or feat.
async function wizardAt3(scores) {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await importBook(request, app);
  cs.state.characters.find((c) => c.id === 'ch3').data = { name: 'Borin', class: 'Wizard', level: '3', species: 'Elf', background: 'Sage', hpmax: '20', ...scores };
  await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
  const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
  const ok = await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 3 }], scores: prop.scores, hpMax: 20, speciesVersion: 'Wood Lineage' });
  expect(ok.status).toBe(200);
  return { app, db, dm };
}

describe('rules fixes', () => {
  it('Eldritch Knight and Arcane Trickster reach 2nd-level spells at 7, 3rd at 13 and 4th at 19', () => {
    expect([3, 6, 7, 12, 13, 18, 19, 20].map((l) => maxSpellLevel('1/3', l))).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    expect(maxSpellLevel('1/3', 2)).toBe(0);
  });

  it('a score already above 20 does not block raising the others', async () => {
    const { app, dm } = await wizardAt3({ str: '22', dex: '14', con: '14', int: '16', wis: '12', cha: '10' });
    const up = await request(app).post('/api/characters/ch3/levelup').set('Cookie', dm).send({ class: W, asi: { mode: 'asi', increases: { int: 1, con: 1 } } });
    expect(up.status).toBe(200);
    expect(up.body.character.abilities.scores).toMatchObject({ str: 22, int: 17, con: 15 });
    // Raising a score above 20 is still refused.
    const { app: app2, dm: dm2 } = await wizardAt3({ str: '8', dex: '14', con: '14', int: '20', wis: '12', cha: '10' });
    const bad = await request(app2).post('/api/characters/ch3/levelup').set('Cookie', dm2).send({ class: W, asi: { mode: 'asi', increases: { int: 2 } } });
    expect(bad.status).toBe(400);
  });

  it('Resilient makes the saving throw of its ability proficient', async () => {
    const { app, dm } = await wizardAt3({ str: '8', dex: '14', con: '13', int: '16', wis: '12', cha: '10' });
    const up = await request(app).post('/api/characters/ch3/levelup').set('Cookie', dm)
      .send({ class: W, asi: { mode: 'feat', feat: { name: 'Resilient', source: 'XPHB' }, featAbility: 'con' } });
    expect(up.status).toBe(200);
    expect(up.body.character.abilities.scores.con).toBe(14);
    expect(up.body.character.saves).toContain('con');
  });
});
