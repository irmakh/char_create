// Written by Irmak Hakman — 2026-11-19 19:45
// Level up (2024 rules): what the next level offers for a character in a campaign, and applying the chosen options.

import crypto from 'node:crypto';
import { ABILITIES, ABILITY_NAMES, mod, proficiencyBonus, averageHitDie, levelUpHp, entriesText } from './core.js';
import { readSettings, allowedBookCodes } from '../../routes/settings.js';
import { shownHomebrew } from '../../routes/homebrew.js';

function rows(db, type, codes, where = '', args = []) {
  if (!codes.length) return [];
  return db.prepare(`SELECT data_json FROM entities WHERE type = ? AND source IN (${codes.map(() => '?').join(',')}) ${where} ORDER BY name`)
    .all(type, ...codes, ...args).map((r) => JSON.parse(r.data_json));
}

// Highest spell level a class can prepare at a class level, from its caster progression.
export function maxSpellLevel(progression, level) {
  if (progression === 'full') return Math.min(9, Math.ceil(level / 2));
  if (progression === 'half' || progression === 'artificer') return Math.min(5, Math.ceil(level / 4));
  if (progression === '1/3') return level < 3 ? 0 : Math.min(4, Math.ceil((level - 2) / 6) + 0);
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

function classFeaturesAt(db, codes, cls, level) {
  return rows(db, 'classFeature', codes, `AND json_extract(data_json, '$.className') = ? AND json_extract(data_json, '$.level') = ?`, [cls.name, level])
    .filter((f) => !f.classSource || f.classSource === cls.source)
    .map((f) => ({ name: f.name, text: entriesText(f.entries).join(' ').slice(0, 600) }));
}

function subclassFeaturesAt(db, codes, cls, sub, level) {
  if (!sub) return [];
  return rows(db, 'subclassFeature', codes, `AND json_extract(data_json, '$.className') = ? AND json_extract(data_json, '$.level') = ?`, [cls.name, level])
    .filter((f) => f.subclassShortName === sub.shortName && f.subclassSource === sub.source)
    .map((f) => ({ name: f.name, text: entriesText(f.entries).join(' ').slice(0, 600) }));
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

  const detail = paths.filter((p) => p.ok).map((p) => {
    const data = classes.find((c) => c.name === p.name && c.source === p.source);
    const own = ch.classes.find((c) => c.name === p.name);
    const lvl = p.newClassLevel;
    const feats = classFeaturesAt(db, codes, data, lvl);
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
    // "Ability Score Improvement" is itself a feat in the 2024 data; it is the main option, not an "other feat".
    const featOptions = !asi && !boon ? [] : [
      ...featsAll.filter((f) => (boon ? f.category === 'EB' : f.category === 'G') && !/^ability score improvement$/i.test(f.name) && (f.repeatable || !taken.has(f.name)))
        .map((f) => ({ name: f.name, source: f.source, homemade: false, prerequisite: prereqText(f), ability: featAbility(f.ability) })),
      ...homeFeats.filter((f) => (boon ? f.category === 'EB' : f.category === 'G') && f.minLevel <= featLevel && (f.repeatable || !taken.has(f.name)))
        .map((f) => ({ name: f.name, source: 'Homemade', homemade: true, prerequisite: f.prerequisite, ability: homeFeatAbility(f, boon) })),
    ];
    return {
      name: p.name, source: p.source, newClassLevel: lvl, multiclass: p.multiclass,
      hp: { faces, average: averageHitDie(faces), conMod, firstLevel: false },
      features: [...feats, ...subclassFeaturesAt(db, codes, data, sub, lvl)],
      subclassChoice: subNow ? { title: data.subclassTitle || 'Subclass', options: subclasses } : null,
      firstSubclassLevel: firstSubclassLevel(data),
      asi, boon, featsAllowed: settings.feats, featOptions,
      spells: {
        caster: !!(cantripsNow || prepNow), cantrips: Math.max(0, cantripsNow - cantripsBefore), prepared: Math.max(0, prepNow - prepBefore),
        maxLevel: maxSpellLevel(data.casterProgression, lvl), ability: data.spellcastingAbility || null,
      },
    };
  });
  return { settings, total, newTotal: total + 1, proficiencyBonus: proficiencyBonus(total + 1), paths, options: detail };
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
  const hadS = new Set(sp(prev));
  for (const s of sp(next).filter((x) => !hadS.has(x))) out.push({ label: 'New spell', before: '', after: s });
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
  if (o.asi) {
    if (c.asi && c.asi.mode === 'feat') {
      if (!opts.settings.feats) errors.push('Feats instead of Ability Score Improvement are off in this campaign.');
      const f = o.featOptions.find((x) => x.name === (c.asi.feat && c.asi.feat.name) && x.source === (c.asi.feat && c.asi.feat.source));
      if (!f) errors.push('Choose a feat you can take.');
      else {
        const r = applyFeatAbility(f, c.asi.featAbility, scores);
        if (r.error) errors.push(r.error);
        else newFeats.push({ name: f.name, source: f.source, from: `Level ${opts.newTotal}`, increases: r.increases });
      }
    } else {
      const inc = (c.asi && c.asi.increases) || {};
      const vals = ABILITIES.map((a) => Number(inc[a]) || 0);
      const pattern = vals.filter(Boolean).sort().join();
      if (!(pattern === '2' || pattern === '1,1')) errors.push('Ability Score Improvement: +2 to one score, or +1 to two.');
      ABILITIES.forEach((a, i) => { scores[a] += vals[i]; });
      if (ABILITIES.some((a) => scores[a] > 20)) errors.push('No score can go above 20.');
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

  // Spells: new cantrips / prepared spells, from the class list up to the highest level it can prepare.
  const addC = (c.spells && c.spells.cantrips) || [];
  const addP = (c.spells && c.spells.prepared) || [];
  if (addC.length > o.spells.cantrips) errors.push(`Choose at most ${o.spells.cantrips} new cantrips.`);
  if (addP.length > o.spells.prepared) errors.push(`Choose at most ${o.spells.prepared} new spells.`);
  if (addC.length || addP.length) {
    const codes = allowedBookCodes(db, opts.settings);
    const list = rows(db, 'spell', codes).filter((s) => (s._classes || []).some((k) => k.name === o.name));
    const ok = (s, lvlOk) => list.some((x) => x.name === s.name && x.source === s.source && lvlOk(x.level));
    if (addC.some((s) => !ok(s, (l) => l === 0))) errors.push('New cantrips must be from the class list.');
    if (addP.some((s) => !ok(s, (l) => l >= 1 && l <= o.spells.maxLevel))) errors.push(`New spells must be from the class list, level ${o.spells.maxLevel} or lower.`);
  }
  if (errors.length) return { errors };

  const next = JSON.parse(JSON.stringify(ch));
  let own = next.classes.find((k) => k.name === o.name && k.source === o.source);
  if (!own) { own = { name: o.name, source: o.source, level: 0, subclass: null, hd: o.hp.faces, hpGains: [] }; next.classes.push(own); }
  own.level += 1;
  if (subclass) own.subclass = subclass;
  own.hpGains = [...(own.hpGains || []), { level: own.level, method, rolled, gain }];
  next.abilities.scores = scores;
  next.feats = [...(next.feats || []), ...newFeats];
  next.spells = {
    ...next.spells,
    cantrips: [...(next.spells.cantrips || []), ...addC.map((s) => ({ name: s.name, source: s.source }))],
    prepared: [...(next.spells.prepared || []), ...addP.map((s) => ({ name: s.name, source: s.source }))],
    ability: next.spells.ability || o.spells.ability,
  };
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
    initiative: mod(scores.dex),
    features: [...(next.derived.features || []), ...[...o.features, ...subclassFeatsNow].map((f) => `${o.name} ${own.level}: ${f.name}`)],
  };
  next.levelLog = [...(next.levelLog || []), { level: total, class: o.name, classLevel: own.level, hp: { method, rolled, gain }, subclass: subclass ? subclass.name : null, feats: newFeats.map((f) => f.name), at: new Date().toISOString() }];
  return { errors: [], character: next, gain, rolled, rollLater, hpDie: { faces: o.hp.faces, conMod: o.hp.conMod } };
}
