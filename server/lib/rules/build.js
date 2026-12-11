// Written by Irmak Hakman — 2026-12-11 15:55
// Character building (2024 rules, level 1): the options a campaign offers (from its allowed books, its settings and
// its shown homemade content) and the check of a finished draft. The client walks the steps; the server decides.

import {
  ABILITIES, ABILITY_NAMES, STANDARD_ARRAY, POINT_BUY_BUDGET, SKILLS, skillName, mod, proficiencyBonus,
  pointBuyCost, firstLevelHp, plain, entriesText,
} from './core.js';
import { readSettings, allowedBookCodes } from '../../routes/settings.js';
import { shownHomebrew } from '../../routes/homebrew.js';
import { classFeaturesAt, classFeatureChoices, checkFeatureChoices, featureLinesWithChoices, expertiseFrom, featTraining, addTraining } from './levelup.js';
import { languageList, featLanguageGrant, classLanguageGrant, checkLanguageGrants, joinLanguages } from './languages.js';
import { extraHitPoints, alertBonus, speedBonus, featChoicesAt, masteryCount, speciesSpeed } from './features.js';
import { toolLists, toolGrants, featGrants, checkFeatPicks, parseFilter, matchesFilter } from './featgrants.js';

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

// The feat entity behind a reference ("Magic Initiate; Wizard" is a version of Magic Initiate).
export function featData(feats, ref) {
  if (!ref) return null;
  const base = String(ref.name).split(';')[0].trim().toLowerCase();
  return feats.find((f) => f.name.toLowerCase() === String(ref.name).toLowerCase() && f.source === ref.source)
    || feats.find((f) => f.name.toLowerCase() === base && f.source === ref.source)
    || feats.find((f) => f.name.toLowerCase() === base) || null;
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
    // full | 1/2 | 1/3 | pact (the wizard's class filters); null for a class without spellcasting.
    progression: c.casterProgression || null,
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

function backgroundOption(b, feats, lists, langList) {
  const w = b.ability && b.ability[0] && b.ability[0].choose && b.ability[0].choose.weighted;
  const sk = Object.keys((b.skillProficiencies || [])[0] || {}).map(skillName).filter(Boolean);
  const featKey = Object.keys((b.feats || [])[0] || {})[0];
  const feat = featKey ? featRef(featKey, feats) : null;
  const tools = toolGrants(b.toolProficiencies, lists);
  return {
    name: b.name, source: b.source, homemade: false,
    abilities: w ? w.from : [], skills: sk, feat,
    featGrants: feat ? featGrants(featData(feats, feat), feat.name, lists) : null,
    // Languages and armor / weapon training the background's feat gives (Harper Agent: Thieves' Cant; Tavern Brawler).
    featLanguages: feat ? featLanguageGrant(featData(feats, feat), langList, 'background', feat.name) : null,
    featTraining: feat ? featTraining(featData(feats, feat)) : null,
    tool: [...tools.fixed, ...(tools.choose ? [`${tools.choose.count} ${tools.choose.label} of your choice`] : [])].join(', '),
    tools,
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
    // A lineage that sets its own speed (2024 Wood Elf Lineage: 35 ft), by the version name the wizard offers.
    versionSpeed: Object.fromEntries(speciesVersions(s).map((v) => [v, speciesSpeed(s, v).speed]).filter(([, n]) => n !== speed)),
    skillChoice: skillChoice(s.skillProficiencies),
    originFeat,
    traits: (s.entries || []).filter((e) => e && e.name).map((e) => e.name),
    // The traits with their rules text (the wizard's species details).
    traitText: (s.entries || []).filter((e) => e && e.name).map((e) => ({ name: e.name, text: entriesText(e.entries || []).join('\n').slice(0, 1200) })),
  };
}

export function buildContext(db, campaignId) {
  const settings = readSettings(db, campaignId);
  const codes = allowedBookCodes(db, settings);
  const featsAll = entities(db, 'feat', codes);
  const homeFeats = shownHomebrew(db, campaignId, 'feat');
  const lists = toolLists(db, codes);
  const langList = languageList(db, codes);
  const originFeats = [
    ...featsAll.filter((f) => f.category === 'O').map((f) => ({ name: f.name, source: f.source, homemade: false, text: entriesText(f.entries).join('\n'), grants: featGrants(f, f.name, lists), languages: featLanguageGrant(f, langList, 'species'), training: featTraining(f) })),
    ...homeFeats.filter((f) => f.category === 'O').map((f) => ({ name: f.name, source: 'Homemade', homemade: true, prerequisite: f.prerequisite, text: f.benefits || '' })),
  ];
  const backgrounds = [
    ...entities(db, 'background', codes).filter((b) => b.ability).map((b) => backgroundOption(b, featsAll, lists, langList)),
    ...shownHomebrew(db, campaignId, 'background').map((h) => ({
      name: h.name, source: 'Homemade', homemade: true, abilities: h.abilities, skills: h.skills, feat: h.feat,
      tool: h.tool, tools: { fixed: h.tool ? [h.tool] : [], choose: null }, featGrants: null, featLanguages: null, featTraining: null,
      equipment: h.equipment ? 'Background gear, or 50 GP' : '', description: h.description,
    })),
  ];
  return {
    settings, books: codes, tools: lists,
    // Languages players can learn (standard and rare), and the creation rule: Common plus two standard ones (rare too
    // when the DM allows them).
    languages: langList,
    startLanguages: { key: 'start', label: 'Starting languages', fixed: ['Common'], choose: 2, rare: !!settings.rareLanguages, ifKnownChoose: 0 },
    // Level-1 class features (written on the character: "Sorcerer 1: Innate Sorcery"), the ones that grant Expertise
    // (Rogue: two of your skill proficiencies) and languages.
    classes: entities(db, 'class', codes).map((c) => {
      const fs = featChoicesAt(c, 1).find((x) => x.categories.some((k) => /^FS/.test(k)));
      const f1 = classFeaturesAt(db, codes, c, 1);
      return { ...classOption(c), features: f1.map((f) => ({ name: f.name, text: f.text })), choices: classFeatureChoices(db, codes, c, 1), expertise: expertiseFrom(f1), languages: classLanguageGrant(f1, c.name, langList),
        fightingStyle: fs ? { count: fs.count, categories: fs.categories } : null, mastery: masteryCount(c, 1) || 0 };
    }),
    // Fighting Style feats (Fighter 1) and weapons with a mastery (Weapon Mastery at level 1).
    fightingStyles: featsAll.filter((f) => /^FS/.test(f.category || '')).map((f) => ({ name: f.name, source: f.source, category: f.category, text: entriesText(f.entries).join('\n') })),
    weapons: entities(db, 'baseItem', codes).filter((w) => Array.isArray(w.mastery) && w.mastery.length)
      .map((w) => ({ name: w.name, source: w.source, mastery: String(w.mastery[0]).split('|')[0], category: w.weaponCategory || '' }))
      .sort((x, y) => x.name.localeCompare(y.name)),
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

// Every spell of the allowed books (5etools objects).
export function allSpells(db, campaignId) {
  return entities(db, 'spell', allowedBookCodes(db, readSettings(db, campaignId)));
}

// Spells matching a 5etools filter ("level=0|class=Wizard", "level=1|school=E;D"), for the spells a feat lets you choose.
export function filterSpells(db, campaignId, filterText) {
  const f = parseFilter(filterText);
  return allSpells(db, campaignId).filter((s) => matchesFilter(s, f)).map(spellCard);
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
// extra: { spellIndex } — every spell of the allowed books, for the spells a feat gives (Magic Initiate).
export function checkDraft(ctx, draft, spellsOf, extra = {}) {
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

  // What the origin feats and the background give beyond skills: tools, "skills or tools" (Skilled), spells
  // (Magic Initiate). Background tools first, then each feat; nothing may repeat.
  const featPicks = (d.featPicks && typeof d.featPicks === 'object') ? d.featPicks : {};
  const ownedSkills = new Set([...given, ...picks, ...speciesPicks]);
  const tools = [];
  const featSpells = [];
  const featSkills = [];
  if (bg) {
    const r = checkFeatPicks({ tools: bg.tools || { fixed: [], choose: null }, skillsOrTools: null, spells: null }, { tools: d.bgPicks && d.bgPicks.tools }, { lists: ctx.tools, ownedSkills, ownedTools: tools, spellIndex: [], label: `Background ${bg.name}` });
    errors.push(...r.errors);
    tools.push(...r.tools);
  }
  const speciesFeatOpt = sp && sp.originFeat ? find(ctx.originFeats, d.speciesFeat) : null;
  const featSlots = [
    bg && bg.featGrants ? { key: 'background', grants: bg.featGrants, label: bg.feat.name } : null,
    speciesFeatOpt && speciesFeatOpt.grants ? { key: 'species', grants: speciesFeatOpt.grants, label: speciesFeatOpt.name } : null,
  ].filter(Boolean);
  for (const slot of featSlots) {
    const r = checkFeatPicks(slot.grants, featPicks[slot.key], { lists: ctx.tools, ownedSkills, ownedTools: tools, spellIndex: extra.spellIndex || [], label: slot.label });
    errors.push(...r.errors);
    for (const s of r.skills) { ownedSkills.add(s); featSkills.push(s); }
    tools.push(...r.tools);
    for (const s of r.spells) if (!featSpells.some((x) => x.name === s.name)) featSpells.push(s);
  }

  // Languages: Common and two standard ones (rare too when the DM allows), the class's (Rogue: Thieves' Cant and one
  // more; Druid: Druidic) and the origin feats' (Harper Agent, Cult of the Dragon Initiate). All of them chosen.
  const langGrants = [
    ctx.startLanguages || { key: 'start', label: 'Starting languages', fixed: ['Common'], choose: 2, rare: false, ifKnownChoose: 0 },
    cls && cls.languages,
    bg && bg.featLanguages ? { ...bg.featLanguages, key: 'background' } : null,
    speciesFeatOpt && speciesFeatOpt.languages ? { ...speciesFeatOpt.languages, key: 'species' } : null,
  ].filter(Boolean);
  const langOut = checkLanguageGrants(langGrants, d.languages, { list: ctx.languages || [{ name: 'Common', type: 'standard' }], known: [] });
  errors.push(...langOut.errors);

  // Expertise a level-1 class feature gives (Rogue): skills the character is proficient in.
  const expPicks = Array.isArray(d.expertise) ? d.expertise : [];
  if (cls && cls.expertise) {
    const okFrom = [...ownedSkills].filter((s) => !cls.expertise.from || cls.expertise.from.includes(s));
    const need = Math.min(cls.expertise.count, okFrom.length);
    if (expPicks.length !== need || new Set(expPicks).size !== expPicks.length || expPicks.some((s) => !okFrom.includes(s))) {
      errors.push(`Expertise: choose ${need} of your skill proficiencies.`);
    }
  } else if (expPicks.length) errors.push(`A level 1 ${cls ? cls.name : 'character'} has no Expertise.`);

  if (d.equipment !== 'A' && d.equipment !== 'B') errors.push('Choose starting gear or gold.');

  // Level-1 class feature choices (Divine Order, Primal Order, an Eldritch Invocation) and what they give: training
  // and extra cantrips (Thaumaturge, Magician).
  const fc = checkFeatureChoices(cls ? cls.choices : [], d.featureChoices);
  errors.push(...fc.errors);
  const optEffects = fc.picks.flatMap((p) => p.options.map((o) => o.effects || {}));
  const extraCantrips = optEffects.reduce((n, e) => n + (Number(e.cantrips) || 0), 0);

  // Spells.
  const cantrips = (d.spells && d.spells.cantrips) || [];
  const prepared = (d.spells && d.spells.prepared) || [];
  if (cls && cls.caster) {
    const list = spellsOf(cls.name);
    const has = (s, lvl) => list.some((x) => x.name === s.name && x.source === s.source && x.level === lvl);
    if (cantrips.length > cls.cantrips + extraCantrips || cantrips.some((s) => !has(s, 0))) errors.push(`Choose up to ${cls.cantrips + extraCantrips} ${cls.name} cantrips.`);
    if (prepared.length > cls.prepared || prepared.some((s) => !has(s, 1))) errors.push(`Choose up to ${cls.prepared} level 1 ${cls.name} spells.`);
  } else if (cantrips.length || prepared.length) errors.push(`A level 1 ${cls ? cls.name : 'character'} has no class spells.`);

  // Fighting Style (Fighter 1): one Fighting Style feat of the class's categories.
  let fightingStyle = null;
  if (cls && cls.fightingStyle) {
    fightingStyle = (ctx.fightingStyles || []).find((f) => cls.fightingStyle.categories.includes(f.category) && f.name === (d.fightingStyle && d.fightingStyle.name) && f.source === (d.fightingStyle && d.fightingStyle.source));
    if (!fightingStyle) errors.push('Choose a Fighting Style.');
  }
  // Weapon Mastery at level 1: that many different kinds of weapons.
  let mastery = [];
  if (cls && cls.mastery) {
    mastery = (Array.isArray(d.weaponMastery) ? d.weaponMastery : []).map((m) => (ctx.weapons || []).find((w) => w.name === (m && m.name) && w.source === (m && m.source))).filter(Boolean);
    if (mastery.length !== cls.mastery || new Set(mastery.map((w) => w.name)).size !== cls.mastery) errors.push(`Choose ${cls.mastery} kinds of weapon for Weapon Mastery.`);
  }

  const name = typeof d.name === 'string' ? d.name.trim().slice(0, 100) : '';
  if (!name) errors.push('Give your character a name.');
  if (errors.length) return { errors };

  const pb = proficiencyBonus(1);
  const conMod = mod(scores.con);
  const skillSet = [...given, ...picks, ...speciesPicks, ...featSkills];
  const character = {
    version: 1,
    name,
    classes: [{ name: cls.name, source: cls.source, level: 1, subclass: null, hd: cls.hd, hpGains: [] }],
    background: { name: bg.name, source: bg.source, homemade: bg.homemade },
    species: { name: sp.name, source: sp.source, version: d.speciesVersion || null },
    abilities: { method: a.method, base, bonus, scores },
    skills: skillSet,
    expertise: cls.expertise ? expPicks : [],
    saves: cls.saves,
    feats: [
      ...(bg.feat ? [{ ...bg.feat, from: `Background: ${bg.name}` }] : []),
      ...(sp.originFeat ? [{ name: d.speciesFeat.name, source: d.speciesFeat.source, from: `Species: ${sp.name}` }] : []),
      ...(fightingStyle ? [{ name: fightingStyle.name, source: fightingStyle.source, from: `${cls.name} 1: Fighting Style` }] : []),
    ],
    ...(mastery.length ? { weaponMastery: mastery.map((w) => ({ name: w.name, source: w.source, mastery: w.mastery })) } : {}),
    equipment: d.equipment,
    // granted: always-prepared spells (here: from feats, with kind 'feat', the feat as source and its free uses).
    spells: { cantrips, prepared, ability: cls.spellAbility, granted: featSpells },
    details: {
      alignment: String(d.alignment || '').slice(0, 40),
      languages: joinLanguages(langOut.added).slice(0, 300),
      appearance: String(d.appearance || '').slice(0, 4000),
      backstory: String(d.backstory || '').slice(0, 8000),
    },
    derived: {
      level: 1, proficiencyBonus: pb, hpMax: firstLevelHp(cls.hd, conMod), speed: (sp.versionSpeed && sp.versionSpeed[d.speciesVersion]) || sp.speed,
      hitDice: `1d${cls.hd}`, initiative: mod(scores.dex),
      armor: cls.armor, weapons: cls.weapons, tool: tools.join(', '), traits: sp.traits,
      // The class's level-1 features, in the lines a level up writes for later levels, with the choices made
      // ("Cleric 1: Divine Order (Protector)").
      features: featureLinesWithChoices(cls.name, 1, cls.features || [], fc.picks),
    },
    // The feature choices, for later levels and the character screen.
    ...(fc.picks.length ? { featureChoices: fc.picks.map((p) => ({ className: cls.name, level: 1, feature: p.key, picks: p.names })) } : {}),
    draft: d,
  };
  // Tough and Dwarven Toughness add hit points from level 1; Alert adds the proficiency bonus to initiative.
  character.derived.hpMax += extraHitPoints(character);
  character.derived.initiative += alertBonus(character);
  // Origin feats' speed (Transmuted Anatomy) and armor / weapon training (Tavern Brawler: improvised weapons).
  character.derived.speed += speedBonus(character);
  for (const t of [bg.featTraining, speciesFeatOpt && speciesFeatOpt.training, ...optEffects].filter(Boolean)) {
    character.derived.armor = addTraining(character.derived.armor, t.armor);
    character.derived.weapons = addTraining(character.derived.weapons, t.weapons);
  }
  return { errors: [], character };
}
