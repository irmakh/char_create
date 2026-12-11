// Written by Irmak Hakman — 2026-12-11 11:51
// Level-1 class features: written on a new build ("Wizard 1: Spellcasting"), choices of a feature (like the 2024
// Cleric's Divine Order) in the wizard, optional features (like Eldritch Invocations), and Add missing features,
// which gives older characters (built without them) the features and choices their levels bring.
// The test Wizard gets a made-up "Arcane Order" in 5etools' shape (an options block of class features).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { featureOptionEffects } from '../server/lib/rules/features.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const feature = (name, entries) => ({ name, source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 1, entries });
function addEntity(db, type, key, data) {
  db.prepare('INSERT INTO entities (type, key, name, source, data_json) VALUES (?, ?, ?, ?, ?)').run(type, key, data.name, data.source, JSON.stringify(data));
}
// The test Wizard with a level-1 choice (and, with invocations, optional features from level 1).
function addArcaneOrder(db, { invocations = false } = {}) {
  const row = db.prepare("SELECT id, data_json FROM entities WHERE type = 'class' AND name = 'Wizard' AND source = 'XPHB'").get();
  const w = JSON.parse(row.data_json);
  w.classFeatures = [...w.classFeatures, 'Arcane Order|Wizard|XPHB|1'];
  if (invocations) w.optionalfeatureProgression = [{ name: 'Eldritch Invocations', featureType: ['EI'], progression: [1, 2, 2] }];
  db.prepare('UPDATE entities SET data_json = ? WHERE id = ?').run(JSON.stringify(w), row.id);
  addEntity(db, 'classFeature', 'Arcane Order|Wizard|1', feature('Arcane Order', ['Choose a role.', { type: 'entries', entries: [{ type: 'options', count: 1, entries: [
    { type: 'refClassFeature', classFeature: 'Battlemage|Wizard|XPHB|1|XPHB' }, { type: 'refClassFeature', classFeature: 'Loremaster|Wizard|XPHB|1|XPHB' }] }] }]));
  addEntity(db, 'classFeature', 'Battlemage|Wizard|1', feature('Battlemage', ['Trained for battle, you gain proficiency with Martial weapons and training with Heavy armor.']));
  addEntity(db, 'classFeature', 'Loremaster|Wizard|1', feature('Loremaster', ['You know one extra cantrip from the Wizard spell list.']));
  if (invocations) {
    addEntity(db, 'optionalFeature', 'Armor of Shadows', { name: 'Armor of Shadows', source: 'XPHB', featureType: ['EI'], entries: ['Mage Armor at will.'] });
    addEntity(db, 'optionalFeature', 'Devil’s Sight', { name: 'Devil’s Sight', source: 'XPHB', featureType: ['EI'], prerequisite: [{ level: { level: 2, class: { name: 'Wizard', source: 'XPHB' } } }], entries: ['See in darkness.'] });
    addEntity(db, 'optionalFeature', 'Eldritch Smite', { name: 'Eldritch Smite', source: 'XPHB', featureType: ['EI'], prerequisite: [{ level: { level: 1 }, optionalfeature: ['pact of the blade|xphb'] }], entries: ['Smite.'] });
  }
}

async function setup(opts) {
  const { app, db } = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, app);
  await importBook(request, app);
  cs.state.characters.find((c) => c.id === 'ch1').data = { name: 'Arwil' };   // a bare slot again
  addEntity(db, 'classFeature', 'Spellcasting|Wizard|1', feature('Spellcasting', ['You can cast Wizard spells.']));
  if (opts) addArcaneOrder(db, opts);
  return { app, db, dm };
}

const draft = (more = {}) => ({
  class: { name: 'Wizard', source: 'XPHB' },
  background: { name: 'Sage', source: 'XPHB' },
  species: { name: 'Elf', source: 'XPHB' },
  speciesVersion: 'Wood Lineage',
  speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
  skills: ['Investigation', 'Insight'],
  equipment: 'A',
  spells: { cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }], prepared: [{ name: 'Magic Missile', source: 'XPHB' }] },
  name: 'Arwil',
  ...more,
});
const build = (app, dm, d) => request(app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft: d });
const stored = (db) => JSON.parse(db.prepare("SELECT data_json FROM characters WHERE charsheet_id = 'ch1'").get().data_json);
function storeAs(db, ch) { db.prepare("UPDATE characters SET data_json = ? WHERE charsheet_id = 'ch1'").run(JSON.stringify(ch)); }

describe('feature option effects (read from the rules text)', () => {
  it('reads training and extra cantrips from the 2024 Divine and Primal Order texts', () => {
    expect(featureOptionEffects('Trained for battle, you gain proficiency with Martial weapons and training with Heavy armor.')).toEqual({ armor: ['heavy'], weapons: ['martial'], cantrips: 0 });
    expect(featureOptionEffects('Trained for battle, you gain proficiency with Martial weapons and training with Medium armor.')).toEqual({ armor: ['medium'], weapons: ['martial'], cantrips: 0 });
    expect(featureOptionEffects('You know one extra cantrip from the Cleric spell list. In addition, … a bonus to your Intelligence (Arcana or Religion) checks.')).toEqual({ armor: [], weapons: [], cantrips: 1 });
    expect(featureOptionEffects('You can cast Mage Armor on yourself at will.')).toEqual({ armor: [], weapons: [], cantrips: 0 });
  });
});

describe('level-1 class features at creation', () => {
  it('a new build lists its class’s level-1 features (only the class’s own list) and sends them to char-sheet', async () => {
    const { app, dm } = await setup();
    const res = await build(app, dm, draft());
    expect(res.status).toBe(200);
    expect(res.body.character.derived.features).toEqual(['Wizard 1: Spellcasting']);
    expect((await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body.missingFeatures).toEqual([]);
    expect((await request(app).post('/api/characters/ch1/push').set('Cookie', dm).send({})).status).toBe(200);
    expect(cs.state.characters.find((c) => c.id === 'ch1').data.features).toContain('Wizard 1: Spellcasting');
  });

  it('the wizard offers a feature’s options (not as features of their own) and the build needs the choice', async () => {
    const { app, dm } = await setup({});
    const o = (await request(app).get('/api/build/options').set('Cookie', dm)).body;
    const wiz = o.classes.find((c) => c.name === 'Wizard');
    expect(wiz.features.map((f) => f.name)).toEqual(['Arcane Order', 'Spellcasting']);
    expect(wiz.choices).toEqual([expect.objectContaining({ key: 'Arcane Order', count: 1 })]);
    expect(wiz.choices[0].options.map((x) => [x.name, x.effects])).toEqual([
      ['Battlemage', { armor: ['heavy'], weapons: ['martial'], cantrips: 0 }], ['Loremaster', { armor: [], weapons: [], cantrips: 1 }]]);
    const bad = await build(app, dm, draft());
    expect(bad.body.errors).toContain('Arcane Order: choose one option.');
  });

  it('a choice is written on its feature line and gives its training', async () => {
    const { app, dm } = await setup({});
    const res = await build(app, dm, draft({ featureChoices: { 'Arcane Order': ['Battlemage'] } }));
    expect(res.status).toBe(200);
    const c = res.body.character;
    expect(c.derived.features).toEqual(['Wizard 1: Arcane Order (Battlemage)', 'Wizard 1: Spellcasting']);
    expect(c.featureChoices).toEqual([{ className: 'Wizard', level: 1, feature: 'Arcane Order', picks: ['Battlemage'] }]);
    expect(c.derived.armor).toContain('heavy');
    expect(c.derived.weapons).toContain('martial');
  });

  it('an option with an extra cantrip allows one more cantrip', async () => {
    const { app, dm } = await setup({});
    const three = [{ name: 'Fire Bolt', source: 'XPHB' }, { name: 'Light', source: 'XPHB' }, { name: 'Mage Hand', source: 'XPHB' }];
    const spells = (n) => ({ cantrips: three.slice(0, n), prepared: [] });
    // The test list has just the 3 cantrips the Wizard knows anyway: this checks that the build takes the choice.
    const o = (await request(app).get('/api/build/options').set('Cookie', dm)).body;
    expect(o.classes.find((c) => c.name === 'Wizard').cantrips).toBe(3);
    const res = await build(app, dm, draft({ featureChoices: { 'Arcane Order': ['Loremaster'] }, spells: spells(3) }));
    expect(res.status).toBe(200);
    expect(res.body.character.spells.cantrips.map((s) => s.name)).toEqual(['Fire Bolt', 'Light', 'Mage Hand']);
  });

  it('optional features: only those a level-1 character qualifies for are offered', async () => {
    const { app, dm } = await setup({ invocations: true });
    const wiz = (await request(app).get('/api/build/options').set('Cookie', dm)).body.classes.find((c) => c.name === 'Wizard');
    const inv = wiz.choices.find((c) => c.key === 'Eldritch Invocations');
    expect(inv).toMatchObject({ count: 1, optional: true });
    expect(inv.options.map((x) => x.name)).toEqual(['Armor of Shadows']);   // Devil’s Sight needs level 2; Eldritch Smite a pact
    const res = await build(app, dm, draft({ featureChoices: { 'Arcane Order': ['Battlemage'], 'Eldritch Invocations': ['Armor of Shadows'] } }));
    expect(res.status).toBe(200);
    expect(res.body.character.derived.features).toContain('Wizard 1: Eldritch Invocations (Armor of Shadows)');
  });
});

describe('Add missing features (characters built before)', () => {
  it('adds the missing level-1 feature lines after a preview', async () => {
    const { app, db, dm } = await setup();
    await build(app, dm, draft());
    const up = await request(app).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: { name: 'Wizard', source: 'XPHB' } });
    expect(up.body.errors).toBeUndefined();
    const old = stored(db);
    old.derived.features = old.derived.features.filter((l) => !l.startsWith('Wizard 1:'));   // as built before the fix
    expect(old.derived.features).toEqual(['Wizard 2: Scholar']);
    storeAs(db, old);

    expect((await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body.missingFeatures).toEqual(['Wizard 1: Spellcasting']);
    const pre = await request(app).post('/api/characters/ch1/features').set('Cookie', dm).send({ preview: true });
    expect(pre.body).toEqual({ preview: true, changes: [{ label: 'New feature', before: '', after: 'Wizard 1: Spellcasting' }] });
    expect(stored(db).derived.features).toEqual(['Wizard 2: Scholar']);   // a preview saves nothing

    const res = await request(app).post('/api/characters/ch1/features').set('Cookie', dm).send({});
    expect(res.status).toBe(200);
    expect(res.body.character.derived.features).toEqual(['Wizard 1: Spellcasting', 'Wizard 2: Scholar']);
    expect((await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body.missingFeatures).toEqual([]);
    expect((await request(app).post('/api/characters/ch1/features').set('Cookie', dm).send({})).body.code).toBe('NOTHING_MISSING');
  });

  it('asks for a missing choice, with the extra cantrip it gives, and applies both', async () => {
    const { app, db, dm } = await setup();
    await build(app, dm, draft());          // built before the Arcane Order existed: no choice made
    addArcaneOrder(db);
    const v = (await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect(v.missingFeatures).toEqual(['Wizard 1: Arcane Order']);
    expect(v.missingChoices).toEqual([expect.objectContaining({ id: 'Wizard|1|Arcane Order', key: 'Arcane Order', count: 1 })]);
    expect(v.missingChoices[0].cantripList.map((s) => s.name)).toEqual(['Light', 'Mage Hand']);   // Fire Bolt is known

    const url = '/api/characters/ch1/features';
    expect((await request(app).post(url).set('Cookie', dm).send({ preview: true })).body.code).toBe('BAD_CHOICE');
    const noCantrip = await request(app).post(url).set('Cookie', dm).send({ preview: true, choices: { 'Wizard|1|Arcane Order': ['Loremaster'] } });
    expect(noCantrip.body.error).toBe('Loremaster: choose 1 Wizard cantrip.');
    const body = { choices: { 'Wizard|1|Arcane Order': ['Loremaster'] }, cantrips: { 'Wizard|1|Arcane Order': [{ name: 'Light', source: 'XPHB' }] } };
    const pre = await request(app).post(url).set('Cookie', dm).send({ ...body, preview: true });
    expect(pre.body.changes).toEqual([
      { label: 'New feature', before: '', after: 'Wizard 1: Arcane Order (Loremaster)' },
      { label: 'New cantrip', before: '', after: 'Light' },
    ]);
    const res = await request(app).post(url).set('Cookie', dm).send(body);
    expect(res.status).toBe(200);
    const c = stored(db);
    expect(c.derived.features).toEqual(['Wizard 1: Arcane Order (Loremaster)', 'Wizard 1: Spellcasting']);
    expect(c.spells.cantrips.map((s) => s.name)).toEqual(['Fire Bolt', 'Light']);
    expect(c.featureChoices).toEqual([{ className: 'Wizard', level: 1, feature: 'Arcane Order', picks: ['Loremaster'] }]);
    const after = (await request(app).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect([after.missingFeatures, after.missingChoices]).toEqual([[], []]);
  });

  it('turns a bare feature line into the one with the choice and adds the training', async () => {
    const { app, db, dm } = await setup();
    await build(app, dm, draft());
    addArcaneOrder(db);
    const old = stored(db);
    old.derived.features = ['Wizard 1: Arcane Order', ...old.derived.features];   // e.g. from an earlier Add missing features
    storeAs(db, old);
    const res = await request(app).post('/api/characters/ch1/features').set('Cookie', dm).send({ choices: { 'Wizard|1|Arcane Order': ['Battlemage'] } });
    expect(res.status).toBe(200);
    expect(res.body.character.derived.features).toEqual(['Wizard 1: Arcane Order (Battlemage)', 'Wizard 1: Spellcasting']);
    expect(res.body.character.derived.armor).toContain('heavy');
  });

  it('leaves characters from char-sheet alone (their features are in the sheet’s text)', async () => {
    const { missingFeatures, missingChoices } = await import('../server/lib/rules/levelup.js');
    const { db } = await setup({});
    const ch = { adopted: { level: 1 }, classes: [{ name: 'Wizard', source: 'XPHB', level: 1 }], derived: { features: [] }, spells: {} };
    expect(missingFeatures(db, 'c1', ch)).toEqual([]);
    expect(missingChoices(db, 'c1', ch)).toEqual([]);
    expect(missingFeatures(db, 'c1', { ...ch, adopted: undefined })).toEqual(['Wizard 1: Arcane Order', 'Wizard 1: Spellcasting']);
  });
});
