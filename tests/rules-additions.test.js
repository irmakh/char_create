// Written by Irmak Hakman — 2026-11-20 19:08
// 2024 rules cc now works out: Tough, Dwarven Toughness and Draconic Sorcery hit points, Alert's initiative, Monk
// and Barbarian speed, feat prerequisites, Fighting Style and Weapon Mastery, multiclass training, subclasses matched
// by name, and replacing a cantrip or a spell on a level up.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { extraHitPoints, alertBonus, speedBonus, featQualifies, masteryCount, featChoicesAt, lineageOf, speciesSpeed } from '../server/lib/rules/features.js';
import { toSheet, fillFromSheet } from '../server/lib/rules/sheet.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });
const W = { name: 'Wizard', source: 'XPHB' };
const WIZ = {
  class: W, background: { name: 'Sage', source: 'XPHB' }, equipment: 'A', name: 'Hero', spells: { cantrips: [], prepared: [] },
  skills: ['Investigation', 'Insight'], species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage', speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
};

async function app() {
  const out = makeApp({ charsheetUrl: cs.url, fivee: fakeFivee() });
  const dm = await signIn(request, out.app);
  await importBook(request, out.app);
  return { ...out, dm };
}
const build = async (a, dm, draft, id = 'ch1') => {
  cs.state.characters.find((c) => c.id === id).data = {};
  return request(a).put(`/api/characters/${id}/build`).set('Cookie', dm).send({ draft, restart: true });
};

describe('feature effects (pure rules)', () => {
  const ch = (extra) => ({ classes: [{ name: 'Wizard', level: 5 }], feats: [], derived: { proficiencyBonus: 3, traits: [] }, ...extra });
  it('extra hit points: Tough 2 per level, Dwarven Toughness 1 per level, Draconic Sorcery 1 per Sorcerer level', () => {
    expect(extraHitPoints(ch({ feats: [{ name: 'Tough' }] }))).toBe(10);
    expect(extraHitPoints(ch({ derived: { traits: ['Dwarven Toughness'] } }))).toBe(5);
    expect(extraHitPoints({ classes: [{ name: 'Sorcerer', level: 6, subclass: { name: 'Draconic Sorcery' } }, { name: 'Wizard', level: 1 }], feats: [], derived: {} })).toBe(6);
    expect(extraHitPoints(ch())).toBe(0);
  });
  it('Alert adds the proficiency bonus to initiative; Monk and Barbarian speed', () => {
    expect(alertBonus(ch({ feats: [{ name: 'Alert' }] }))).toBe(3);
    expect(alertBonus(ch())).toBe(0);
    expect([1, 2, 6, 10, 14, 18].map((l) => speedBonus({ classes: [{ name: 'Monk', level: l }] }))).toEqual([0, 10, 15, 20, 25, 30]);
    expect(speedBonus({ classes: [{ name: 'Barbarian', level: 5 }] })).toBe(10);
  });
  it('feat prerequisites: level, ability, spellcasting, armor training, a feature', () => {
    const who = { level: 4, scores: { str: 8, dex: 13 }, spellcaster: false, armor: ['light'], weapons: [], features: new Set(), feats: new Set() };
    const grappler = { prerequisite: [{ level: 4, ability: [{ str: 13 }] }, { level: 4, ability: [{ dex: 13 }] }] };
    expect(featQualifies(grappler, who).ok).toBe(true);
    expect(featQualifies(grappler, { ...who, scores: { str: 8, dex: 12 } })).toMatchObject({ ok: false, why: 'Needs STR 13; or DEX 13' });
    expect(featQualifies({ prerequisite: [{ level: 4, spellcasting2020: true }] }, who).ok).toBe(false);
    expect(featQualifies({ prerequisite: [{ level: 4, proficiency: [{ armor: 'medium' }] }] }, { ...who, armor: ['light', 'medium'] }).ok).toBe(true);
    expect(featQualifies({ prerequisite: [{ feature: ['Fighting Style'] }] }, who).ok).toBe(false);
    expect(featQualifies({ prerequisite: [{ level: 8 }] }, who).ok).toBe(false);
  });
  it('class tables: Fighting Style feat choices and Weapon Mastery counts', () => {
    const fighter = { featProgression: [{ name: 'Fighting Style', category: ['FS'], progression: { 1: 1 } }, { name: 'Epic Boon', category: ['EB'], progression: { 19: 1 } }], itemMasteriesProgression: { 1: 3, 4: 4, 10: 5 } };
    expect(featChoicesAt(fighter, 1)).toEqual([{ name: 'Fighting Style', count: 1, categories: ['FS'] }]);
    expect(featChoicesAt(fighter, 19)).toEqual([]);   // the Epic Boon is offered as the level's feat, not here
    expect([1, 3, 4, 9, 10].map((l) => masteryCount(fighter, l))).toEqual([3, 3, 4, 4, 5]);
  });
});

describe('species lineages', () => {
  // As in the 2024 book data: the Wood Elf lineage sets its own speed.
  const ELF = { name: 'Elf', source: 'XPHB', speed: 30, _versions: [{ name: 'Elf; Drow Lineage', darkvision: 120 }, { name: 'Elf; Wood Elf Lineage', speed: 35 }] };
  it('a sheet’s "Wood Elf" is the book’s "Wood Elf Lineage", and its speed is 35 ft', () => {
    expect(lineageOf(ELF, 'Wood Elf').name).toBe('Elf; Wood Elf Lineage');
    expect(lineageOf(ELF, 'Wood Elf Lineage').name).toBe('Elf; Wood Elf Lineage');
    expect(lineageOf(ELF, 'High Elf')).toBe(null);
    expect(speciesSpeed(ELF, 'Wood Elf')).toEqual({ base: 30, speed: 35 });
    expect(speciesSpeed(ELF, 'Drow')).toEqual({ base: 30, speed: 30 });
  });
  it('an old copy without the lineage takes the sheet’s, and the lineage’s speed; nothing cc chose is touched', () => {
    const old = { species: { name: 'Elf', source: 'XPHB', version: null }, classes: [{ name: 'Ranger', level: 6 }], derived: { speed: 30 } };
    const out = fillFromSheet(old, { species: 'Elf (Wood Elf)', speed: '35 ft' }, ELF);
    expect(out.filled).toEqual(['species lineage', 'speed']);
    expect(out.character.species.version).toBe('Wood Elf');
    expect(out.character.derived.speed).toBe(35);
    // A speed cc already changed (not the base speed) and another species on the sheet are left alone.
    expect(fillFromSheet({ ...old, species: { name: 'Elf', version: 'Wood Elf' }, derived: { speed: 40 } }, {}, ELF)).toBe(null);
    expect(fillFromSheet(old, { species: 'Half-Elf (Wood)' }, ELF)).toBe(null);
    // Monk speed on top: 30 + 15 base → 35 + 15.
    expect(fillFromSheet({ ...old, classes: [{ name: 'Monk', level: 6 }], derived: { speed: 45 } }, { species: 'Elf (Wood Elf)' }, ELF).character.derived.speed).toBe(50);
  });
  it('a Wood Lineage elf is built with 35 ft; an old copy is repaired when it is synced with char-sheet', async () => {
    const { app: a, dm, db } = await app();
    const r = await build(a, dm, WIZ);
    expect(r.body.character.derived.speed).toBe(35);
    // As a copy downloaded before cc kept lineages: no version, the base speed.
    const row = db.prepare("SELECT id, data_json FROM characters WHERE charsheet_id = 'ch1'").get();
    const ch = JSON.parse(row.data_json);
    ch.species.version = null;
    ch.derived.speed = 30;
    db.prepare('UPDATE characters SET data_json = ? WHERE id = ?').run(JSON.stringify(ch), row.id);
    cs.state.characters.find((c) => c.id === 'ch1').data = { name: 'Hero', class: 'Wizard', level: '1', species: 'Elf (Wood)', speed: '35 ft', str: '8', dex: '13', con: '15', int: '17', wis: '12', cha: '10', hpmax: '8' };
    await request(a).get('/api/characters').set('Cookie', dm);
    const v = (await request(a).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect(v.character.species).toMatchObject({ name: 'Elf', version: 'Wood' });
    expect(v.character.derived.speed).toBe(35);
    expect((v.diff || []).map((d) => d.key)).not.toEqual(expect.arrayContaining(['species', 'speed']));
  });
});

describe('creation', () => {
  it('Tough and Alert as a Human’s origin feat; Dwarven Toughness', async () => {
    const { app: a, dm } = await app();
    const human = { ...WIZ, species: { name: 'Human', source: 'XPHB' }, speciesSkills: ['Perception'] };
    const tough = await build(a, dm, { ...human, speciesFeat: { name: 'Tough', source: 'XPHB' } });
    expect(tough.status).toBe(200);
    expect(tough.body.character.derived.hpMax).toBe(6 + 2 + 2);   // d6 + CON +2 + Tough 2
    const alert = await build(a, dm, { ...human, speciesFeat: { name: 'Alert', source: 'XPHB' } });
    expect(alert.body.character.derived.initiative).toBe(1 + 2);   // DEX +1 + proficiency 2
    const dwarf = await build(a, dm, { ...WIZ, species: { name: 'Dwarf', source: 'XPHB' }, speciesVersion: undefined, speciesSkills: [] });
    expect(dwarf.status).toBe(200);
    expect(dwarf.body.character.derived.hpMax).toBe(6 + 2 + 1);
  });

  it('a Fighter chooses a Fighting Style and three weapons for Weapon Mastery; the sheet lists them', async () => {
    const { app: a, dm } = await app();
    const fighter = { ...WIZ, class: { name: 'Fighter', source: 'XPHB' }, skills: ['Athletics', 'Perception'], species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage', speciesSkills: ['Insight'],
      abilities: { method: 'standardArray', base: { str: 15, con: 14, dex: 13, wis: 12, int: 10, cha: 8 }, bonus: { con: 2, int: 1 } } };
    const missing = await build(a, dm, fighter);
    expect(missing.body.errors).toEqual(expect.arrayContaining(['Choose a Fighting Style.', 'Choose 3 kinds of weapon for Weapon Mastery.']));
    const ok = await build(a, dm, { ...fighter, fightingStyle: { name: 'Defense', source: 'XPHB' },
      weaponMastery: [{ name: 'Longsword', source: 'XPHB' }, { name: 'Handaxe', source: 'XPHB' }, { name: 'Club', source: 'XPHB' }] });
    expect(ok.status).toBe(200);
    expect(ok.body.character.feats.at(-1)).toMatchObject({ name: 'Defense', from: 'Fighter 1: Fighting Style' });
    expect(toSheet(ok.body.character).features).toMatch(/Weapon Mastery: Longsword \(Sap\), Handaxe \(Vex\), Club \(Slow\)/);
    // Level 4 gives a fourth weapon, but every weapon in the books is mastered already: nothing is asked.
    const F = { name: 'Fighter', source: 'XPHB' };
    const up = (body) => request(a).post('/api/characters/ch1/levelup').set('Cookie', dm).send(body);
    expect((await up({ class: F })).status).toBe(200);
    expect((await up({ class: F, subclass: { name: 'Eldritch Knight', source: 'XPHB' },
      spells: { cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }, { name: 'Light', source: 'XPHB' }], prepared: [{ name: 'Magic Missile', source: 'XPHB' }] } })).status).toBe(200);
    const o = (await request(a).get('/api/characters/ch1/levelup').set('Cookie', dm)).body.options.find((x) => x.name === 'Fighter');
    expect(o.mastery).toBe(null);
    const four = await up({ class: F, swap: { cantrip: { out: 'Fire Bolt', in: { name: 'Mage Hand', source: 'XPHB' } } }, preview: true });
    expect(four.body.changes).toEqual(expect.arrayContaining([{ label: 'Spell replaced', before: 'Fire Bolt', after: 'removed' }]));
  });
});

describe('level up', () => {
  async function wizardTo(lvl, scoresOverride) {
    const out = await app();
    const r = await build(out.app, out.dm, scoresOverride ? { ...WIZ, abilities: { ...WIZ.abilities, base: scoresOverride } } : WIZ);
    expect(r.status).toBe(200);
    const up = (body) => request(out.app).post('/api/characters/ch1/levelup').set('Cookie', out.dm).send(body);
    for (let l = 2; l < lvl; l++) {
      const res = await up(l === 3 ? { class: W, subclass: { name: 'Evoker', source: 'XPHB' } } : { class: W });
      expect(res.status).toBe(200);
    }
    return { ...out, up };
  }

  it('Tough taken at level 4 counts for every level, and each later level adds 2', async () => {
    const { up } = await wizardTo(4);
    const before = (await up({ class: W, asi: { mode: 'asi', increases: { int: 1, con: 1 } }, preview: true })).body;
    expect(before.preview).toBe(true);
    const res = await up({ class: W, asi: { mode: 'feat', feat: { name: 'Tough', source: 'XPHB' } } });
    expect(res.status).toBe(200);
    // Levels 1–3: 6 + 2 + (4 + 2) × 2 = 20; level 4: + 4 + 2 = 26; Tough: + 2 × 4 = 34.
    expect(res.body.character.derived.hpMax).toBe(34);
  });

  it('feats you do not qualify for are not offered (Grappler needs STR or DEX 13)', async () => {
    const { up, app: a, dm } = await wizardTo(4, { int: 15, con: 14, wis: 13, cha: 12, dex: 10, str: 8 });
    void up;
    const o = (await request(a).get('/api/characters/ch1/levelup').set('Cookie', dm)).body;
    const wiz = o.options.find((x) => x.name === 'Wizard');
    expect(wiz.featOptions.map((f) => f.name)).not.toContain('Grappler');
    expect(wiz.featOptions.map((f) => f.name)).not.toContain('Archery');   // no Fighting Style feature
  });

  it('replacing a cantrip on a level up', async () => {
    const out = await app();
    const r = await build(out.app, out.dm, { ...WIZ, spells: { cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }], prepared: [] } });
    expect(r.status).toBe(200);
    const o = (await request(out.app).get('/api/characters/ch1/levelup').set('Cookie', out.dm)).body.options.find((x) => x.name === 'Wizard');
    expect(o.swap.cantrips.map((s) => s.name)).toEqual(['Fire Bolt']);
    const res = await request(out.app).post('/api/characters/ch1/levelup').set('Cookie', out.dm)
      .send({ class: W, swap: { cantrip: { out: 'Fire Bolt', in: { name: 'Light', source: 'XPHB' } } } });
    if (res.status !== 200) expect(res.body.errors).toEqual([]);
    expect(res.body.character.spells.cantrips.map((s) => s.name)).toEqual(['Light']);
    const bad = await request(out.app).post('/api/characters/ch1/levelup').set('Cookie', out.dm)
      .send({ class: W, swap: { cantrip: { out: 'Mage Hand', in: { name: 'Fire Bolt', source: 'XPHB' } } } });
    expect(bad.status).toBe(400);
  });
});

describe('blank spell rows on the sheet', () => {
  it('are never read into cc, compared, or removed by a Send; an old copy holding them is cleaned', async () => {
    const { app: a, dm, db } = await app();
    expect((await build(a, dm, { ...WIZ, spells: { cantrips: [{ name: 'Fire Bolt', source: 'XPHB' }], prepared: [] } })).status).toBe(200);
    expect((await request(a).post('/api/characters/ch1/push').set('Cookie', dm).send({})).status).toBe(200);
    // The player adds a blank spell row in char-sheet; an old cc copy holds nameless spells read from one.
    const sheet = cs.state.characters.find((c) => c.id === 'ch1').data;
    sheet._spells = JSON.stringify([...JSON.parse(sheet._spells), { level: 1, prepared: false }]);
    const row = db.prepare("SELECT id, data_json FROM characters WHERE charsheet_id = 'ch1'").get();
    const ch = JSON.parse(row.data_json);
    ch.spells.cantrips.push({ name: '', source: '' });
    ch.spells.known = [{ source: '' }];
    db.prepare('UPDATE characters SET data_json = ? WHERE id = ?').run(JSON.stringify(ch), row.id);

    const v = (await request(a).get('/api/characters/ch1/view').set('Cookie', dm)).body;
    expect(v.character.spells.cantrips.map((s) => s.name)).toEqual(['Fire Bolt']);
    expect(v.character.spells.known).toEqual([]);
    expect((v.diff || []).filter((d) => d.key === '_spells')).toEqual([]);
    // Level up and Send work, and the blank row stays on the sheet.
    expect((await request(a).post('/api/characters/ch1/levelup').set('Cookie', dm).send({ class: W })).status).toBe(200);
    const pv = await request(a).post('/api/characters/ch1/push').set('Cookie', dm).send({ preview: true });
    expect(pv.status).toBe(200);
    expect(pv.body.changes.join(' ')).not.toMatch(/undefined/);
    expect((await request(a).post('/api/characters/ch1/push').set('Cookie', dm).send({})).status).toBe(200);
    const after = JSON.parse(cs.state.characters.find((c) => c.id === 'ch1').data._spells);
    expect(after.filter((x) => !x.name)).toHaveLength(1);
    expect(after.map((x) => x.name).filter(Boolean)).toContain('Fire Bolt');
  });
});
