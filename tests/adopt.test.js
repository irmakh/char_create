// Written by Irmak Hakman — 2026-11-20 18:53
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { parseClasses } from '../server/lib/rules/adopt.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const BORIN = { name: 'Borin', class: 'Wizard', subclass: 'Evoker', level: '5', species: 'Elf (Wood Lineage)', background: 'Lamplighter', str: '8', dex: '14', con: '14', int: '18', wis: '12', cha: '10', hpmax: '32', feats: 'Alert (Background: Sage)\nMystery Feat', features: 'My own notes', 'sk-prof-2': true, 'sk-exp-2': true, 'prof-armor': 'Light' };
beforeEach(() => { cs.state.characters.find((c) => c.id === 'ch3').data = { ...BORIN }; });

async function setup() {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await importBook(request, app);
  return { app, db, dm };
}

describe('feat names from the sheet', () => {
  it('takes the name and skips description lines', async () => {
    const { featLines } = await import('../server/lib/rules/adopt.js');
    expect(featLines('Alert (Background: Sage)\n• Tough: +2 HP per level\nYou can see in the dark up to 60 feet.\nMagic Initiate; Wizard').map((x) => x.name))
      .toEqual(['Alert', 'Tough', '', 'Magic Initiate; Wizard']);
    expect(featLines('Alert, Lucky').map((x) => x.name)).toEqual(['Alert', 'Lucky']);
  });

  it('reads blocks between dashed lines: first line is the name, the rest its explanation', async () => {
    const { featLines } = await import('../server/lib/rules/adopt.js');
    const text = 'Alert\nYou gain +PB to initiative.\nYou can swap initiative.\n-------\nStorm Born\nYou resist lightning: long explanation, with commas: and colons.\n-------\n';
    expect(featLines(text)).toEqual([
      { line: 'Alert', name: 'Alert', description: 'You gain +PB to initiative.\nYou can swap initiative.' },
      { line: 'Storm Born', name: 'Storm Born', description: 'You resist lightning: long explanation, with commas: and colons.' },
    ]);
  });
});

describe('sheet parsing', () => {
  it('reads single and multiclass class text', () => {
    expect(parseClasses('Wizard', 5)).toEqual([{ name: 'Wizard', level: 5 }]);
    expect(parseClasses('Rogue 3 / Ranger 2', 5)).toEqual([{ name: 'Rogue', level: 3 }, { name: 'Ranger', level: 2 }]);
  });
});

describe('a char-sheet character with stats', () => {
  it('the confirm screen has the species lineage (the sheet’s preselected) and the speed', async () => {
    const { app, dm } = await setup();
    cs.state.characters.find((c) => c.id === 'ch3').data = { ...BORIN, species: 'Elf (Wood)' };   // the sheet's own wording, no speed
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    expect(prop.species).toMatchObject({ sheet: 'Elf (Wood)', versions: ['Wood Lineage', 'High Lineage'], version: 'Wood Lineage', speed: 35, baseSpeed: 30 });
    const base = { classes: [{ name: 'Wizard', source: 'XPHB', level: 5, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 32 };
    // No lineage: refused, nothing changes.
    const bad = await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ ...base, speciesVersion: '' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors).toContain('Choose the Elf option (lineage).');
    // The preselected lineage keeps the sheet's wording; the speed is the lineage's.
    const ok = await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ ...base, speciesVersion: 'Wood Lineage', speed: 35 });
    expect(ok.status).toBe(200);
    const v = (await request(app).get('/api/characters/ch3/view').set('Cookie', dm)).body;
    expect(v.character.species).toMatchObject({ name: 'Elf', version: 'Wood' });
    expect(v.character.derived.speed).toBe(35);
  });

  it('another lineage chosen on the confirm screen replaces the sheet’s', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    const ok = await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 5, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 32, speciesVersion: 'High Lineage', speed: 30 });
    expect(ok.status).toBe(200);
    const v = (await request(app).get('/api/characters/ch3/view').set('Cookie', dm)).body;
    expect(v.character.species.version).toBe('High Lineage');
    expect(v.character.derived.speed).toBe(30);
  });

  it('cannot be built over: the list offers download, the server refuses a build', async () => {
    const { app, dm } = await setup();
    const list = await request(app).get('/api/characters').set('Cookie', dm);
    expect(list.body.find((c) => c.charsheetId === 'ch3').status).toBe('charsheet-only');
    const res = await request(app).put('/api/characters/ch3/build').set('Cookie', dm).send({ draft: {} });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EXISTS_IN_CHARSHEET');
  });

  it('is downloaded, confirmed once, then levelled up; unknown feat/background become homemade drafts', async () => {
    const { app, db, dm } = await setup();
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const lu = await request(app).get('/api/characters/ch3/levelup').set('Cookie', dm);
    expect(lu.body.code).toBe('NEEDS_ADOPT');

    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    expect(prop.classes[0]).toMatchObject({ sheetName: 'Wizard', level: 5, match: { name: 'Wizard', source: 'XPHB' }, subclass: { name: 'Evoker' } });
    expect(prop.species.match).toEqual({ name: 'Elf', source: 'XPHB' });
    expect(prop.background.match).toBeNull();
    expect(prop.feats.map((f) => [f.name, !!f.match])).toEqual([['Alert', true], ['Mystery Feat', false]]);
    expect(prop.subclassesByClass['Wizard|XPHB'].map((s) => s.name)).toEqual(['Evoker']);

    // Only what is ticked is added, under the name given (the feat renamed here).
    const ok = await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({
      classes: [{ name: 'Wizard', source: 'XPHB', level: 5, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 32,
      addHomebrew: { feats: [{ line: 'Mystery Feat', name: 'Mystery Gift' }], background: { name: 'Lamplighter' } },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.created).toEqual({ feats: ['Mystery Gift'], backgrounds: ['Lamplighter'] });
    const drafts = db.prepare('SELECT kind, name, shown, data_json FROM homebrew ORDER BY kind').all();
    expect(drafts.map((d) => [d.kind, d.name, d.shown, JSON.parse(d.data_json).needsDetails])).toEqual([['background', 'Lamplighter', 0, true], ['feat', 'Mystery Gift', 0, true]]);

    // Players do not see the drafts.
    const player = await signIn(request, app, { type: 'character', characterId: 'ch3', password: 'pw3' });
    expect((await request(app).get('/api/homebrew').set('Cookie', player)).body).toEqual([]);

    // Level 6 now works, and building over it is refused.
    const opts = (await request(app).get('/api/characters/ch3/levelup').set('Cookie', dm)).body;
    expect(opts.newTotal).toBe(6);
    const rebuild = await request(app).put('/api/characters/ch3/build').set('Cookie', dm).send({ draft: {} });
    expect(rebuild.status).toBe(409);
    expect(['LEVELED', 'FROM_SHEET']).toContain(rebuild.body.code);
  });

  it('block-format feats: a ticked homemade feat gets its explanation as Benefits; a level-up feat is added as a new block', async () => {
    const { app, db, dm } = await setup();
    const feats = 'Alert\nInitiative bonus.\n-------\nStorm Born\nYou resist lightning.';
    cs.state.characters.find((c) => c.id === 'ch3').data = { ...BORIN, level: '3', feats };
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    expect(prop.feats.map((f) => [f.name, !!f.match, f.description])).toEqual([['Alert', true, 'Initiative bonus.'], ['Storm Born', false, 'You resist lightning.']]);
    const downloaded = (await request(app).get('/api/characters/ch3').set('Cookie', dm)).body.character;
    expect(downloaded.feats.map((f) => f.name)).toEqual(['Alert', 'Storm Born']); // explanation lines are not feats
    await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({
      classes: [{ name: 'Wizard', source: 'XPHB', level: 3, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 18,
      addHomebrew: { feats: [{ line: 'Storm Born', name: 'Storm Born' }] },
    });
    expect(JSON.parse(db.prepare("SELECT data_json FROM homebrew WHERE name = 'Storm Born'").get().data_json).benefits).toBe('You resist lightning.');
    await request(app).post('/api/characters/ch3/levelup').set('Cookie', dm).send({ class: { name: 'Wizard', source: 'XPHB' }, asi: { mode: 'asi', increases: { int: 2 } } });
    await request(app).post('/api/characters/ch3/push').set('Cookie', dm);
    // The user's format: a name line, its note as a dashed section.
    expect(cs.state.characters.find((c) => c.id === 'ch3').data.feats).toBe(`${feats}\nAbility Score Improvement\n-----------\nLevel 4\n-----------`);
  });

  it('adds nothing to Homemade when nothing is ticked', async () => {
    const { app, db, dm } = await setup();
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    const ok = await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 5, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 32 });
    expect(ok.body.created).toEqual({ feats: [], backgrounds: [] });
    expect(db.prepare('SELECT COUNT(*) n FROM homebrew').get().n).toBe(0);
    expect(ok.body.character.feats.find((f) => f.name === 'Mystery Feat')).toMatchObject({ notFound: true });
  });

  it('a send after level up makes char-sheet the same as cc: cc’s values written exactly, current HP kept', async () => {
    const { app, dm } = await setup();
    cs.state.characters.find((c) => c.id === 'ch3').data = { ...BORIN, level: '3', int: '17', 'sk-2': '+6', speed: '35', hpmax: '20', hpcur: '7', hd: '3d6' };
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 3, subclass: prop.classes[0].subclass }], scores: { ...prop.scores, int: 16 }, hpMax: 18 });
    const up = await request(app).post('/api/characters/ch3/levelup').set('Cookie', dm).send({ class: { name: 'Wizard', source: 'XPHB' }, asi: { mode: 'asi', increases: { int: 2 } } });
    expect(up.status).toBe(200);
    const push = await request(app).post('/api/characters/ch3/push').set('Cookie', dm);
    const sheet = cs.state.characters.find((c) => c.id === 'ch3').data;
    expect(sheet.int).toBe('18');          // cc's 16 + 2, written exactly (the sheet had 17)
    expect(sheet.hpmax).toBe('24');        // cc's 18 + 6 (the sheet had 20)
    expect(sheet.hpcur).toBe('7');         // current HP is char-sheet's own: untouched
    expect(sheet['sk-2']).toBe('+7');      // Arcana with expertise: +4 + 2×2, and the sheet's own −1 kept as a bonus
    expect(sheet.hd).toBe('4d6');
    expect(sheet.feats.split('\n').at(-1)).toBe('Ability Score Improvement (Level 4)');
    expect(push.body.changes.join(' ')).toMatch(/Level: 3 → 4/);
    // Afterwards the two are the same.
    const card = (await request(app).get('/api/characters').set('Cookie', dm)).body.find((c) => c.charsheetId === 'ch3');
    expect(card).toMatchObject({ status: 'synced', differences: 0 });
  });

  it('sends even without a record of the last match: char-sheet simply becomes the same as cc', async () => {
    const { app, db, dm } = await setup();
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 5, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 32 });
    db.prepare('UPDATE characters SET synced_json = NULL, synced_hash = NULL').run();
    const res = await request(app).post('/api/characters/ch3/push').set('Cookie', dm);
    expect(res.status).toBe(200);
    expect(cs.state.characters.find((c) => c.id === 'ch3').data).toMatchObject({ level: '5', hpmax: '32' });
  });

  it('level up + send keeps each spell’s prepared box and notes; only new spells are added', async () => {
    const { app, dm } = await setup();
    const sheetSpells = [
      { name: 'Magic Missile', level: 1, book: 'XPHB', prepared: true, notes: 'favourite' },
      { name: 'Shield', level: 1, book: 'XPHB', prepared: false, uses: 1 },
      { name: 'Fire Bolt', level: 0, book: 'XPHB', prepared: false },
    ];
    cs.state.characters.find((c) => c.id === 'ch3').data = { ...BORIN, level: '4', _spells: JSON.stringify(sheetSpells) };
    const dl = await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    expect(dl.body.character.spells.prepared.map((s) => s.name)).toEqual(['Magic Missile']);
    expect(dl.body.character.spells.known.map((s) => s.name)).toEqual(['Shield']);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 4, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 26 });
    const up = await request(app).post('/api/characters/ch3/levelup').set('Cookie', dm).send({ class: { name: 'Wizard', source: 'XPHB' }, spells: { prepared: [{ name: 'Misty Step', source: 'XPHB' }] } });
    expect(up.status).toBe(200);
    await request(app).post('/api/characters/ch3/push').set('Cookie', dm);
    const after = JSON.parse(cs.state.characters.find((c) => c.id === 'ch3').data._spells);
    expect(after.map((s) => [s.name, s.prepared])).toEqual([['Magic Missile', true], ['Shield', false], ['Fire Bolt', false], ['Misty Step', true]]);
    expect(after[0].notes).toBe('favourite');
    expect(after[1].uses).toBe(1);
  });

  it('sending back keeps the sheet’s own text and armor, and writes cc’s values', async () => {
    const { app, dm } = await setup();
    await request(app).post('/api/characters/ch3/download').set('Cookie', dm);
    const prop = (await request(app).get('/api/characters/ch3/adopt').set('Cookie', dm)).body.proposal;
    await request(app).post('/api/characters/ch3/adopt').set('Cookie', dm).send({ classes: [{ name: 'Wizard', source: 'XPHB', level: 4, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 26 });
    const up = await request(app).post('/api/characters/ch3/levelup').set('Cookie', dm).send({ class: { name: 'Wizard', source: 'XPHB' } });
    expect(up.status).toBe(200);
    expect((await request(app).post('/api/characters/ch3/push').set('Cookie', dm)).status).toBe(200);
    const sheet = cs.state.characters.find((c) => c.id === 'ch3').data;
    expect(sheet.features).toBe('My own notes');
    expect(sheet.feats).toBe('Alert (Background: Sage)\nMystery Feat');
    expect(sheet['prof-armor']).toBe('Light');
    expect(sheet['sk-exp-2']).toBe(true);
    // cc's values are written exactly, so both sides are the same afterwards.
    expect(sheet['sk-2']).toBe('+10');   // Arcana with expertise: INT 18 (+4) + 2 × 3
    expect(sheet.int).toBe('18');
    expect(sheet.level).toBe('5');
    expect(sheet.hpmax).toBe('32'); // cc's 26 (confirmed) + the 6 gained
    expect(sheet.profbonus).toBe('3'); // level 5 raised it (a plain number: char-sheet's field is a number input)
  });
});
