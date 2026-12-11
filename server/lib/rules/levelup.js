// Written by Irmak Hakman — 2026-12-11 11:51
// Level up (2024 rules): what the next level offers for a character in a campaign, and applying the chosen options.

import crypto from 'node:crypto';
import { extraHitPoints, alertBonus, speedBonus, featChoicesAt, hasFightingStyle, masteryCount, featQualifies, spellSlotLevel, featureOptionEffects } from './features.js';
import { ABILITIES, ABILITY_NAMES, mod, proficiencyBonus, averageHitDie, levelUpHp, entriesText, skillName, plain } from './core.js';
import { readSettings, allowedBookCodes } from '../../routes/settings.js';
import { shownHomebrew } from '../../routes/homebrew.js';
import { toolLists, featGrants, checkFeatPicks, splitTools } from './featgrants.js';
import { languageList, matchLanguages, splitLanguages, joinLanguages, featLanguageGrant, classLanguageGrant, checkLanguageGrants } from './languages.js';

function rows(db, type, codes, where = '', args = []) {
  if (!codes.length) return [];
  return db.prepare(`SELECT data_json FROM entities WHERE type = ? AND source IN (${codes.map(() => '?').join(',')}) ${where} ORDER BY name`)
    .all(type, ...codes, ...args).map((r) => JSON.parse(r.data_json));
}

// Highest spell level a class can prepare at a class level, from its caster progression.
export function maxSpellLevel(progression, level) {
  if (progression === 'full') return Math.min(9, Math.ceil(level / 2));
  if (progression === 'half' || progression === 'artificer') return Math.min(5, Math.ceil(level / 4));
  // Eldritch Knight / Arcane Trickster (2024): 1st-level spells at 3, 2nd at 7, 3rd at 13, 4th at 19.
  if (progression === '1/3') return level < 3 ? 0 : Math.min(4, Math.floor((level + 5) / 6));
  if (progression === 'pact') return Math.min(5, Math.ceil(level / 2));
  return 0;
}

// multiclassing.requirements: { int: 13 } or { or: [{ str: 13, dex: 13 }] } (any one of them).
// Derived form (anyOf): one of the alternatives, each needing all its scores.
export function meetsRequirement(req, scores) {
  if (!req) return true;
  if (req.anyOf) return req.anyOf.some((alt) => Object.entries(alt).every(([k, v]) => (scores[k] || 0) >= v));
  const all = Object.entries(req).filter(([k]) => k !== 'or').every(([k, v]) => (scores[k] || 0) >= v);
  const any = !req.or || req.or.some((alt) => Object.entries(alt).some(([k, v]) => (scores[k] || 0) >= v));
  return all && any;
}
const reqText = (req) => (!req ? '' : req.anyOf
  ? req.anyOf.map((alt) => Object.entries(alt).map(([k, v]) => `${ABILITY_NAMES[k]} ${v}`).join(' and ')).join(' or ')
  : [
    ...Object.entries(req).filter(([k]) => k !== 'or').map(([k, v]) => `${ABILITY_NAMES[k]} ${v}`),
    ...(req.or || []).map((alt) => Object.entries(alt).map(([k, v]) => `${ABILITY_NAMES[k]} ${v}`).join(' or ')),
  ].join(', '));

// The class's own requirement, or (2024 rule, when the data leaves it empty) 13 in its primary ability:
// primaryAbility [{ str: true }, { dex: true }] = Strength or Dexterity; [{ dex: true, wis: true }] = both.
export function requirementOf(classData) {
  const req = classData && classData.multiclassing && classData.multiclassing.requirements;
  if (req && Object.keys(req).length) return req;
  const prim = (classData && classData.primaryAbility) || [];
  if (!prim.length) return null;
  return { anyOf: prim.map((o) => Object.fromEntries(Object.keys(o).filter((k) => o[k]).map((k) => [k, 13]))) };
}

// A class's feature reference ("Divine Order|Cleric|XPHB|1" or { classFeature: … }) → { name, level }.
const featureRef = (r) => { const p = String(typeof r === 'object' && r ? r.classFeature : r).split('|'); return { name: p[0], level: Number(p[3]) }; };

// The choices inside a feature's text: 5etools "options" blocks of class features (Divine Order: Protector or
// Thaumaturge). → [{ count, names }]
function optionBlocks(entries) {
  const out = [];
  const walk = (e) => {
    if (Array.isArray(e)) { e.forEach(walk); return; }
    if (!e || typeof e !== 'object') return;
    if (e.type === 'options' && Array.isArray(e.entries)) {
      const names = e.entries.filter((x) => x && x.type === 'refClassFeature').map((x) => featureRef(x.classFeature).name);
      if (names.length) out.push({ count: Number(e.count) || 1, names });
    }
    walk(e.entries); walk(e.items);
  };
  walk(entries);
  return out;
}

// The features a class gains at a class level: only the class's own list (classFeatures). The option features the
// data keeps beside them (Cleric 1: Protector, Thaumaturge) are choices, not features of their own; a bare list of
// options ("Eldritch Invocation Options") is no feature either. Without a list, every feature of that level.
function topClassFeatures(db, codes, cls, level) {
  const top = Array.isArray(cls.classFeatures)
    ? new Set(cls.classFeatures.map(featureRef).filter((r) => r.level === level).map((r) => r.name.toLowerCase())) : null;
  return rows(db, 'classFeature', codes, `AND json_extract(data_json, '$.className') = ? AND json_extract(data_json, '$.level') = ?`, [cls.name, level])
    .filter((f) => !f.classSource || f.classSource === cls.source)
    .filter((f) => (top ? top.has(f.name.toLowerCase()) : true) && !/\boptions$/i.test(f.name));
}
export function classFeaturesAt(db, codes, cls, level) {
  return topClassFeatures(db, codes, cls, level).map((f) => ({ name: f.name, text: entriesText(f.entries).join(' ').slice(0, 600) }));
}

// Does an optional feature (Eldritch Invocation) qualify at this class level? Only when it has no prerequisite or
// one of its prerequisites asks for nothing but a level (of this class) the character has.
function optionalQualifies(of, cls, classLevel) {
  const alts = of.prerequisite || [];
  if (!alts.length) return true;
  return alts.some((p) => Object.keys(p).every((k) => k === 'level') && (() => {
    const lv = typeof p.level === 'object' ? Number(p.level.level) : Number(p.level);
    const forClass = typeof p.level === 'object' && p.level.class ? p.level.class.name : null;
    return lv <= classLevel && (!forClass || forClass === cls.name);
  })());
}

// The choices a class's features ask for at a class level: an option of a feature (Divine Order, Primal Order) and
// optional features the class gains (optionalfeatureProgression: Eldritch Invocations). Each option carries its
// text and the effects cc applies (featureOptionEffects). → [{ key, label, count, options: [{ name, source, text, effects }] }]
export function classFeatureChoices(db, codes, cls, level) {
  const out = [];
  const subs = rows(db, 'classFeature', codes, `AND json_extract(data_json, '$.className') = ? AND json_extract(data_json, '$.level') = ?`, [cls.name, level])
    .filter((f) => !f.classSource || f.classSource === cls.source);
  for (const f of topClassFeatures(db, codes, cls, level)) {
    for (const b of optionBlocks(f.entries)) {
      const options = b.names.map((n) => subs.find((x) => x.name === n)).filter(Boolean).map((x) => {
        const text = entriesText(x.entries).join(' ');
        return { name: x.name, source: x.source, text: text.slice(0, 1200), effects: featureOptionEffects(text) };
      });
      if (options.length) out.push({ key: f.name, label: f.name, count: Math.min(b.count, options.length), options });
    }
  }
  for (const p of cls.optionalfeatureProgression || []) {
    const at = (l) => (l < 1 ? 0 : Array.isArray(p.progression) ? Number(p.progression[l - 1]) || 0 : Number(Object.entries(p.progression || {}).filter(([k]) => Number(k) <= l).sort((x, y) => Number(x[0]) - Number(y[0])).pop()?.[1]) || 0);
    const count = at(level) - at(level - 1);
    if (count <= 0) continue;
    const types = new Set(p.featureType || []);
    const options = rows(db, 'optionalFeature', codes)
      .filter((x) => (x.featureType || []).some((t) => types.has(t)) && optionalQualifies(x, cls, level))
      .map((x) => { const text = entriesText(x.entries).join(' '); return { name: x.name, source: x.source, text: text.slice(0, 1200), effects: featureOptionEffects(text) }; });
    if (options.length) out.push({ key: p.name, label: p.name, count: Math.min(count, options.length), options, optional: true });
  }
  return out;
}

// Checks feature choices (draft.featureChoices: { key: [names] }) against what the class asks. → { errors, picks:
// [{ key, names, options }] } with the chosen option objects.
export function checkFeatureChoices(choices, picked) {
  const errors = [];
  const picks = [];
  const given = picked && typeof picked === 'object' ? picked : {};
  for (const c of choices || []) {
    const names = Array.isArray(given[c.key]) ? given[c.key].map(String) : [];
    const options = names.map((n) => c.options.find((o) => o.name === n));
    if (names.length !== c.count || new Set(names).size !== names.length || options.some((o) => !o)) {
      errors.push(`${c.label}: choose ${c.count === 1 ? 'one option' : `${c.count} options`}.`);
    } else picks.push({ key: c.key, names, options });
  }
  return { errors, picks };
}

// The feature line with its choice: "Cleric 1: Divine Order (Protector)".
export function featureLinesWithChoices(className, level, features, picks) {
  const lines = features.map((f) => {
    const p = picks.find((x) => x.key === f.name);
    return featureLine(className, level, p ? `${f.name} (${p.names.join(', ')})` : f.name);
  });
  // A choice whose name is no feature of this level (an optional feature list named otherwise) gets its own line.
  for (const p of picks) if (!features.some((f) => f.name === p.key)) lines.push(featureLine(className, level, `${p.key} (${p.names.join(', ')})`));
  return lines;
}

function subclassFeaturesAt(db, codes, cls, sub, level) {
  if (!sub) return [];
  return rows(db, 'subclassFeature', codes, `AND json_extract(data_json, '$.className') = ? AND json_extract(data_json, '$.level') = ?`, [cls.name, level])
    .filter((f) => f.subclassShortName === sub.shortName && f.subclassSource === sub.source)
    .map((f) => ({ name: f.name, text: entriesText(f.entries).join(' ').slice(0, 600) }));
}

// The feature line cc writes for a class or subclass feature: "Sorcerer 1: Innate Sorcery".
export const featureLine = (className, level, name) => `${className} ${level}: ${name}`;

// Class and subclass features a character has by its class levels that cc's copy does not list (characters built
// before 0.7.1 lack their level-1 class features). Only characters built in cc: a character from char-sheet keeps
// its earlier features in the sheet's own text. → lines in class and level order ([] when nothing is missing).
export function missingFeatures(db, campaignId, ch) {
  if (!ch || ch.importedFromSheet || ch.adopted || !Array.isArray(ch.classes)) return [];
  const codes = allowedBookCodes(db, readSettings(db, campaignId));
  const have = ((ch.derived && ch.derived.features) || []).map((l) => String(l).trim().toLowerCase());
  // "Cleric 1: Divine Order" is there when the line, or the line with its choice ("… (Protector)"), is.
  const has = (line) => { const l = line.toLowerCase(); return have.some((h) => h === l || h.startsWith(`${l} (`)); };
  const classes = rows(db, 'class', codes);
  const out = [];
  for (const c of ch.classes) {
    if (!c || !c.name) continue;
    const data = classes.find((x) => x.name === c.name && (!c.source || x.source === c.source)) || c;
    for (let lvl = 1; lvl <= (Number(c.level) || 0); lvl++) {
      const fs = [...classFeaturesAt(db, codes, data, lvl), ...subclassFeaturesAt(db, codes, data, c.subclass, lvl)];
      for (const f of fs) {
        const line = featureLine(c.name, lvl, f.name);
        if (!has(line) && !out.includes(line)) out.push(line);
      }
    }
  }
  return out;
}

// Feature choices a character built in cc has not made (characters built before 0.7.1: Divine Order, Primal Order,
// Eldritch Invocations). A choice is made when ch.featureChoices holds it or its feature line names it
// ("Cleric 1: Divine Order (Protector)"). Options already taken for the same feature are left out. For options that
// give extra cantrips, the class's cantrips the character does not know yet (cantripList).
// → [{ id: 'Cleric|1|Divine Order', className, level, key, label, count, options, cantripList }]
export function missingChoices(db, campaignId, ch) {
  if (!ch || ch.importedFromSheet || ch.adopted || !Array.isArray(ch.classes)) return [];
  const codes = allowedBookCodes(db, readSettings(db, campaignId));
  const lines = ((ch.derived && ch.derived.features) || []).map((l) => String(l).toLowerCase());
  const made = ch.featureChoices || [];
  const classes = rows(db, 'class', codes);
  const known = new Set([...(ch.spells?.cantrips || []), ...(ch.spells?.prepared || []), ...(ch.spells?.known || []), ...(ch.spells?.granted || [])].map((s) => String(s.name).toLowerCase()));
  let spells = null;
  const out = [];
  for (const c of ch.classes) {
    const data = c && classes.find((x) => x.name === c.name && (!c.source || x.source === c.source));
    if (!data) continue;
    for (let lvl = 1; lvl <= (Number(c.level) || 0); lvl++) {
      for (const choice of classFeatureChoices(db, codes, data, lvl)) {
        const done = made.some((m) => m.className === c.name && Number(m.level) === lvl && m.feature === choice.key)
          || lines.some((l) => l.startsWith(`${featureLine(c.name, lvl, choice.key)} (`.toLowerCase()));
        if (done) continue;
        const taken = new Set(made.filter((m) => m.className === c.name && m.feature === choice.key).flatMap((m) => m.picks || []));
        const options = choice.options.filter((o) => !taken.has(o.name));
        if (!options.length) continue;
        let cantripList = null;
        if (options.some((o) => o.effects && o.effects.cantrips)) {
          spells = spells || rows(db, 'spell', codes);
          cantripList = spells.filter((s) => (s.level ?? 9) === 0 && (s._classes || []).some((k) => k.name === c.name) && !known.has(s.name.toLowerCase()))
            .map((s) => ({ name: s.name, source: s.source }));
        }
        out.push({ ...choice, id: `${c.name}|${lvl}|${choice.key}`, className: c.name, level: lvl, count: Math.min(choice.count, options.length), options, cantripList });
      }
    }
  }
  return out;
}

// Adds what missingFeatures and missingChoices found to a copy of the character. body: { choices: { id: [names] },
// cantrips: { id: [{ name, source }] } } (every choice must be made). → { errors, character, changes }
export function addMissingFeatures(db, campaignId, ch, body = {}) {
  const lines = missingFeatures(db, campaignId, ch);
  const choices = missingChoices(db, campaignId, ch);
  const errors = [];
  const next = JSON.parse(JSON.stringify(ch));
  const feats = [...(next.derived.features || [])];
  const changes = [];
  const added = [];
  for (const choice of choices) {
    const fc = checkFeatureChoices([choice], { [choice.key]: (body.choices || {})[choice.id] });
    if (fc.errors.length) { errors.push(`${choice.className} ${choice.level}: ${fc.errors[0]}`); continue; }
    const pick = fc.picks[0];
    // Several levels of the same feature at once (Eldritch Invocations at 1, 2 and 5): no option twice.
    const before = new Set((next.featureChoices || []).filter((m) => m.className === choice.className && m.feature === choice.key).flatMap((m) => m.picks || []));
    const twice = pick.names.find((n) => before.has(n));
    if (twice) { errors.push(`${choice.className} ${choice.level}: ${twice} is chosen already.`); continue; }
    const line = featureLine(choice.className, choice.level, `${choice.key} (${pick.names.join(', ')})`);
    // The bare line ("Cleric 1: Divine Order") becomes the one with the choice; a missing one is added.
    const bare = featureLine(choice.className, choice.level, choice.key).toLowerCase();
    const i = feats.findIndex((l) => String(l).toLowerCase() === bare);
    const j = lines.findIndex((l) => l.toLowerCase() === bare);
    if (i >= 0) { changes.push({ label: 'Feature', before: feats[i], after: line }); feats[i] = line; }
    else { if (j >= 0) lines.splice(j, 1); added.push(line); }
    next.featureChoices = [...(next.featureChoices || []), { className: choice.className, level: choice.level, feature: choice.key, picks: pick.names }];
    for (const o of pick.options) {
      const e = o.effects || {};
      const armor = addTraining(next.derived.armor, e.armor || []);
      const weapons = addTraining(next.derived.weapons, e.weapons || []);
      if (armor.length !== (next.derived.armor || []).length) changes.push({ label: 'Armor training', before: (next.derived.armor || []).join(', '), after: armor.join(', ') });
      if (weapons.length !== (next.derived.weapons || []).length) changes.push({ label: 'Weapon proficiency', before: (next.derived.weapons || []).join(', '), after: weapons.join(', ') });
      next.derived.armor = armor;
      next.derived.weapons = weapons;
      if (e.cantrips) {
        const want = (body.cantrips || {})[choice.id];
        const got = (Array.isArray(want) ? want : []).map((s) => (choice.cantripList || []).find((x) => x.name === (s && s.name) && x.source === (s && s.source))).filter(Boolean);
        if (got.length !== e.cantrips || new Set(got.map((s) => s.name)).size !== got.length) { errors.push(`${o.name}: choose ${e.cantrips} ${choice.className} cantrip${e.cantrips > 1 ? 's' : ''}.`); continue; }
        next.spells = { ...next.spells, cantrips: [...(next.spells.cantrips || []), ...got] };
        changes.push({ label: 'New cantrip', before: '', after: got.map((s) => s.name).join(', ') });
      }
    }
  }
  next.derived.features = [...lines, ...added, ...feats];
  return { errors, character: next, changes: [...[...lines, ...added].map((l) => ({ label: 'New feature', before: '', after: l })), ...changes] };
}

// Does the class gain its subclass at this level? (classFeatures entries flagged gainSubclassFeature)
function gainsSubclassAt(classData, level) {
  return (classData.classFeatures || []).some((f) => typeof f === 'object' && f.gainSubclassFeature && Number(String(f.classFeature).split('|')[3]) === level
    && !String(f.classFeature).toLowerCase().includes('feature'));
}
function firstSubclassLevel(classData) {
  const lv = (classData.classFeatures || []).filter((f) => typeof f === 'object' && f.gainSubclassFeature).map((f) => Number(String(f.classFeature).split('|')[3]));
  return lv.length ? Math.min(...lv) : 3;
}

// ── Spellcasting from a class or a subclass ────────────────────────────────

// The class a subclass takes its spell list from: additionalSpells.expanded {"3": [{ all: "level=0|class=Wizard" }]}.
function expandedListClass(sub) {
  for (const a of (sub && sub.additionalSpells) || []) {
    for (const list of Object.values(a.expanded || {})) {
      for (const x of list) {
        const m = typeof x === 'object' && typeof x.all === 'string' && x.all.match(/class=([^|]+)/i);
        if (m) return m[1].replace(/\b\w/g, (c) => c.toUpperCase());
      }
    }
  }
  return null;
}

// New cantrips / prepared spells at a class level, the highest spell level, and which class list to choose from.
// The class's own casting wins; a class without it can cast through its subclass (Eldritch Knight, Arcane Trickster).
export function spellConfig(cls, sub, lvl) {
  const src = cls.casterProgression ? cls : (sub && sub.casterProgression ? sub : null);
  if (!src) return { caster: false, cantrips: 0, prepared: 0, maxLevel: 0, ability: null, listClass: cls.name };
  const at = (arr, l) => (l >= 1 ? (arr || [])[l - 1] || 0 : 0);
  const cNow = at(src.cantripProgression, lvl), pNow = at(src.preparedSpellsProgression || src.spellsKnownProgression, lvl);
  return {
    caster: !!(cNow || pNow),
    cantrips: Math.max(0, cNow - at(src.cantripProgression, lvl - 1)),
    prepared: Math.max(0, pNow - at(src.preparedSpellsProgression || src.spellsKnownProgression, lvl - 1)),
    maxLevel: maxSpellLevel(src.casterProgression, lvl),
    ability: src.spellcastingAbility || null,
    listClass: src === cls ? cls.name : (expandedListClass(sub) || cls.name),
    fromSubclass: src !== cls ? sub.name : null,
  };
}

// Spells a subclass grants outright (always prepared) for class levels from..to:
// additionalSpells.prepared / .known {"3": ["aid|xphb", …]}. Choices ({ choose: … }) are not granted here.
export function grantedSpells(sub, from, to, spellIndex) {
  const out = [];
  for (const a of (sub && sub.additionalSpells) || []) {
    for (const kind of ['prepared', 'known']) {
      for (const [lv, list] of Object.entries(a[kind] || {})) {
        const n = Number(lv);
        if (!Number.isInteger(n) || n < from || n > to) continue;
        for (const ref of list) {
          if (typeof ref !== 'string') continue;
          const [name, src] = ref.split('|');
          const hit = spellIndex.find((s) => s.name.toLowerCase() === name.toLowerCase() && (!src || s.source.toLowerCase() === src.toLowerCase()))
            || spellIndex.find((s) => s.name.toLowerCase() === name.toLowerCase());
          out.push({ name: hit ? hit.name : name.replace(/\b\w/g, (c) => c.toUpperCase()), source: hit ? hit.source : (src || '').toUpperCase(), level: hit ? hit.level || 0 : null, from: sub.name });
        }
      }
    }
  }
  return out;
}

// ── Skills and expertise ───────────────────────────────────────────────────

const NUM = { one: 1, two: 2, three: 3, four: 4 };

// { choose: { from, count } } / { any: n } → { count, from (null = any skill) }.
function skillChoiceOf(list) {
  const first = (list || [])[0];
  if (!first) return null;
  if (first.any) return { count: first.any, from: null };
  if (first.choose) return { count: first.choose.count || 1, from: (first.choose.from || []).map(skillName).filter(Boolean) };
  return null;
}

// Expertise a feature grants, read from its text: "Expertise in two of your skill proficiencies", "Expertise in one
// of the following skills: Arcana, History, …". later: counts from "At <Class> level N, … two more" lines.
export function expertiseFrom(features, later = 0) {
  let count = 0;
  let from = null;
  const listOf = (s) => s.split(/,\s*|\s+or\s+/).map((x) => skillName(x.replace(/^(or|and)\s+/i, '').trim())).filter(Boolean);
  let found = false;
  for (const f of features) {
    const t = f.text || '';
    // "Expertise in two of your skill proficiencies" / "Expertise in one of the following skills: …"
    const m = t.match(/Expertise\b[^.]*?\bin\s+(one|two|three|four)\b[^.]*?skill/i);
    // "Choose one of the following skills in which you have proficiency: Arcana, … You have Expertise in the chosen skill."
    const c = t.match(/Choose (one|two|three|four) of the following skills[^:]*:\s*([^.]+)\.[^.]*\bExpertise\b/i);
    // "Choose one of your skill proficiencies with which you lack Expertise. You gain Expertise in that skill." (Ranger)
    const y = t.match(/Choose (one|two|three|four) of your skill proficiencies[^.]*\.\s*You gain Expertise/i);
    if (m && !/\bmore\b/.test(m[0])) {
      count += NUM[m[1].toLowerCase()];
      found = true;
      const list = t.match(/following skills?:\s*([^.]+)/i);
      if (list) from = listOf(list[1]);
    } else if (c) {
      count += NUM[c[1].toLowerCase()];
      found = true;
      from = listOf(c[2]);
    } else if (y) {
      count += NUM[y[1].toLowerCase()];
      found = true;
    }
  }
  // "At Rogue level 6, … two more" in an earlier feature counts only when no feature at this level says it itself.
  if (!found) count += later;
  return count ? { count, from } : null;
}

// "At Rogue level 6, you gain Expertise in two more of your skill proficiencies" inside an earlier feature.
function laterExpertise(db, codes, cls, lvl) {
  let n = 0;
  for (const f of rows(db, 'classFeature', codes, `AND json_extract(data_json, '$.className') = ?`, [cls.name])) {
    if (f.classSource && f.classSource !== cls.source) continue;
    const t = entriesText(f.entries).join(' ');
    const re = /At [A-Za-z]+ level (\d+), you gain Expertise in (one|two|three|four) more/gi;
    let m;
    while ((m = re.exec(t))) if (Number(m[1]) === lvl && f.level < lvl) n += NUM[m[2].toLowerCase()];
  }
  return n;
}

// Skills / expertise a feat grants: skillProficiencies [{ any: 1 }], skillToolLanguageProficiencies (Skilled:
// three skills or tools), expertise [{ anyProficientSkill: 1 }].
export function featSkills(f) {
  let skills = skillChoiceOf(f.skillProficiencies);
  const stl = (f.skillToolLanguageProficiencies || [])[0];
  if (!skills && stl && Array.isArray(stl.choose)) {
    const c = stl.choose.find((x) => (x.from || []).includes('anySkill'));
    if (c) skills = { count: c.count || 1, from: null, orTools: (c.from || []).includes('anyTool') };
  }
  // Keen Mind, Observant: "if you already have proficiency in it, you gain Expertise in it".
  if (skills && /already have proficiency in it, you gain Expertise/i.test(entriesText(f.entries).join(' '))) skills.orExpertise = true;
  // Fixed skills (Boon of Skill: every skill): { athletics: true, … } without a choice.
  const first = (f.skillProficiencies || [])[0];
  const fixed = first && !first.choose && !first.any ? Object.keys(first).filter((k) => first[k] === true).map(skillName).filter(Boolean) : [];
  const exp = (f.expertise || [])[0];
  const expertise = exp && exp.anyProficientSkill ? { count: exp.anyProficientSkill, from: null } : null;
  // Fixed Expertise (Boon of Terror: Intimidation).
  const expertiseFixed = exp && !exp.anyProficientSkill ? Object.keys(exp).filter((k) => exp[k] === true).map(skillName).filter(Boolean) : [];
  return skills || expertise || fixed.length || expertiseFixed.length ? { skills, expertise, fixed, expertiseFixed } : null;
}

// Armor and weapon training a feat gives (Lightly / Moderately / Heavily Armored, Martial Weapon Training, Tavern
// Brawler), in the words the class data uses ('light', 'shield', 'martial', 'improvised').
export function featTraining(f) {
  const keys = (list) => Object.entries((list || [])[0] || {}).filter(([, v]) => v === true).map(([k]) => k);
  const armor = keys(f && f.armorProficiencies);
  const weapons = keys(f && f.weaponProficiencies);
  return armor.length || weapons.length ? { armor, weapons } : null;
}
// Adds training to a list unless it is there in any wording ("Light armor" covers 'light').
export function addTraining(list, keys) {
  const out = [...(list || [])];
  for (const k of keys) if (!out.some((x) => String(x).trim().toLowerCase().startsWith(k.toLowerCase()))) out.push(k);
  return out;
}

// Weapon Master (2024): the mastery property of one more kind of Simple or Martial weapon you are proficient with.
const isWeaponMaster = (f) => /^weapon master$/i.test((f && f.name) || '');
function proficientWith(weaponsTraining, w) {
  const t = (weaponsTraining || []).map((x) => String(x).toLowerCase());
  const cat = String(w.category || '').toLowerCase();
  // 'martial' / 'Martial weapons' count; "Martial weapons that have the Light property" (Monk, Rogue) does not.
  return t.some((x) => x === cat || x === `${cat} weapons`) || t.some((x) => x === w.name.toLowerCase() || x === `${w.name.toLowerCase()}s`);
}

// The highest spell slot level of a character (for the Adept feats' spells).
function slotLevelOf(ch, classes, subclasses) {
  return spellSlotLevel((ch.classes || []).map((k) => {
    const d = classes.find((c) => c.name === k.name && c.source === k.source) || {};
    const s = k.subclass && subclasses.find((x) => x.className === k.name && x.name === k.subclass.name && x.source === k.subclass.source);
    return { progression: d.casterProgression || (s && s.casterProgression) || null, level: Number(k.level) || 0 };
  }));
}

const ALL_SKILLS = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'];

export function levelUpOptions(db, campaignId, ch) {
  const settings = readSettings(db, campaignId);
  const codes = allowedBookCodes(db, settings);
  const classes = rows(db, 'class', codes);
  const scores = ch.abilities.scores;
  const total = ch.classes.reduce((n, c) => n + c.level, 0);
  if (total >= 20) return { settings, total, maxed: true };
  const conMod = mod(scores.con);
  const featsAll = rows(db, 'feat', codes);
  const homeFeats = shownHomebrew(db, campaignId, 'feat');
  const taken = new Set((ch.feats || []).map((f) => f.name));
  const lists = toolLists(db, codes);
  const weapons = rows(db, 'baseItem', codes).filter((w) => Array.isArray(w.mastery) && w.mastery.length)
    .map((w) => ({ name: w.name, source: w.source, mastery: String(w.mastery[0]).split('|')[0], category: w.weaponCategory || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const ownedMastery = new Set((ch.weaponMastery || []).map((w) => w.name.toLowerCase()));
  // Tools, spells (and, for feats without a skill rule of their own, skills-or-tools) a feat gives.
  const langList = languageList(db, codes);
  const knownLanguages = matchLanguages(ch.details && ch.details.languages, langList).known;
  const allSubs = rows(db, 'subclass', codes);
  // Tools, spells (and, for feats without a skill rule of their own, skills-or-tools), languages and a weapon mastery
  // a feat gives. slot: the spell slot level after this level up (the Adept feats' spells).
  const grantsOf = (f, lvl, slot) => {
    const g = featGrants(f, f.name, lists, lvl, slot) || { tools: { fixed: [], choose: null }, skillsOrTools: null, spells: null };
    if (featSkills(f) && featSkills(f).skills) g.skillsOrTools = null;
    g.languages = featLanguageGrant(f, langList);
    g.mastery = isWeaponMaster(f) ? { count: 1 } : null;
    return g.tools.fixed.length || g.tools.choose || g.skillsOrTools || g.spells || g.languages || g.mastery ? g : null;
  };

  const paths = [];
  for (const own of ch.classes) {
    const data = classes.find((c) => c.name === own.name && c.source === own.source);
    if (data) paths.push({ name: own.name, source: own.source, newClassLevel: own.level + 1, multiclass: false, ok: true, why: '' });
  }
  if (settings.multiclass) {
    const ownOk = ch.classes.every((own) => {
      const data = classes.find((c) => c.name === own.name && c.source === own.source);
      return meetsRequirement(requirementOf(data), scores);
    });
    for (const c of classes) {
      if (ch.classes.some((own) => own.name === c.name)) continue;
      const req = requirementOf(c);
      const ok = ownOk && meetsRequirement(req, scores);
      paths.push({ name: c.name, source: c.source, newClassLevel: 1, multiclass: true, ok, why: ok ? '' : `Needs ${reqText(req) || 'the requirements'}${ownOk ? '' : ' and 13 in your current class’s main ability'}` });
    }
  }

  const allSubclasses = rows(db, 'subclass', codes);
  const subEntity = (cls, s) => s && allSubclasses.find((x) => x.className === cls.name && x.classSource === cls.source && x.name === s.name && x.source === s.source);
  const spellIndex = rows(db, 'spell', codes);
  const proficient = new Set(ch.skills || []);
  const expert = new Set(ch.expertise || []);

  const detail = paths.filter((p) => p.ok).map((p) => {
    const data = classes.find((c) => c.name === p.name && c.source === p.source);
    const own = ch.classes.find((c) => c.name === p.name);
    const lvl = p.newClassLevel;
    const feats = classFeaturesAt(db, codes, data, lvl);
    const ownSub = own && own.subclass ? subEntity(data, own.subclass) : null;
    const ownSubFeats = subclassFeaturesAt(db, codes, data, own && own.subclass, lvl);
    // Per subclass that can be chosen at this level: its spellcasting, granted spells, features and expertise.
    const bySubclass = {};
    if (gainsSubclassAt(data, lvl) && !(own && own.subclass)) {
      for (const s of allSubclasses.filter((x) => x.className === data.name && x.classSource === data.source)) {
        const f = subclassFeaturesAt(db, codes, data, { shortName: s.shortName, source: s.source }, lvl);
        bySubclass[`${s.name}|${s.source}`] = {
          spells: spellConfig(data, s, lvl), granted: grantedSpells(s, 1, lvl, spellIndex),
          expertise: expertiseFrom(f), features: f,
        };
      }
    }
    const classExpertise = expertiseFrom([...feats, ...ownSubFeats], laterExpertise(db, codes, data, lvl));
    const mcSkills = p.multiclass ? skillChoiceOf(data.multiclassing && data.multiclassing.proficienciesGained && data.multiclassing.proficienciesGained.skills) : null;
    const asi = feats.some((f) => /ability score improvement/i.test(f.name));
    const boon = feats.some((f) => /epic boon/i.test(f.name));
    const subNow = gainsSubclassAt(data, lvl) && !(own && own.subclass);
    const subclasses = subNow ? rows(db, 'subclass', codes).filter((s) => s.className === data.name && s.classSource === data.source)
      .map((s) => ({ name: s.name, shortName: s.shortName, source: s.source })) : [];
    const sub = own && own.subclass;
    const cantripsNow = (data.cantripProgression || [])[lvl - 1] || 0;
    const cantripsBefore = lvl > 1 ? (data.cantripProgression || [])[lvl - 2] || 0 : 0;
    const prepNow = (data.preparedSpellsProgression || [])[lvl - 1] || 0;
    const prepBefore = lvl > 1 ? (data.preparedSpellsProgression || [])[lvl - 2] || 0 : 0;
    const faces = (data.hd && data.hd.faces) || 8;
    const featLevel = total + 1;
    // The character after this level (class level + 1), for the Adept feats' spells by spell slot level.
    const after = { classes: own ? ch.classes.map((k) => (k === own ? { ...k, level: lvl } : k)) : [...ch.classes, { name: data.name, source: data.source, level: 1 }] };
    const slotAfter = slotLevelOf(after, classes, allSubs);
    // Who the character is after this level, for feat prerequisites (2024): level, scores, spellcasting, armor and
    // weapon training, a Fighting Style.
    const fightingStyleNow = hasFightingStyle(data, lvl) || ch.classes.some((k) => hasFightingStyle(classes.find((x) => x.name === k.name && x.source === k.source), k.level));
    const who = {
      level: featLevel, scores,
      spellcaster: !!(ch.spells && ch.spells.ability) || !!data.casterProgression || ch.classes.some((k) => (classes.find((x) => x.name === k.name && x.source === k.source) || {}).casterProgression),
      armor: (ch.derived && ch.derived.armor) || [], weapons: (ch.derived && ch.derived.weapons) || [],
      features: new Set(fightingStyleNow ? ['fighting style'] : []), feats: new Set([...taken].map((n) => n.toLowerCase())),
    };
    const FS = ['FS', 'FS:P', 'FS:R'];
    // ASI levels (2024): the ASI, or another feat you qualify for: General and Origin feats, and Fighting Style feats
    // when you have that feature. The Epic Boon level: an Epic Boon or any other feat you qualify for.
    const cats = boon ? ['EB', 'G', 'O', ...(fightingStyleNow ? FS : [])] : ['G', 'O', ...(fightingStyleNow ? FS : [])];
    // "Ability Score Improvement" is itself a feat in the 2024 data; it is the main option, not an "other feat".
    const featOptions = !asi && !boon ? [] : [
      ...featsAll.filter((f) => cats.includes(f.category) && !/^ability score improvement$/i.test(f.name) && (f.repeatable || !taken.has(f.name)) && featQualifies(f, who).ok)
        .map((f) => ({ name: f.name, source: f.source, homemade: false, category: f.category, prerequisite: prereqText(f), text: entriesText(f.entries).join('\n'), ability: featAbility(f.ability), skills: featSkills(f), grants: grantsOf(f, featLevel, slotAfter), training: featTraining(f) })),
      ...homeFeats.filter((f) => (boon ? f.category === 'EB' : f.category === 'G') && f.minLevel <= featLevel && (f.repeatable || !taken.has(f.name)))
        .map((f) => ({ name: f.name, source: 'Homemade', homemade: true, prerequisite: f.prerequisite, text: f.benefits || '', ability: homeFeatAbility(f, boon) })),
    ];
    return {
      name: p.name, source: p.source, newClassLevel: lvl, multiclass: p.multiclass,
      hp: { faces, average: averageHitDie(faces), conMod, firstLevel: false },
      features: [...feats, ...ownSubFeats],
      subclassChoice: subNow ? { title: data.subclassTitle || 'Subclass', options: subclasses } : null,
      firstSubclassLevel: firstSubclassLevel(data),
      asi, boon, featsAllowed: settings.feats, featOptions,
      // Spells: the class's own casting, or (Eldritch Knight, Arcane Trickster…) the subclass's.
      spells: spellConfig(data, ownSub, lvl),
      // Replacing one cantrip and one spell you have with others from the list (2024, on gaining a level).
      swap: (() => {
        const cfg = spellConfig(data, ownSub, lvl);
        if (!cfg || !cfg.caster || p.multiclass) return null;
        const cantrips = (ch.spells.cantrips || []).map((x) => ({ name: x.name, source: x.source }));
        const spells = [...(ch.spells.prepared || []), ...(ch.spells.known || [])].map((x) => ({ name: x.name, source: x.source }));
        return cantrips.length || spells.length ? { cantrips, spells, listClass: cfg.listClass, maxLevel: cfg.maxLevel } : null;
      })(),
      granted: ownSub ? grantedSpells(ownSub, lvl, lvl, spellIndex) : [],
      bySubclass,
      skillChoice: mcSkills ? { ...mcSkills, label: `${data.name} (multiclass)` } : null,
      // Fighting Style feat(s) this class level gives (Fighter 1, Paladin and Ranger 2).
      fightingStyle: (() => {
        const fc = featChoicesAt(data, lvl).find((x) => x.categories.some((k) => FS.includes(k)));
        if (!fc) return null;
        const options = featsAll.filter((f) => fc.categories.includes(f.category) && !taken.has(f.name))
          .map((f) => ({ name: f.name, source: f.source, text: entriesText(f.entries).join('\n') }));
        return options.length ? { count: fc.count, options } : null;
      })(),
      // Weapon Mastery: new kinds of weapons at this class level (the class data's table).
      mastery: (() => {
        const options = weapons.filter((w) => !ownedMastery.has(w.name.toLowerCase()));
        // Never ask for more than there is left to choose (all weapons mastered already: nothing to ask).
        const n = Math.min(options.length, masteryCount(data, lvl) - masteryCount(data, lvl - 1));
        return n > 0 ? { count: n, options } : null;
      })(),
      // Multiclassing into this class: its armor and weapon training.
      gains: p.multiclass ? {
        armor: (((data.multiclassing || {}).proficienciesGained || {}).armor || []).map((a) => plain(typeof a === 'string' ? a : a.proficiency || '')).filter(Boolean),
        weapons: (((data.multiclassing || {}).proficienciesGained || {}).weapons || []).map((a) => plain(typeof a === 'string' ? a : a.proficiency || '')).filter(Boolean),
      } : null,
      expertise: classExpertise,
      // Languages a class feature of this level gives (Rogue 1, Druid 1, Ranger 2).
      languages: classLanguageGrant([...feats, ...ownSubFeats], data.name, langList),
      // Weapon Master: a kind of weapon you are proficient with (after this level's training) and have no mastery of.
      featMastery: weapons.filter((w) => !ownedMastery.has(w.name.toLowerCase()) && proficientWith([...((ch.derived && ch.derived.weapons) || []), ...(p.multiclass ? ((((data.multiclassing || {}).proficienciesGained || {}).weapons) || []).map((a) => plain(typeof a === 'string' ? a : a.proficiency || '')) : [])], w)),
      proficientSkills: [...proficient], expertSkills: [...expert],
    };
  });
  return { settings, total, newTotal: total + 1, proficiencyBonus: proficiencyBonus(total + 1), paths, options: detail, tools: lists, ownedTools: splitTools(ch.derived && ch.derived.tool), languages: langList, knownLanguages };
}

// What a level up changes, for the confirmation window: [{ label, before, after }].
export function describeChanges(prev, next) {
  const out = [];
  const lv = (c) => c.derived.level;
  if (lv(prev) !== lv(next)) out.push({ label: 'Level', before: String(lv(prev)), after: String(lv(next)) });
  const cls = (c) => c.classes.map((k) => `${k.name} ${k.level}${k.subclass ? ` (${k.subclass.name})` : ''}`).join(' / ');
  if (cls(prev) !== cls(next)) out.push({ label: 'Classes', before: cls(prev), after: cls(next) });
  if (prev.derived.hpMax !== next.derived.hpMax) out.push({ label: 'Max HP', before: String(prev.derived.hpMax), after: String(next.derived.hpMax) });
  if (prev.derived.proficiencyBonus !== next.derived.proficiencyBonus) out.push({ label: 'Proficiency bonus', before: `+${prev.derived.proficiencyBonus}`, after: `+${next.derived.proficiencyBonus}` });
  for (const a of ABILITIES) {
    if (prev.abilities.scores[a] !== next.abilities.scores[a]) out.push({ label: ABILITY_NAMES[a], before: String(prev.abilities.scores[a]), after: String(next.abilities.scores[a]) });
  }
  const key = (f) => `${f.name}|${f.from}`;
  const had = new Set((prev.feats || []).map(key));
  for (const f of (next.feats || []).filter((x) => !had.has(key(x)))) out.push({ label: 'New feat', before: '', after: `${f.name}${f.increases && Object.keys(f.increases).length ? ` (${Object.entries(f.increases).map(([k, v]) => `+${v} ${ABILITY_NAMES[k]}`).join(', ')})` : ''}` });
  const hadF = new Set(prev.derived.features || []);
  for (const f of (next.derived.features || []).filter((x) => !hadF.has(x))) out.push({ label: 'New feature', before: '', after: f });
  const sp = (c) => [...(c.spells.cantrips || []), ...(c.spells.prepared || []), ...(c.spells.known || [])].map((s) => s.name);
  const gr = (c) => (c.spells.granted || []).map((s) => s.name);
  const hadS = new Set(sp(prev));
  for (const s of sp(next).filter((x) => !hadS.has(x))) out.push({ label: 'New spell', before: '', after: s });
  const hadG = new Set(gr(prev));
  for (const s of (next.spells.granted || []).filter((x) => !hadG.has(x.name))) out.push({ label: 'Spell, always prepared', before: '', after: `${s.name}${s.from ? ` (${s.from})` : ''}` });
  // A spell given up for another (replacing one on a level up).
  const nowS = new Set(sp(next));
  for (const s of sp(prev).filter((x) => !nowS.has(x))) out.push({ label: 'Spell replaced', before: s, after: 'removed' });
  const hadW = new Set((prev.weaponMastery || []).map((w) => w.name));
  for (const w of (next.weaponMastery || []).filter((x) => !hadW.has(x.name))) out.push({ label: 'Weapon Mastery', before: '', after: `${w.name}${w.mastery ? ` (${w.mastery})` : ''}` });
  if ((next.derived.speed || 0) !== (prev.derived.speed || 0)) out.push({ label: 'Speed', before: `${prev.derived.speed} ft`, after: `${next.derived.speed} ft` });
  if ((next.derived.initiative || 0) !== (prev.derived.initiative || 0)) out.push({ label: 'Initiative', before: String(prev.derived.initiative), after: String(next.derived.initiative) });
  const hadSk = new Set(prev.skills || []);
  for (const s of (next.skills || []).filter((x) => !hadSk.has(x))) out.push({ label: 'New skill', before: '', after: s });
  const hadT = splitTools(prev.derived.tool).map((x) => x.toLowerCase());
  for (const t of splitTools(next.derived.tool).filter((x) => !hadT.includes(x.toLowerCase()))) out.push({ label: 'Tool', before: '', after: t });
  const hadE = new Set(prev.expertise || []);
  for (const s of (next.expertise || []).filter((x) => !hadE.has(x))) out.push({ label: 'Expertise', before: '', after: s });
  const lower = (l) => (l || []).map((x) => String(x).toLowerCase());
  const hadL = lower(splitLanguages(prev.details && prev.details.languages));
  for (const l of splitLanguages(next.details && next.details.languages).filter((x) => !hadL.includes(x.toLowerCase()))) out.push({ label: 'Language', before: '', after: l });
  const hadA = lower(prev.derived.armor);
  for (const a of (next.derived.armor || []).filter((x) => !hadA.includes(String(x).toLowerCase()))) out.push({ label: 'Armor training', before: '', after: a });
  const hadWp = lower(prev.derived.weapons);
  for (const w of (next.derived.weapons || []).filter((x) => !hadWp.includes(String(x).toLowerCase()))) out.push({ label: 'Weapon proficiency', before: '', after: w });
  return out;
}

// A feat's ability increase (2024 feats: usually +1, to a fixed ability or one chosen from a list; Epic Boons go
// up to 30). → { fixed: { dex: 1 }, max } | { choose: ['str', 'dex'], amount: 1, max } | null
export function featAbility(list) {
  const a = (list || []).find((x) => !x.hidden);
  if (!a) return null;
  const max = a.max || 20;
  if (a.choose && Array.isArray(a.choose.from)) return { choose: a.choose.from.filter((k) => ABILITIES.includes(k)), amount: a.choose.amount || 1, max };
  const fixed = {};
  for (const k of ABILITIES) if (Number(a[k])) fixed[k] = Number(a[k]);
  return Object.keys(fixed).length ? { fixed, max } : null;
}
function homeFeatAbility(f, boon) {
  const list = (f.abilityIncrease || []).filter((k) => ABILITIES.includes(k));
  if (!list.length) return null;
  const max = boon ? 30 : 20;
  return list.length === 1 ? { fixed: { [list[0]]: 1 }, max } : { choose: list, amount: 1, max };
}

// Applies a chosen feat's ability increase to scores; returns { increases } or { error }.
function applyFeatAbility(f, chosen, scores) {
  if (!f.ability) return { increases: {} };
  const inc = {};
  if (f.ability.fixed) Object.assign(inc, f.ability.fixed);
  else {
    if (!f.ability.choose.includes(chosen)) return { error: `${f.name}: choose which ability goes up (${f.ability.choose.map((k) => ABILITY_NAMES[k]).join(' or ')}).` };
    inc[chosen] = f.ability.amount;
  }
  for (const [k, v] of Object.entries(inc)) {
    if (scores[k] + v > f.ability.max) return { error: `${f.name}: ${ABILITY_NAMES[k]} cannot go above ${f.ability.max}.` };
    scores[k] += v;
  }
  return { increases: inc };
}

function prereqText(f) {
  const p = (f.prerequisite || [])[0];
  if (!p) return '';
  const parts = [];
  if (p.level) parts.push(`Level ${typeof p.level === 'object' ? p.level.level : p.level}+`);
  if (p.ability) parts.push(p.ability.map((a) => Object.entries(a).map(([k, v]) => `${ABILITY_NAMES[k]} ${v}+`).join(' or ')).join(', '));
  if (p.spellcasting || p.spellcasting2020) parts.push('Spellcasting');
  return parts.join('; ');
}

// Spells that feats with spell-slot-keyed spells (the Adept feats: "When you have spell slots of a level…") give
// once the new slot level is reached: feats the character had before this level up, compared at the old and the new
// slot level (a feat taken now gets its spells through its picks). → granted spell entries to add.
function slotSpellsGained(db, opts, before, next, newFeats) {
  const codes = allowedBookCodes(db, opts.settings);
  const featsAll = rows(db, 'feat', codes);
  const classes = rows(db, 'class', codes);
  const subs = rows(db, 'subclass', codes);
  const spellIndex = rows(db, 'spell', codes);
  const slotBefore = slotLevelOf(before, classes, subs);
  const slotNow = slotLevelOf(next, classes, subs);
  if (slotNow <= slotBefore) return [];
  const lists = { artisan: [], instrument: [], gaming: [], other: [] };
  const have = new Set([...(next.spells.cantrips || []), ...(next.spells.prepared || []), ...(next.spells.known || []), ...(next.spells.granted || [])].map((s) => s.name.toLowerCase()));
  const out = [];
  const isNew = (f) => newFeats.some((n) => n.name === f.name && n.source === f.source);
  for (const owned of (before.feats || []).filter((f) => !isNew(f))) {
    const f = featsAll.find((x) => x.name === owned.name && x.source === owned.source);
    if (!f || !/"s\d"/.test(JSON.stringify(f.additionalSpells || []))) continue;
    const refs = (lvl) => {
      const g = featGrants(f, f.name, lists, before.derived.level, lvl);
      return g && g.spells ? g.spells.options.flatMap((o) => o.fixed.map((x) => x.ref)) : [];
    };
    const old = new Set(refs(slotBefore));
    for (const ref of refs(slotNow).filter((r) => !old.has(r))) {
      const [n, src] = ref.split('|');
      const s = spellIndex.find((x) => x.name.toLowerCase() === n.toLowerCase() && (!src || x.source.toLowerCase() === src.toLowerCase()));
      const name = s ? s.name : n.replace(/\b\w/g, (ch) => ch.toUpperCase());
      if (have.has(name.toLowerCase())) continue;
      have.add(name.toLowerCase());
      out.push({ name, source: s ? s.source : (src || '').toUpperCase(), level: s ? s.level || 0 : 0, from: f.name, kind: 'feat', uses: 0, ability: null });
    }
  }
  return out;
}

// Applies chosen options; returns { errors } or { character } (a new object).
export function applyLevelUp(db, campaignId, ch, choice, rng = (n) => crypto.randomInt(1, n + 1)) { // rng null: preview
  const errors = [];
  const opts = levelUpOptions(db, campaignId, ch);
  if (opts.maxed) return { errors: ['Already level 20.'] };
  const c = choice || {};
  const o = opts.options.find((x) => x.name === (c.class && c.class.name) && x.source === (c.class && c.class.source));
  if (!o) return { errors: ['Choose a class you can take a level in.'] };

  // Hit points.
  const method = opts.settings.hpMethod === 'choose' ? (c.hpMethod === 'roll' ? 'roll' : 'average') : opts.settings.hpMethod;
  const rollLater = method === 'roll' && rng === null;   // a preview: the die is rolled only on confirm
  const rolled = method === 'roll' && !rollLater ? rng(o.hp.faces) : null;
  const gain = rollLater ? 0 : levelUpHp(method === 'roll' ? rolled : o.hp.average, o.hp.conMod);

  // Subclass.
  let subclass = null;
  if (o.subclassChoice) {
    subclass = o.subclassChoice.options.find((s) => s.name === (c.subclass && c.subclass.name) && s.source === (c.subclass && c.subclass.source));
    if (!subclass) errors.push(`Choose your ${o.subclassChoice.title}.`);
  }
  // Features of a subclass chosen at this very level.
  const subclassFeatsNow = subclass
    ? subclassFeaturesAt(db, allowedBookCodes(db, opts.settings), { name: o.name, source: o.source }, subclass, o.newClassLevel)
    : [];

  // Ability Score Improvement or a feat.
  const scores = { ...ch.abilities.scores };
  const newFeats = [];
  const newSaves = [];
  if (o.asi) {
    if (c.asi && c.asi.mode === 'feat') {
      if (!opts.settings.feats) errors.push('Feats instead of Ability Score Improvement are off in this campaign.');
      const f = o.featOptions.find((x) => x.name === (c.asi.feat && c.asi.feat.name) && x.source === (c.asi.feat && c.asi.feat.source));
      if (!f) errors.push('Choose a feat you can take.');
      else {
        const r = applyFeatAbility(f, c.asi.featAbility, scores);
        if (r.error) errors.push(r.error);
        else {
          newFeats.push({ name: f.name, source: f.source, from: `Level ${opts.newTotal}`, increases: r.increases });
          // Resilient: proficiency in saving throws of the ability it raises.
          if (/^resilient$/i.test(f.name)) for (const a of Object.keys(r.increases || {})) newSaves.push(a);
        }
      }
    } else {
      const inc = (c.asi && c.asi.increases) || {};
      const vals = ABILITIES.map((a) => Number(inc[a]) || 0);
      const pattern = vals.filter(Boolean).sort().join();
      if (!(pattern === '2' || pattern === '1,1')) errors.push('Ability Score Improvement: +2 to one score, or +1 to two.');
      ABILITIES.forEach((a, i) => { scores[a] += vals[i]; });
      // Only the raised scores are checked: a score already above 20 (an Epic Boon) does not block the others.
      if (ABILITIES.some((a, i) => vals[i] > 0 && scores[a] > 20)) errors.push('No score can go above 20.');
      newFeats.push({ name: 'Ability Score Improvement', source: o.source, from: `Level ${opts.newTotal}`, increases: inc });
    }
  } else if (o.boon) {
    const f = o.featOptions.find((x) => x.name === (c.asi && c.asi.feat && c.asi.feat.name));
    if (!f) errors.push('Choose an Epic Boon.');
    else {
      const r = applyFeatAbility(f, c.asi.featAbility, scores);
      if (r.error) errors.push(r.error);
      else newFeats.push({ name: f.name, source: f.source, from: `Level ${opts.newTotal}`, increases: r.increases });
    }
  }

  // What this level brings with the chosen subclass (spells from a subclass, granted spells, expertise).
  const picked = subclass ? o.bySubclass[`${subclass.name}|${subclass.source}`] : null;
  const sp = picked && !o.spells.caster ? picked.spells : o.spells;
  const granted = [...(o.granted || []), ...((picked && picked.granted) || [])];
  const expertiseRule = picked && picked.expertise
    ? { count: ((o.expertise && o.expertise.count) || 0) + picked.expertise.count, from: picked.expertise.from || (o.expertise && o.expertise.from) || null }
    : o.expertise;

  // Spells: new cantrips / prepared spells, from the class (or subclass) list up to the highest level it can prepare.
  const addC = (c.spells && c.spells.cantrips) || [];
  const addP = (c.spells && c.spells.prepared) || [];
  if (sp.cantrips || sp.prepared || addC.length || addP.length) {
    const codes = allowedBookCodes(db, opts.settings);
    const list = rows(db, 'spell', codes).filter((s) => (s._classes || []).some((k) => k.name === sp.listClass));
    // Every new cantrip and spell must be chosen; only when the list has fewer left than that are those enough.
    const own = new Set([...(ch.spells.cantrips || []), ...(ch.spells.prepared || []), ...(ch.spells.known || []), ...(ch.spells.granted || []), ...granted]
      .filter((s) => s && s.name).map((s) => `${s.name}|${s.source}`.toLowerCase()));
    const left = (lvlOk) => list.filter((x) => lvlOk(x.level) && !own.has(`${x.name}|${x.source}`.toLowerCase())).length;
    const needC = Math.min(sp.cantrips || 0, left((l) => l === 0));
    const needP = Math.min(sp.prepared || 0, left((l) => l >= 1 && l <= sp.maxLevel));
    if (addC.length > (sp.cantrips || 0)) errors.push(`Choose at most ${sp.cantrips || 0} new cantrips.`);
    else if (addC.length < needC) errors.push(`Choose ${needC} new cantrip${needC === 1 ? '' : 's'} (${addC.length} chosen).`);
    if (addP.length > (sp.prepared || 0)) errors.push(`Choose at most ${sp.prepared || 0} new spells.`);
    else if (addP.length < needP) errors.push(`Choose ${needP} new spell${needP === 1 ? '' : 's'} (${addP.length} chosen).`);
    const ok = (s, lvlOk) => list.some((x) => x.name === s.name && x.source === s.source && lvlOk(x.level));
    if (addC.some((s) => !ok(s, (l) => l === 0))) errors.push(`New cantrips must be from the ${sp.listClass} list.`);
    if (addP.some((s) => !ok(s, (l) => l >= 1 && l <= sp.maxLevel))) errors.push(`New spells must be from the ${sp.listClass} list, level ${sp.maxLevel} or lower.`);
  }

  // Replacing one cantrip and one spell (optional): the one given up must be yours, the new one from the list.
  const swap = c.swap || {};
  const swaps = [];
  if ((swap.cantrip || swap.spell) && !o.swap) errors.push('This level does not let you replace spells.');
  else if (swap.cantrip || swap.spell) {
    const codes = allowedBookCodes(db, opts.settings);
    const list = rows(db, 'spell', codes).filter((x) => (x._classes || []).some((k) => k.name === o.swap.listClass));
    const owned = new Set([...(ch.spells.cantrips || []), ...(ch.spells.prepared || []), ...(ch.spells.known || []), ...(ch.spells.granted || [])].map((x) => x.name.toLowerCase()));
    for (const [kind, from, lvlOk, label] of [['cantrip', o.swap.cantrips, (l) => l === 0, 'cantrip'], ['spell', o.swap.spells, (l) => l >= 1 && l <= o.swap.maxLevel, `spell of level ${o.swap.maxLevel} or lower`]]) {
      const w = swap[kind];
      if (!w) continue;
      const out = from.find((x) => x.name === w.out);
      const inn = list.find((x) => x.name === (w.in && w.in.name) && x.source === (w.in && w.in.source) && lvlOk(x.level));
      if (!out) errors.push(`Replace a ${kind} you have.`);
      else if (!inn) errors.push(`The new ${kind} must be a ${o.swap.listClass} ${label}.`);
      else if (owned.has(inn.name.toLowerCase()) || [...addC, ...addP].some((x) => x.name === inn.name)) errors.push(`You already have ${inn.name}.`);
      else swaps.push({ kind, out: out.name, in: { name: inn.name, source: inn.source } });
    }
  }

  // Skills: from multiclassing (e.g. Rogue: one skill) and from a feat (Skilled, Skill Expert…); then expertise.
  const chosenFeat = c.asi && c.asi.mode === 'feat' && c.asi.feat ? o.featOptions.find((x) => x.name === c.asi.feat.name && x.source === c.asi.feat.source) : null;
  const featGrants = (chosenFeat && chosenFeat.skills) || null;
  const have = new Set(ch.skills || []);
  const expertBefore = new Set(ch.expertise || []);
  const newSkills = [];
  const autoExpertise = [];   // an owned skill picked through Keen Mind / Observant becomes Expertise
  // Skills fixed by the feat (Boon of Skill: all of them): the ones not owned yet.
  for (const s of (featGrants && featGrants.fixed) || []) if (!have.has(s) && !newSkills.includes(s)) newSkills.push(s);
  const takeSkills = (picks, rule, label) => {
    const list = Array.isArray(picks) ? picks.map(skillName).filter(Boolean) : [];
    if (!rule) { if (list.length) errors.push(`${label} gives no skill choice.`); return; }
    // When fewer skills are left than the count, only those can be chosen (none left: nothing to choose).
    const pool = (rule.from || ALL_SKILLS).filter((s) => !newSkills.includes(s) && (!have.has(s) || (rule.orExpertise && !expertBefore.has(s))));
    const need = Math.min(rule.count, pool.length);
    if (list.length !== need) errors.push(need ? `${label}: choose ${need} skill${need > 1 ? 's' : ''}.` : `${label}: you already have all its skills.`);
    for (const s of list) {
      if (rule.from && !rule.from.includes(s)) errors.push(`${label}: ${s} is not on its list.`);
      else if (newSkills.includes(s) || autoExpertise.includes(s)) errors.push(`${label}: ${s} is chosen twice.`);
      else if (have.has(s)) {
        if (rule.orExpertise && !expertBefore.has(s)) autoExpertise.push(s);
        else errors.push(`${label}: you already have ${s}${expertBefore.has(s) ? ' with Expertise' : ''}.`);
      } else newSkills.push(s);
    }
  };
  if (o.skillChoice) takeSkills(c.mcSkills, o.skillChoice, o.skillChoice.label);
  else if (c.mcSkills && c.mcSkills.length) errors.push('This level gives no multiclass skill choice.');
  if (featGrants && featGrants.skills) takeSkills(c.featSkills, featGrants.skills, chosenFeat.name);
  const expCount = ((expertiseRule && expertiseRule.count) || 0) + ((featGrants && featGrants.expertise && featGrants.expertise.count) || 0);
  const expPicks = Array.isArray(c.expertise) ? c.expertise.map(skillName).filter(Boolean) : [];
  if (expCount || expPicks.length) {
    const prof = new Set([...have, ...newSkills]);
    const already = new Set([...(ch.expertise || []), ...autoExpertise]);
    const restrict = expertiseRule && expertiseRule.from && !(featGrants && featGrants.expertise) ? expertiseRule.from : null;
    const eligible = [...prof].filter((s) => !already.has(s) && (!restrict || restrict.includes(s)));
    const need = Math.min(expCount, eligible.length);
    if (expPicks.length !== need) errors.push(need ? `Expertise: choose ${need} skill${need === 1 ? '' : 's'}.` : 'Expertise: every skill you could choose already has it.');
    for (const s of expPicks) {
      if (!prof.has(s)) errors.push(`Expertise needs proficiency: ${s}.`);
      else if (already.has(s) || expPicks.filter((x) => x === s).length > 1) errors.push(`Expertise in ${s} is already there.`);
      else if (expertiseRule && expertiseRule.from && !(featGrants && featGrants.expertise) && !expertiseRule.from.includes(s)) errors.push(`Expertise: ${s} is not one of ${expertiseRule.from.join(', ')}.`);
    }
  }
  // Tools and spells the chosen feat gives (Chef: Cook's Utensils; Fey-Touched: Misty Step and a chosen spell…).
  let featTools = [];
  let featSpells = [];
  if (chosenFeat && chosenFeat.grants) {
    const r = checkFeatPicks(chosenFeat.grants, c.featPicks, {
      lists: opts.tools, ownedSkills: new Set([...have, ...newSkills]), ownedTools: opts.ownedTools,
      spellIndex: rows(db, 'spell', allowedBookCodes(db, opts.settings)), label: chosenFeat.name,
    });
    errors.push(...r.errors);
    for (const s of r.skills) if (!newSkills.includes(s)) newSkills.push(s);
    featTools = r.tools;
    featSpells = r.spells;
  }
  // Fighting Style feat (Fighter 1, Paladin and Ranger 2).
  if (o.fightingStyle) {
    const fsPick = o.fightingStyle.options.find((x) => x.name === (c.fightingStyle && c.fightingStyle.name) && x.source === (c.fightingStyle && c.fightingStyle.source));
    if (!fsPick) errors.push('Choose a Fighting Style.');
    else newFeats.push({ name: fsPick.name, source: fsPick.source, from: `${o.name} ${o.newClassLevel}: Fighting Style` });
  }
  // Weapon Mastery: the new kinds of weapons.
  let masteryPicks = [];
  if (o.mastery) {
    const picked = Array.isArray(c.mastery) ? c.mastery : [];
    masteryPicks = picked.map((m) => o.mastery.options.find((w) => w.name === (m && m.name) && w.source === (m && m.source))).filter(Boolean);
    if (new Set(masteryPicks.map((w) => w.name)).size !== o.mastery.count || masteryPicks.length !== o.mastery.count) errors.push(`Choose ${o.mastery.count} kind${o.mastery.count === 1 ? '' : 's'} of weapon for Weapon Mastery.`);
  }
  // Weapon Master: one more kind of weapon you are proficient with (not one this level's Weapon Mastery takes).
  let featMastery = [];
  if (chosenFeat && chosenFeat.grants && chosenFeat.grants.mastery) {
    const pool = (o.featMastery || []).filter((w) => !masteryPicks.some((m) => m.name === w.name));
    const picked = Array.isArray(c.featMastery) ? c.featMastery : [];
    featMastery = picked.map((m) => pool.find((w) => w.name === (m && m.name) && w.source === (m && m.source))).filter(Boolean);
    const need = Math.min(chosenFeat.grants.mastery.count, pool.length);
    if (featMastery.length !== need || new Set(featMastery.map((w) => w.name)).size !== featMastery.length) errors.push(`${chosenFeat.name}: choose ${need} kind of weapon you are proficient with for its mastery.`);
  } else if (Array.isArray(c.featMastery) && c.featMastery.length) errors.push('That feat gives no weapon mastery.');
  // Fixed Expertise from the feat (Boon of Terror: Intimidation), once you are proficient.
  for (const s of (featGrants && featGrants.expertiseFixed) || []) {
    if (!expertBefore.has(s) && !autoExpertise.includes(s) && !expPicks.includes(s)) autoExpertise.push(s);
  }
  // Languages: from a class feature of this level (Rogue 1, Druid 1, Ranger 2) and from the chosen feat.
  const langList = opts.languages;
  const langGrants = [o.languages, chosenFeat && chosenFeat.grants && chosenFeat.grants.languages].filter(Boolean);
  const langOut = checkLanguageGrants(langGrants, c.languages, { list: langList, known: opts.knownLanguages });
  errors.push(...langOut.errors);
  if (errors.length) return { errors };

  const next = JSON.parse(JSON.stringify(ch));
  let own = next.classes.find((k) => k.name === o.name && k.source === o.source);
  if (!own) { own = { name: o.name, source: o.source, level: 0, subclass: null, hd: o.hp.faces, hpGains: [] }; next.classes.push(own); }
  own.level += 1;
  if (subclass) own.subclass = subclass;
  own.hpGains = [...(own.hpGains || []), { level: own.level, method, rolled, gain }];
  next.abilities.scores = scores;
  next.feats = [...(next.feats || []), ...newFeats];
  const known = new Set([...(next.spells.cantrips || []), ...(next.spells.prepared || []), ...(next.spells.known || []), ...(next.spells.granted || [])].map((s) => `${s.name}|${s.source}`.toLowerCase()));
  next.spells = {
    ...next.spells,
    cantrips: [...(next.spells.cantrips || []), ...addC.map((s) => ({ name: s.name, source: s.source }))],
    prepared: [...(next.spells.prepared || []), ...addP.map((s) => ({ name: s.name, source: s.source }))],
    // Always prepared, from the subclass (domain, oath, patron… spells).
    granted: [...(next.spells.granted || []), ...granted.filter((s) => !known.has(`${s.name}|${s.source}`.toLowerCase())).map((s) => ({ name: s.name, source: s.source, from: s.from })),
      ...featSpells.filter((s) => !known.has(`${s.name}|${s.source}`.toLowerCase()))],
    ability: next.spells.ability || sp.ability,
  };
  for (const w of swaps) {
    const lists = w.kind === 'cantrip' ? ['cantrips'] : ['prepared', 'known'];
    for (const k of lists) {
      const i = (next.spells[k] || []).findIndex((x) => x.name === w.out);
      if (i >= 0) { next.spells[k] = [...next.spells[k]]; next.spells[k][i] = { name: w.in.name, source: w.in.source }; break; }
    }
  }
  next.skills = [...(next.skills || []), ...newSkills];
  if (newSaves.length) next.saves = [...new Set([...(next.saves || []), ...newSaves])];
  next.expertise = [...(next.expertise || []), ...autoExpertise, ...expPicks];
  // A Constitution increase raises hit points for every level already gained (2024 rule).
  const conBefore = mod(ch.abilities.scores.con);
  const conAfter = mod(scores.con);
  const total = opts.newTotal;
  next.derived = {
    ...next.derived,
    level: total,
    proficiencyBonus: proficiencyBonus(total),
    hpMax: next.derived.hpMax + gain + (conAfter - conBefore) * total,
    hitDice: next.classes.map((k) => `${k.level}d${k.hd}`).join(' + '),
    // A bonus on top of the Dexterity modifier (Alert, taken from the sheet) stays.
    initiative: mod(scores.dex) + ((Number.isFinite(Number(ch.derived.initiative)) ? Number(ch.derived.initiative) : mod(ch.abilities.scores.dex)) - mod(ch.abilities.scores.dex)),
    tool: [...splitTools(next.derived.tool), ...featTools].join(', '),
    features: [...(next.derived.features || []), ...[...o.features, ...subclassFeatsNow].map((f) => featureLine(o.name, own.level, f.name))],
  };
  // Extra hit points (Tough, Dwarven Toughness, Draconic Sorcery), Alert's initiative and Monk/Barbarian speed: what
  // this level adds to them (a feat or subclass taken now counts for every level, as the rules say).
  next.derived.hpMax += extraHitPoints(next) - extraHitPoints(ch);
  next.derived.initiative += alertBonus(next) - alertBonus(ch);
  next.derived.speed = (Number(next.derived.speed) || 30) + speedBonus(next) - speedBonus(ch);
  if (o.gains) {
    const add = (list, more) => [...list, ...more.filter((m) => !list.some((x) => x.toLowerCase() === m.toLowerCase()))];
    next.derived.armor = add(next.derived.armor || [], o.gains.armor);
    next.derived.weapons = add(next.derived.weapons || [], o.gains.weapons);
  }
  // Armor and weapon training from the chosen feat (Moderately Armored, Martial Weapon Training…).
  if (chosenFeat && chosenFeat.training) {
    next.derived.armor = addTraining(next.derived.armor, chosenFeat.training.armor);
    next.derived.weapons = addTraining(next.derived.weapons, chosenFeat.training.weapons);
  }
  if (masteryPicks.length || featMastery.length) {
    next.weaponMastery = [...(next.weaponMastery || []), ...masteryPicks.map((w) => ({ name: w.name, source: w.source, mastery: w.mastery })),
      ...featMastery.map((w) => ({ name: w.name, source: w.source, mastery: w.mastery, from: chosenFeat.name }))];
  }
  // Languages learned now, added to the sheet's list (whatever else it says stays as written).
  if (langOut.added.length) {
    const have = splitLanguages(next.details && next.details.languages);
    next.details = { ...(next.details || {}), languages: joinLanguages([...have, ...langOut.added.filter((n) => !have.some((h) => h.toLowerCase() === n.toLowerCase()))]) };
  }
  // Feats with spells by spell slot level (the Adept feats): those the new slot level brings.
  const moreSpells = slotSpellsGained(db, opts, ch, next, newFeats);
  if (moreSpells.length) next.spells.granted = [...(next.spells.granted || []), ...moreSpells];
  next.levelLog = [...(next.levelLog || []), { level: total, class: o.name, classLevel: own.level, hp: { method, rolled, gain }, subclass: subclass ? subclass.name : null, feats: newFeats.map((f) => f.name), at: new Date().toISOString() }];
  return { errors: [], character: next, gain, rolled, rollLater, hpDie: { faces: o.hp.faces, conMod: o.hp.conMod } };
}
