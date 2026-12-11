// Written by Irmak Hakman — 2026-12-11 11:51
// 2024 class, species and feat effects cc works out itself (no I/O): extra hit points per level (Tough, Dwarven
// Toughness, Draconic Sorcery), Alert's initiative, Monk, Barbarian and feat speed (Speedy, Boon of Speed), Boon of Fortitude, feat prerequisites, Fighting Style
// feat choices and Weapon Mastery counts. The class data's own tables are used where it has them (featProgression,
// itemMasteriesProgression); the few numbers the data does not carry are written here, each with its rule.

import { proficiencyBonus } from './core.js';

const norm = (s) => String(s || '').trim().toLowerCase();
const level = (ch) => (ch.classes || []).reduce((n, c) => n + (Number(c.level) || 0), 0);
const classLevel = (ch, name) => (ch.classes || []).filter((c) => norm(c.name) === norm(name)).reduce((n, c) => n + (Number(c.level) || 0), 0);
export const hasFeat = (ch, name) => (ch.feats || []).some((f) => norm(f.name) === norm(name));

// Hit points cc adds on top of the hit dice: Tough +2 per character level; Dwarven Toughness +1 per character level;
// Draconic Sorcery (2024: +3 at Sorcerer 3, +1 per Sorcerer level after) = the Sorcerer level once it is chosen.
export function extraHitPoints(ch) {
  const total = level(ch);
  let hp = 0;
  if (hasFeat(ch, 'Tough')) hp += 2 * total;
  if (hasFeat(ch, 'Boon of Fortitude')) hp += 40;   // Epic Boon: Hit Point maximum +40
  const traits = ((ch.derived && ch.derived.traits) || []).map(norm);
  if (traits.includes('dwarven toughness') || (!traits.length && norm(ch.species && ch.species.name) === 'dwarf')) hp += total;
  for (const c of ch.classes || []) {
    if (norm(c.name) === 'sorcerer' && c.subclass && /^draconic/i.test(c.subclass.name || '')) hp += Number(c.level) || 0;
  }
  return hp;
}

// Alert (2024): add your proficiency bonus to initiative.
export function alertBonus(ch) {
  if (!hasFeat(ch, 'Alert')) return 0;
  return Number(ch.derived && ch.derived.proficiencyBonus) || proficiencyBonus(level(ch));
}

// Speed cc adds: Monk Unarmored Movement (+10 ft at 2, +15 at 6, +20 at 10, +25 at 14, +30 at 18) and Barbarian Fast
// Movement (+10 ft from 5). Both apply without armor (heavy armor for the Barbarian); the sheet's speed is the usual one.
export function speedBonus(ch) {
  const monk = classLevel(ch, 'Monk');
  const barb = classLevel(ch, 'Barbarian');
  const monkFt = monk >= 18 ? 30 : monk >= 14 ? 25 : monk >= 10 ? 20 : monk >= 6 ? 15 : monk >= 2 ? 10 : 0;
  // Feats: Speedy +10 ft, Boon of Speed +30 ft (Epic Boon), Transmuted Anatomy +5 ft.
  const feats = (hasFeat(ch, 'Speedy') ? 10 : 0) + (hasFeat(ch, 'Boon of Speed') ? 30 : 0) + (hasFeat(ch, 'Transmuted Anatomy') ? 5 : 0);
  return monkFt + (barb >= 5 ? 10 : 0) + feats;
}

// A species' lineage or legacy (5etools _versions, "Elf; Wood Elf Lineage") that a version text means: the wizard's
// "Wood Elf Lineage" and a sheet's "Wood Elf" are the same one. → the version's data, or null.
const VERSION_WORDS = /\b(lineage|legacy|ancestry)\b/g;
const versionKey = (s) => norm(s).replace(VERSION_WORDS, '').replace(/\s+/g, ' ').trim();
export const versionShort = (name) => String(name || '').split(';').slice(1).join(';').trim() || String(name || '');
export function lineageOf(speciesData, text) {
  const t = versionKey(text);
  if (!t) return null;
  return ((speciesData && speciesData._versions) || []).find((v) => v && typeof v.name === 'string' && versionKey(versionShort(v.name)) === t) || null;
}
// Walking speed: the species' own, or its lineage's when that sets one (2024 Wood Elf: 35 ft). → { base, speed }
const walkOf = (sp) => (typeof sp === 'number' ? sp : sp && typeof sp.walk === 'number' ? sp.walk : null);
export function speciesSpeed(speciesData, versionText) {
  const base = walkOf(speciesData && speciesData.speed) ?? 30;
  const v = lineageOf(speciesData, versionText);
  return { base, speed: (v && walkOf(v.speed)) ?? base };
}

// What a chosen feature option gives that cc writes on the character, read from its rules text (the data has no
// fields for it): "proficiency with Martial weapons" and "training with Heavy armor" (Protector, Warden), "one extra
// cantrip from the Cleric spell list" (Thaumaturge, Magician). Other benefits stay in the feature's text.
// → { armor: ['heavy'], weapons: ['martial'], cantrips: 1 }
const COUNT_WORDS = { one: 1, two: 2, three: 3, an: 1, a: 1 };
export function featureOptionEffects(text) {
  const t = String(text || '').toLowerCase();
  const out = { armor: [], weapons: [], cantrips: 0 };
  for (const m of t.matchAll(/(?:proficiency|training) with ((?:(?:simple|martial|light|medium|heavy)(?: weapons| armor)?(?:,? and |, | or )?)+)/g)) {
    const words = m[1];
    for (const w of ['simple', 'martial']) if (new RegExp(`\\b${w}\\b(?=[^.]*weapons)`).test(words) && words.includes('weapon')) out.weapons.push(w);
    for (const a of ['light', 'medium', 'heavy']) if (new RegExp(`\\b${a}\\b`).test(words) && words.includes('armor')) out.armor.push(a);
  }
  const c = t.match(/know (one|two|three|an?) extra cantrips?/);
  if (c) out.cantrips = COUNT_WORDS[c[1]] || 1;
  out.armor = [...new Set(out.armor)];
  out.weapons = [...new Set(out.weapons)];
  return out;
}

// Feat choices a class gives at a class level besides the ASI and the Epic Boon (2024: the Fighting Style feat,
// from the class data's featProgression). → [{ name, count, categories }]
export function featChoicesAt(classData, lvl) {
  return ((classData && classData.featProgression) || [])
    .filter((fp) => fp && fp.progression && Number(fp.progression[lvl]) > 0 && !/epic boon/i.test(fp.name || ''))
    .map((fp) => ({ name: fp.name, count: Number(fp.progression[lvl]), categories: [].concat(fp.category || []) }));
}

// Does a class at this level have a Fighting Style (so Fighting Style feats qualify at ASI levels)?
export function hasFightingStyle(classData, lvl) {
  return ((classData && classData.featProgression) || []).some((fp) => /fighting style/i.test(fp.name || '')
    && Object.keys(fp.progression || {}).some((k) => Number(k) <= lvl));
}

// Weapon Mastery: how many kinds of weapons at a class level (the class data's itemMasteriesProgression).
export function masteryCount(classData, lvl) {
  const p = (classData && classData.itemMasteriesProgression) || null;
  if (!p) return 0;
  let n = 0;
  for (const [k, v] of Object.entries(p)) if (Number(k) <= lvl) n = Math.max(n, Number(v) || 0);
  return n;
}

// The Weapon Mastery line written with the features: "Weapon Mastery: Longsword (Sap), Handaxe (Vex)".
export function masteryLine(ch) {
  const list = ch.weaponMastery || [];
  return list.length ? `Weapon Mastery: ${list.map((w) => `${w.name}${w.mastery ? ` (${w.mastery})` : ''}`).join(', ')}` : '';
}

// Feat prerequisites (5etools `prerequisite`: any one entry, every key in it). who: { level (the character's level
// after this level up), scores, spellcaster, armor: ['light', …], features: Set(lower names), feats: Set(lower) }.
// → { ok, why }
export function featQualifies(f, who) {
  const alts = (f && f.prerequisite) || [];
  if (!alts.length) return { ok: true, why: '' };
  const why = [];
  for (const p of alts) {
    const miss = [];
    if (p.level !== undefined) {
      const lv = typeof p.level === 'object' ? Number(p.level.level) : Number(p.level);
      if (who.level < lv) miss.push(`level ${lv}`);
    }
    if (Array.isArray(p.ability) && p.ability.length) {
      const okAbility = p.ability.some((o) => Object.entries(o).every(([a, v]) => (who.scores[a] || 0) >= Number(v)));
      if (!okAbility) miss.push(p.ability.map((o) => Object.entries(o).map(([a, v]) => `${a.toUpperCase()} ${v}`).join(' and ')).join(' or '));
    }
    if (p.spellcasting2020 || p.spellcasting || p.spellcastingFeature) {
      if (!who.spellcaster) miss.push('the Spellcasting or Pact Magic feature');
    }
    if (Array.isArray(p.proficiency)) {
      for (const pr of p.proficiency) {
        if (pr.armor && !who.armor.some((a) => norm(a).startsWith(norm(pr.armor)))) miss.push(`${pr.armor} armor training`);
        if (pr.weapon && !who.weapons.some((w) => norm(w).startsWith(norm(pr.weapon)))) miss.push(`${pr.weapon} weapon proficiency`);
      }
    }
    if (Array.isArray(p.feature) && !p.feature.some((n) => who.features.has(norm(n)))) miss.push(`the ${p.feature.join(' or ')} feature`);
    if (Array.isArray(p.feat) && !p.feat.some((n) => who.feats.has(norm(String(n).split('|')[0])))) miss.push(`the ${p.feat.map((n) => String(n).split('|')[0]).join(' or ')} feat`);
    if (!miss.length) return { ok: true, why: '' };
    why.push(miss.join(', '));
  }
  return { ok: false, why: `Needs ${why.join('; or ')}` };
}

// The highest level of spell slot a character has (2024 multiclass rule): caster levels added up (full = class level,
// half = half rounded up, third = a third rounded down), and Pact Magic's slot level on its own.
// entries: [{ progression: 'full' | 'half' | 'artificer' | '1/3' | 'pact', level }]. A single class uses its own table.
export function spellSlotLevel(entries) {
  const casters = entries.filter((e) => e.progression && e.progression !== 'pact' && e.level > 0);
  let slot = 0;
  if (casters.length === 1) {
    const e = casters[0];
    slot = e.progression === 'full' ? Math.min(9, Math.ceil(e.level / 2))
      : e.progression === 'half' || e.progression === 'artificer' ? Math.min(5, Math.ceil(e.level / 4))
        : e.progression === '1/3' ? (e.level < 3 ? 0 : Math.min(4, Math.floor((e.level + 5) / 6))) : 0;
  } else if (casters.length > 1) {
    const cl = casters.reduce((n, e) => n + (e.progression === 'full' ? e.level : e.progression === '1/3' ? Math.floor(e.level / 3) : Math.ceil(e.level / 2)), 0);
    slot = cl ? Math.min(9, Math.ceil(cl / 2)) : 0;
  }
  const pact = entries.filter((e) => e.progression === 'pact').reduce((n, e) => n + e.level, 0);
  return Math.max(slot, pact ? Math.min(5, Math.ceil(pact / 2)) : 0);
}
