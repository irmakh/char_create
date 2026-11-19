// Written by Irmak Hakman — 2026-11-19 18:45
// Character building (2024 rules, level 1): the options a campaign offers (from its allowed books, its settings and
// its shown homemade content) and the check of a finished draft. The client walks the steps; the server decides.

import {
  ABILITIES, ABILITY_NAMES, STANDARD_ARRAY, POINT_BUY_BUDGET, SKILLS, skillName, mod, proficiencyBonus,
  pointBuyCost, firstLevelHp, plain, entriesText,
} from './core.js';
import { readSettings, allowedBookCodes } from '../../routes/settings.js';
import { shownHomebrew } from '../../routes/homebrew.js';

function entities(db, type, codes) {
  if (!codes.length) return [];
  return db.prepare(`SELECT name, source, data_json FROM entities WHERE type = ? AND source IN (${codes.map(() => '?').join(',')}) ORDER BY name, source`)
    .all(type, ...codes).map((r) => JSON.parse(r.data_json));
}

// "magic initiate; wizard|xphb" → { name: 'Magic Initiate; Wizard', source: 'XPHB' } using the imported feat's name.
function featRef(key, feats) {
  const [n, src] = key.split('|');
  const hit = feats.find((f) => f.name.toLowerCase() === n.toLowerCase() && (!src || f.source.toLowerCase() === src.toLowerCase()))
    || feats.find((f) => f.name.toLowerCase() === n.toLowerCase());
  return { name: hit ? hit.name : n.replace(/\b\w/g, (c) => c.toUpperCase()), source: hit ? hit.source : (src || '').toUpperCase() };
}

function skillChoice(list) {
  const first = (list || [])[0];
  if (!first) return null;
  if (first.any) return { from: null, count: first.any };
  if (first.choose) return { from: first.choose.from.map(skillName).filter(Boolean), count: first.choose.count || 1 };
  return null;
}

function classOption(c) {
  const primary = (c.primaryAbility || []).map((o) => Object.keys(o).map((k) => ABILITY_NAMES[k]).join(' and ')).join(' or ');
  const cantrips = (c.cantripProgression || [])[0] || 0;
  const prepared = (c.preparedSpellsProgression || [])[0] || 0;
  return {
    name: c.name, source: c.source, hd: (c.hd && c.hd.faces) || 8, primary, saves: c.proficiency || [],
    skillChoice: skillChoice(c.startingProficiencies && c.startingProficiencies.skills),
    armor: ((c.startingProficiencies && c.startingProficiencies.armor) || []).map((a) => plain(typeof a === 'string' ? a : a.proficiency || '')),
    weapons: ((c.startingProficiencies && c.startingProficiencies.weapons) || []).map((a) => plain(typeof a === 'string' ? a : a.proficiency || '')),
    spellAbility: c.spellcastingAbility || null, cantrips, prepared, caster: cantrips > 0 || prepared > 0,
    equipment: plain(((c.startingEquipment && c.startingEquipment.entries) || [])[0] || ''),
    multiclassReq: (c.multiclassing && c.multiclassing.requirements) || null,
    priority: priorityOf(c),
  };
}

// Suggested order for the standard array: primary abilities first, then CON, DEX, WIS, the rest.
function priorityOf(c) {
  const primary = (c.primaryAbility || []).flatMap((o) => Object.keys(o));
  return [...new Set([...primary, 'con', 'dex', 'wis', 'int', 'cha', 'str'])];
}

function backgroundOption(b, feats) {
  const w = b.ability && b.ability[0] && b.ability[0].choose && b.ability[0].choose.weighted;
  const sk = Object.keys((b.skillProficiencies || [])[0] || {}).map(skillName).filter(Boolean);
  const featKey = Object.keys((b.feats || [])[0] || {})[0];
  return {
    name: b.name, source: b.source, homemade: false,
    abilities: w ? w.from : [], skills: sk, feat: featKey ? featRef(featKey, feats) : null,
    tool: Object.keys((b.toolProficiencies || [])[0] || {}).join(', '),
    equipment: (b.startingEquipment || []).length ? 'Background gear, or gold instead' : '',
  };
}

// _versions holds named versions ("Elf; Drow Lineage") or a template with implementations
// ({ _abstract: { name: "Dragonborn ({{color}})" }, _implementations: [{ _variables: { color: "Black" } }] }).
export function speciesVersions(s) {
  const out = [];
  for (const v of s._versions || []) {
    if (v && typeof v.name === 'string') {
      out.push(v.name.split(';').slice(1).join(';').trim() || v.name);
    } else if (v && v._abstract && Array.isArray(v._implementations)) {
      const tpl = String(v._abstract.name || s.name);
      for (const impl of v._implementations) {
        const vars = impl._variables || {};
        const name = tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
        out.push(name.replace(new RegExp(`^${s.name}\\s*`), '').replace(/^\((.*)\)$/, '$1').trim() || name);
      }
    }
  }
  return out.filter(Boolean);
}

function speciesOption(s) {
  const speed = typeof s.speed === 'number' ? s.speed : (s.speed && s.speed.walk) || 30;
  const originFeat = (s.feats || []).some((f) => f.anyFromCategory && [].concat(f.anyFromCategory.category).includes('O'));
  return {
    name: s.name, source: s.source, size: (s.size || []).join(' or '), speed, darkvision: s.darkvision || 0,
    versions: speciesVersions(s),
    skillChoice: skillChoice(s.skillProficiencies),
    originFeat,
    traits: (s.entries || []).filter((e) => e && e.name).map((e) => e.name),
  };
}

export function buildContext(db, campaignId) {
  const settings = readSettings(db, campaignId);
  const codes = allowedBookCodes(db, settings);
  const featsAll = entities(db, 'feat', codes);
  const homeFeats = shownHomebrew(db, campaignId, 'feat');
  const originFeats = [
    ...featsAll.filter((f) => f.category === 'O').map((f) => ({ name: f.name, source: f.source, homemade: false })),
    ...homeFeats.filter((f) => f.category === 'O').map((f) => ({ name: f.name, source: 'Homemade', homemade: true })),
  ];
  const backgrounds = [
    ...entities(db, 'background', codes).filter((b) => b.ability).map((b) => backgroundOption(b, featsAll)),
    ...shownHomebrew(db, campaignId, 'background').map((h) => ({
      name: h.name, source: 'Homemade', homemade: true, abilities: h.abilities, skills: h.skills, feat: h.feat,
      tool: h.tool, equipment: h.equipment ? 'Background gear, or 50 GP' : '', description: h.description,
    })),
  ];
  return {
    settings, books: codes,
    classes: entities(db, 'class', codes).map(classOption),
    backgrounds,
    species: entities(db, 'species', codes).map(speciesOption),
    originFeats,
    skills: SKILLS.map(([n]) => n),
  };
}

// A spell as the pickers show it: the facts at a glance plus the full text for "Details".
const SCHOOLS = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };
const UNIT = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', minute: 'minute', hour: 'hour', round: 'round' };
export function spellCard(s) {
  const t = (s.time || [])[0];
  const r = s.range || {};
  const d = r.distance || {};
  const dur = (s.duration || [])[0] || {};
  const c = s.components || {};
  const plural = (n, u) => `${n} ${u}${n > 1 && !/s$/.test(u) ? 's' : ''}`;
  const material = typeof c.m === 'string' ? c.m : (c.m && c.m.text) || '';
  return {
    name: s.name, source: s.source, level: s.level ?? 0,
    school: SCHOOLS[s.school] || s.school || '',
    time: t ? `${t.number} ${UNIT[t.unit] || t.unit}${t.condition ? `, ${plain(t.condition)}` : ''}` : '',
    range: d.type === 'self' ? 'Self' : d.type === 'touch' ? 'Touch' : d.type === 'sight' ? 'Sight' : d.type === 'unlimited' ? 'Unlimited'
      : d.amount ? plural(d.amount, d.type === 'feet' ? 'foot' : d.type).replace(/foots?$/, d.amount > 1 ? 'feet' : 'foot') : (r.type || ''),
    components: [c.v && 'V', c.s && 'S', c.m && `M (${plain(material)})`].filter(Boolean).join(', '),
    duration: dur.type === 'instant' ? 'Instantaneous' : dur.type === 'permanent' ? 'Until dispelled' : dur.type === 'special' ? 'Special'
      : dur.duration ? `${dur.concentration ? 'Concentration, up to ' : ''}${plural(dur.duration.amount, dur.duration.type)}` : '',
    concentration: !!dur.concentration,
    ritual: !!(s.meta && s.meta.ritual),
    text: entriesText(s.entries).join('\n').slice(0, 3000),
    higher: entriesText(s.entriesHigherLevel).join('\n').slice(0, 800),
  };
}

// Level 0 and 1 spells of a class from the allowed books.
export function classSpells(db, campaignId, className, maxLevel = 1) {
  const codes = allowedBookCodes(db, readSettings(db, campaignId));
  return entities(db, 'spell', codes)
    .filter((s) => (s.level ?? 9) <= maxLevel && (s._classes || []).some((c) => c.name === className))
    .map(spellCard);
}

const find = (list, ref) => ref && list.find((x) => x.name === ref.name && x.source === ref.source);

// Checks a finished level-1 draft and returns the character as cc stores it, or the list of problems.
export function checkDraft(ctx, draft, spellsOf) {
  const errors = [];
  const d = draft || {};
  const cls = find(ctx.classes, d.class);
  const bg = find(ctx.backgrounds, d.background);
  const sp = find(ctx.species, d.species);
  if (!cls) errors.push('Choose a class from the allowed books.');
  if (!bg) errors.push('Choose a background.');
  if (!sp) errors.push('Choose a species.');
  if (sp && sp.versions.length && !sp.versions.includes(d.speciesVersion)) errors.push(`Choose the ${sp.name} option.`);

  // Ability scores.
  const a = d.abilities || {};
  const base = {};
  for (const k of ABILITIES) base[k] = Number((a.base || {})[k]);
  const methods = ctx.settings.abilityMethods;
  if (!methods[a.method]) errors.push('That ability score method is not allowed in this campaign.');
  else if (a.method === 'standardArray') {
    const sorted = ABILITIES.map((k) => base[k]).sort((x, y) => y - x);
    if (sorted.join() !== STANDARD_ARRAY.join()) errors.push('Use each standard array number once: 15, 14, 13, 12, 10, 8.');
  } else if (a.method === 'pointBuy') {
    const cost = pointBuyCost(base);
    if (cost === null || cost > POINT_BUY_BUDGET) errors.push('Point buy: scores 8 to 15 and at most 27 points.');
  } else if (a.method === 'rolled') {
    if (ABILITIES.some((k) => !Number.isInteger(base[k]) || base[k] < 3 || base[k] > 18)) errors.push('Rolled scores must be 3 to 18.');
  }
  const bonus = {};
  for (const k of ABILITIES) bonus[k] = Number((a.bonus || {})[k]) || 0;
  if (bg) {
    const vals = ABILITIES.filter((k) => bonus[k]).map((k) => [k, bonus[k]]);
    const inBg = vals.every(([k]) => bg.abilities.includes(k));
    const pattern = vals.map(([, v]) => v).sort().join();
    if (!inBg || !(pattern === '1,2' || pattern === '1,1,1')) errors.push(`Background increases: +2 and +1, or +1 to all three of ${bg.abilities.map((k) => ABILITY_NAMES[k]).join(', ')}.`);
  }
  const scores = {};
  for (const k of ABILITIES) scores[k] = base[k] + bonus[k];
  if (ABILITIES.some((k) => scores[k] > 20)) errors.push('No score can go above 20.');

  // Skills: background ones are given; class (and species) picks come on top, without repeats.
  const given = bg ? bg.skills : [];
  const picks = Array.isArray(d.skills) ? d.skills : [];
  const speciesPicks = Array.isArray(d.speciesSkills) ? d.speciesSkills : [];
  if (cls && cls.skillChoice) {
    const okFrom = cls.skillChoice.from || ctx.skills;
    if (picks.length !== cls.skillChoice.count) errors.push(`Choose ${cls.skillChoice.count} ${cls.name} skills.`);
    if (picks.some((s) => !okFrom.includes(s) || given.includes(s))) errors.push('Class skills must come from the class list and not repeat background skills.');
  }
  if (sp && sp.skillChoice) {
    const okFrom = sp.skillChoice.from || ctx.skills;
    if (speciesPicks.length !== sp.skillChoice.count || speciesPicks.some((s) => !okFrom.includes(s) || given.includes(s) || picks.includes(s))) {
      errors.push(`Choose ${sp.skillChoice.count} ${sp.name} skill${sp.skillChoice.count > 1 ? 's' : ''} that you do not have yet.`);
    }
  }
  if (new Set([...given, ...picks, ...speciesPicks]).size !== given.length + picks.length + speciesPicks.length) errors.push('A skill is chosen twice.');

  // Extra origin feat (e.g. Human).
  if (sp && sp.originFeat && !find(ctx.originFeats, d.speciesFeat)) errors.push(`Choose the origin feat ${sp.name} gives.`);

  if (d.equipment !== 'A' && d.equipment !== 'B') errors.push('Choose starting gear or gold.');

  // Spells.
  const cantrips = (d.spells && d.spells.cantrips) || [];
  const prepared = (d.spells && d.spells.prepared) || [];
  if (cls && cls.caster) {
    const list = spellsOf(cls.name);
    const has = (s, lvl) => list.some((x) => x.name === s.name && x.source === s.source && x.level === lvl);
    if (cantrips.length > cls.cantrips || cantrips.some((s) => !has(s, 0))) errors.push(`Choose up to ${cls.cantrips} ${cls.name} cantrips.`);
    if (prepared.length > cls.prepared || prepared.some((s) => !has(s, 1))) errors.push(`Choose up to ${cls.prepared} level 1 ${cls.name} spells.`);
  } else if (cantrips.length || prepared.length) errors.push(`A level 1 ${cls ? cls.name : 'character'} has no class spells.`);

  const name = typeof d.name === 'string' ? d.name.trim().slice(0, 100) : '';
  if (!name) errors.push('Give your character a name.');
  if (errors.length) return { errors };

  const pb = proficiencyBonus(1);
  const conMod = mod(scores.con);
  const skillSet = [...given, ...picks, ...speciesPicks];
  const character = {
    version: 1,
    name,
    classes: [{ name: cls.name, source: cls.source, level: 1, subclass: null, hd: cls.hd, hpGains: [] }],
    background: { name: bg.name, source: bg.source, homemade: bg.homemade },
    species: { name: sp.name, source: sp.source, version: d.speciesVersion || null },
    abilities: { method: a.method, base, bonus, scores },
    skills: skillSet,
    saves: cls.saves,
    feats: [
      ...(bg.feat ? [{ ...bg.feat, from: `Background: ${bg.name}` }] : []),
      ...(sp.originFeat ? [{ name: d.speciesFeat.name, source: d.speciesFeat.source, from: `Species: ${sp.name}` }] : []),
    ],
    equipment: d.equipment,
    spells: { cantrips, prepared, ability: cls.spellAbility },
    details: {
      alignment: String(d.alignment || '').slice(0, 40),
      languages: String(d.languages || '').slice(0, 300),
      appearance: String(d.appearance || '').slice(0, 4000),
      backstory: String(d.backstory || '').slice(0, 8000),
    },
    derived: {
      level: 1, proficiencyBonus: pb, hpMax: firstLevelHp(cls.hd, conMod), speed: sp.speed,
      hitDice: `1d${cls.hd}`, initiative: mod(scores.dex),
      armor: cls.armor, weapons: cls.weapons, tool: bg.tool || '', traits: sp.traits,
    },
    draft: d,
  };
  return { errors: [], character };
}
