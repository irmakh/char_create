// Written by Irmak Hakman — 2026-11-21 18:30
// Feats that change numbers on the sheet (armor and weapon training, speed, hit points, Weapon Master, the Adept
// feats' spells, Boon of Terror's Expertise) and languages (creation, class features, feats, the confirm screen).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startFakeCharsheet, makeApp, signIn, importBook } from './helpers.js';
import { fakeFivee } from './fivee.js';
import { extraHitPoints, speedBonus, spellSlotLevel } from '../server/lib/rules/features.js';
import { featLanguageGrant, checkLanguageGrants, matchLanguages } from '../server/lib/rules/languages.js';
import { featTraining, featSkills } from '../server/lib/rules/levelup.js';
import { featGrants } from '../server/lib/rules/featgrants.js';

let cs;
beforeAll(async () => { cs = await startFakeCharsheet(); });
afterAll(async () => { await cs.close(); });

const LANGS = [
  { name: 'Common', source: 'XPHB', type: 'standard' }, { name: 'Draconic', source: 'XPHB', type: 'standard' },
  { name: 'Dwarvish', source: 'XPHB', type: 'standard' }, { name: 'Elvish', source: 'XPHB', type: 'standard' },
  { name: 'Abyssal', source: 'XPHB', type: 'rare' }, { name: "Thieves' Cant", source: 'XPHB', type: 'rare' },
];
const MORE_FEATS = [
  { name: 'Lightly Armored', source: 'XPHB', category: 'G', prerequisite: [{ level: 4 }], ability: [{ choose: { from: ['str', 'dex'] } }], armorProficiencies: [{ light: true, shield: true }] },
  { name: 'Moderately Armored', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, proficiency: [{ armor: 'light' }] }], ability: [{ choose: { from: ['str', 'dex'] } }], armorProficiencies: [{ medium: true }] },
  { name: 'Speedy', source: 'XPHB', category: 'G', prerequisite: [{ level: 4 }], ability: [{ choose: { from: ['dex', 'con'] } }], traitTags: ['Speed'] },
  { name: 'Weapon Master', source: 'XPHB', category: 'G', prerequisite: [{ level: 4 }], ability: [{ choose: { from: ['str', 'dex'] } }] },
  { name: 'Evocation Adept', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, spellcasting2020: true }], ability: [{ choose: { from: ['int', 'wis', 'cha'] } }],
    additionalSpells: [{ prepared: { s1: ['shield|xphb'], s2: ['misty step|xphb'], s3: ['fireball|xphb'] } }] },
  { name: 'Harper Agent', source: 'XPHB', category: 'O', languageProficiencies: [{ "thieves' cant": true }] },
  { name: 'Cult of the Dragon Initiate', source: 'XPHB', category: 'O', languageProficiencies: [{ draconic: true }, { any: 1 }] },
];

async function fivee() {
  const base = fakeFivee();
  const feats = await base.json('feats.json');
  const rogue = await base.json('class/class-rogue.json');
  rogue.class[0].startingProficiencies.skills[0].choose.count = 2;   // buildable here (Stealth, Perception)
  rogue.class[0].classFeatures.push("Thieves' Cant|Rogue|XPHB|1");
  rogue.classFeature.push({ name: "Thieves' Cant", source: 'XPHB', className: 'Rogue', classSource: 'XPHB', level: 1, entries: ["You know Thieves' Cant and one other language of your choice."] });
  return fakeFivee({ 'feats.json': { feat: [...feats.feat, ...MORE_FEATS] }, 'languages.json': { language: LANGS }, 'class/class-rogue.json': rogue });
}

const W = { name: 'Wizard', source: 'XPHB' };
const WIZ = {
  class: W, background: { name: 'Sage', source: 'XPHB' }, equipment: 'A', name: 'Hero', spells: { cantrips: [], prepared: [] },
  skills: ['Investigation', 'Insight'], species: { name: 'Elf', source: 'XPHB' }, speciesVersion: 'Wood Lineage', speciesSkills: ['Perception'],
  abilities: { method: 'standardArray', base: { int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8 }, bonus: { int: 2, con: 1 } },
  languages: { start: ['Elvish', 'Dwarvish'] },
};

async function setup() {
  cs.state.characters.find((c) => c.id === 'ch1').data = {};
  const out = makeApp({ charsheetUrl: cs.url, fivee: await fivee() });
  const dm = await signIn(request, out.app);
  await importBook(request, out.app);
  const build = (draft) => request(out.app).put('/api/characters/ch1/build').set('Cookie', dm).send({ draft, restart: true });
  const up = (choice) => request(out.app).post('/api/characters/ch1/levelup').set('Cookie', dm).send(choice);
  const opts = async () => (await request(out.app).get('/api/characters/ch1/levelup').set('Cookie', dm)).body;
  return { ...out, dm, build, up, opts };
}
// A built Wizard levelled to 3 (Evoker), ready to take a feat at 4.
async function wizardAt3() {
  const s = await setup();
  expect((await s.build(WIZ)).status).toBe(200);
  expect((await s.up({ class: W })).status).toBe(200);
  expect((await s.up({ class: W, subclass: { name: 'Evoker', source: 'XPHB' } })).status).toBe(200);
  return s;
}
const feat = (name, extra = {}) => ({ class: W, asi: { mode: 'feat', feat: { name, source: 'XPHB' }, featAbility: extra.ability || 'dex' }, ...extra.more });

describe('feat rules (pure)', () => {
  const ch = (feats, extra) => ({ classes: [{ name: 'Wizard', level: 19 }], feats: feats.map((name) => ({ name })), derived: { traits: [] }, ...extra });
  it('Boon of Fortitude adds 40 hit points; Speedy, Boon of Speed and Transmuted Anatomy add speed', () => {
    expect(extraHitPoints(ch(['Boon of Fortitude']))).toBe(40);
    expect(extraHitPoints(ch(['Boon of Fortitude', 'Tough']))).toBe(78);
    expect(speedBonus(ch(['Speedy']))).toBe(10);
    expect(speedBonus(ch(['Speedy', 'Boon of Speed', 'Transmuted Anatomy']))).toBe(45);
  });
  it('reads armor and weapon training, fixed Expertise and language grants from the feat data', () => {
    expect(featTraining({ armorProficiencies: [{ light: true, shield: true }] })).toEqual({ armor: ['light', 'shield'], weapons: [] });
    expect(featTraining({ weaponProficiencies: [{ martial: true }] })).toEqual({ armor: [], weapons: ['martial'] });
    expect(featSkills({ skillProficiencies: [{ intimidation: true }], expertise: [{ intimidation: true }], entries: [] }))
      .toMatchObject({ fixed: ['Intimidation'], expertiseFixed: ['Intimidation'] });
    expect(featLanguageGrant(MORE_FEATS[6], LANGS)).toMatchObject({ fixed: ['Draconic'], choose: 0, ifKnownChoose: 1 });
    expect(featLanguageGrant(MORE_FEATS[5], LANGS)).toMatchObject({ fixed: ["Thieves' Cant"], choose: 0, ifKnownChoose: 0 });
  });
  it('works out the spell slot level, single class and multiclass (2024)', () => {
    expect(spellSlotLevel([{ progression: 'full', level: 5 }])).toBe(3);
    expect(spellSlotLevel([{ progression: 'half', level: 5 }])).toBe(2);
    expect(spellSlotLevel([{ progression: '1/3', level: 7 }])).toBe(2);
    expect(spellSlotLevel([{ progression: 'full', level: 3 }, { progression: 'half', level: 3 }])).toBe(3);   // caster level 5
    expect(spellSlotLevel([{ progression: 'pact', level: 5 }, { progression: 'full', level: 1 }])).toBe(3);
  });
  it('gives the Adept feats’ spells by spell slot level', () => {
    const names = (slot) => featGrants(MORE_FEATS[4], 'Evocation Adept', { artisan: [], instrument: [], gaming: [], other: [] }, 4, slot).spells.options[0].fixed.map((x) => x.ref);
    expect(names(2)).toEqual(['shield|xphb', 'misty step|xphb']);
    expect(names(3)).toEqual(['shield|xphb', 'misty step|xphb', 'fireball|xphb']);
  });
  it('checks language picks: standard only where the rule says so, and Draconic-or-another', () => {
    const start = { key: 'start', label: 'Languages', fixed: ['Common'], choose: 2, rare: false, ifKnownChoose: 0 };
    expect(checkLanguageGrants([start], { start: ['Elvish'] }, { list: LANGS, known: [] }).errors).toEqual(['Languages: choose 2 languages.']);
    expect(checkLanguageGrants([start], { start: ['Elvish', 'Abyssal'] }, { list: LANGS, known: [] }).errors).toEqual(['Languages: Abyssal is a rare language; choose a standard one.']);
    expect(checkLanguageGrants([start], { start: ['Elvish', 'Dwarvish'] }, { list: LANGS, known: [] })).toMatchObject({ errors: [], added: ['Common', 'Elvish', 'Dwarvish'] });
    const cult = featLanguageGrant(MORE_FEATS[6], LANGS);
    expect(checkLanguageGrants([cult], {}, { list: LANGS, known: ['Common'] })).toMatchObject({ errors: [], added: ['Draconic'] });
    expect(checkLanguageGrants([cult], {}, { list: LANGS, known: ['Draconic'] }).errors).toEqual(['Cult of the Dragon Initiate: choose 1 language.']);
    expect(checkLanguageGrants([cult], { feat: ['Abyssal'] }, { list: LANGS, known: ['Draconic'] })).toMatchObject({ errors: [], added: ['Abyssal'] });
    expect(matchLanguages('common, Elvish; Old Tongue', LANGS)).toEqual({ known: ['Common', 'Elvish'], unknown: ['Old Tongue'] });
  });
});

describe('languages at creation', () => {
  it('asks for Common and two standard languages; rare ones only when the DM allows them', async () => {
    const { app, dm, build } = await setup();
    const none = await build({ ...WIZ, languages: undefined });
    expect(none.body.errors).toContain('Starting languages: choose 2 languages.');
    const rare = await build({ ...WIZ, languages: { start: ['Elvish', 'Abyssal'] } });
    expect(rare.body.errors).toContain('Starting languages: Abyssal is a rare language; choose a standard one.');
    const ok = await build(WIZ);
    expect(ok.status).toBe(200);
    expect(ok.body.character.details.languages).toBe('Common, Elvish, Dwarvish');
    await request(app).put('/api/settings').set('Cookie', dm).send({ hpMethod: 'average', abilityMethods: { standardArray: true, pointBuy: true, rolled: false }, multiclass: true, feats: true, rareLanguages: true, allowedBooks: null });
    expect((await build({ ...WIZ, languages: { start: ['Elvish', 'Abyssal'] } })).status).toBe(200);
  });

  it('a Rogue knows Thieves’ Cant and chooses one more language (rare allowed)', async () => {
    const { build } = await setup();
    const rogue = { ...WIZ, class: { name: 'Rogue', source: 'XPHB' }, speciesSkills: ['Insight'], expertise: ['Stealth', 'Perception'] };
    const res = await build({ ...rogue, skills: ['Stealth', 'Perception'], languages: { start: ['Elvish', 'Dwarvish'] } });
    expect(res.body.errors || []).toContain('Rogue: choose 1 language.');
    const ok = await build({ ...rogue, skills: ['Stealth', 'Perception'], languages: { start: ['Elvish', 'Dwarvish'], class: ['Abyssal'] } });
    expect(ok.body.errors).toBe(undefined);
    expect(ok.body.character.details.languages).toBe("Common, Thieves' Cant, Elvish, Dwarvish, Abyssal");
  });
});

describe('feats at level up', () => {
  it('Lightly Armored adds armor training, so Moderately Armored is offered later', async () => {
    const s = await wizardAt3();
    let o = await s.opts();
    expect(o.options[0].featOptions.map((f) => f.name)).not.toContain('Moderately Armored');
    const res = await s.up(feat('Lightly Armored'));
    expect(res.body.errors).toBe(undefined);
    expect(res.body.character.derived.armor).toEqual(['light', 'shield']);
    for (let i = 0; i < 3; i++) expect((await s.up({ class: W })).status).toBe(200);
    o = await s.opts();
    expect(o.options[0].featOptions.map((f) => f.name)).toContain('Moderately Armored');
  });

  it('Speedy raises the speed by 10 feet, and the preview shows it', async () => {
    const s = await wizardAt3();
    const pv = await s.up({ ...feat('Speedy'), preview: true });
    expect(pv.body.changes).toEqual(expect.arrayContaining([{ label: 'Speed', before: '35 ft', after: '45 ft' }]));
    expect((await s.up(feat('Speedy'))).body.character.derived.speed).toBe(45);
  });

  it('Weapon Master asks for a weapon you are proficient with and adds its mastery', async () => {
    const s = await wizardAt3();
    const o = (await s.opts()).options[0];
    expect(o.featMastery.map((w) => w.name)).toEqual(['Club', 'Handaxe']);   // simple weapons only (no Longsword)
    const bad = await s.up(feat('Weapon Master'));
    expect(bad.body.errors).toContain('Weapon Master: choose 1 kind of weapon you are proficient with for its mastery.');
    const ok = await s.up(feat('Weapon Master', { more: { featMastery: [{ name: 'Club', source: 'XPHB' }] } }));
    expect(ok.body.character.weaponMastery).toEqual([{ name: 'Club', source: 'XPHB', mastery: 'Slow', from: 'Weapon Master' }]);
  });

  it('Evocation Adept gives the spells of the slot levels you have, and more as they come', async () => {
    const s = await wizardAt3();
    const four = await s.up(feat('Evocation Adept', { ability: 'int' }));
    expect(four.body.errors).toBe(undefined);
    const names = (c) => [...c.spells.prepared, ...c.spells.granted].map((x) => x.name);
    expect(names(four.body.character)).toEqual(expect.arrayContaining(['Shield', 'Misty Step']));
    expect(names(four.body.character)).not.toContain('Fireball');
    const five = await s.up({ class: W });
    expect(five.body.character.spells.granted.find((x) => x.name === 'Fireball')).toMatchObject({ from: 'Evocation Adept', uses: 0 });
  });

  it('multiclassing into Rogue gives Thieves’ Cant and asks for one more language', async () => {
    const s = await setup();
    await s.build(WIZ);
    const R = { name: 'Rogue', source: 'XPHB' };
    const base = { class: R, mcSkills: ['Stealth'], expertise: ['Perception', 'Insight'] };
    const bad = await s.up(base);
    expect(bad.body.errors).toContain('Rogue: choose 1 language.');
    const ok = await s.up({ ...base, languages: { class: ['Draconic'] } });
    expect(ok.body.errors).toBe(undefined);
    expect(ok.body.character.details.languages).toBe("Common, Elvish, Dwarvish, Thieves' Cant, Draconic");
  });
});

describe('languages on the confirm screen (downloaded characters)', () => {
  it('matches the sheet’s languages to the books, keeps unknown ones as written, and saves the confirmed list', async () => {
    const s = await setup();
    const sheet = cs.state.characters.find((c) => c.id === 'ch3');
    const before = { ...sheet.data };
    sheet.data = { ...before, species: 'Elf (Wood)', languages: 'common, Elvish, Old Tongue' };
    try {
      await request(s.app).post('/api/characters/ch3/download').set('Cookie', s.dm);
      const prop = (await request(s.app).get('/api/characters/ch3/adopt').set('Cookie', s.dm)).body.proposal;
      expect(prop.languages).toMatchObject({ sheet: 'common, Elvish, Old Tongue', known: ['Common', 'Elvish'], unknown: ['Old Tongue'] });
      expect(prop.languages.options.map((l) => l.name)).toContain('Draconic');
      const base = { classes: [{ name: 'Wizard', source: 'XPHB', level: 5, subclass: prop.classes[0].subclass }], scores: prop.scores, hpMax: 32, speciesVersion: 'Wood Lineage', speed: 35 };
      const bad = await request(s.app).post('/api/characters/ch3/adopt').set('Cookie', s.dm).send({ ...base, languages: ['Common', 'Klingon'] });
      expect(bad.body.errors).toContain('Klingon is not a language in the allowed books or on the sheet.');
      const ok = await request(s.app).post('/api/characters/ch3/adopt').set('Cookie', s.dm).send({ ...base, languages: ['Common', 'Old Tongue', 'Draconic'] });
      expect(ok.status).toBe(200);
      expect(ok.body.character.details.languages).toBe('Common, Old Tongue, Draconic');
    } finally { sheet.data = before; }
  });
});
