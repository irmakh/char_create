// Written by Irmak Hakman — 2026-11-21 17:22
// What a feat (or a background) grants beyond ability scores and plain skills: tool proficiencies (fixed or chosen),
// "skills or tools" picks (Skilled) and spells (Magic Initiate, Fey-Touched, Telekinetic…). Used by the creation
// wizard and by level up; both check the player's picks with checkFeatPicks.

import { skillName } from './core.js';

const title = (s) => String(s).replace(/(^|[\s(/-])(\w)/g, (m, a, b) => a + b.toUpperCase()).replace(/'S\b/g, "'s");
const ABIL = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

// The tool names the allowed books have, by kind (mundane items only: baseItems, or items without a rarity).
export function toolLists(db, codes) {
  const out = { artisan: [], instrument: [], gaming: [], other: [] };
  if (!codes.length) return out;
  const q = `SELECT type, data_json FROM entities WHERE type IN ('baseItem','item') AND source IN (${codes.map(() => '?').join(',')})`;
  for (const r of db.prepare(q).all(...codes)) {
    const d = JSON.parse(r.data_json);
    const t = String(d.type || '').split('|')[0];
    const kind = { AT: 'artisan', INS: 'instrument', GS: 'gaming', T: 'other' }[t];
    if (!kind) continue;
    if (r.type === 'item' && d.rarity && d.rarity !== 'none') continue;
    if (!out[kind].includes(d.name)) out[kind].push(d.name);
  }
  for (const k of Object.keys(out)) out[k].sort();
  return out;
}
export const allTools = (lists) => [...lists.artisan, ...lists.instrument, ...lists.gaming, ...lists.other];

// A canonical tool name ("carpenter's tools" → "Carpenter's Tools") from the book's own spelling when it has one.
function toolName(key, lists) {
  const hit = allTools(lists).find((n) => n.toLowerCase() === String(key).toLowerCase());
  return hit || title(key);
}

// toolProficiencies [{ "cook's utensils": true }] / [{ choose: { from, count } }] / [{ anyMusicalInstrument: 3 }] →
// { fixed: [names], choose: { count, from: [names], label } | null }
export function toolGrants(list, lists) {
  const first = (list || [])[0];
  if (!first) return { fixed: [], choose: null };
  const fixed = [];
  let choose = null;
  const any = { anyArtisansTool: ['artisan', "Artisan's Tools"], anyMusicalInstrument: ['instrument', 'Musical Instruments'], anyGamingSet: ['gaming', 'Gaming Sets'], anyTool: [null, 'Tools'] };
  for (const [k, v] of Object.entries(first)) {
    if (k === 'choose' && v && Array.isArray(v.from)) choose = { count: v.count || 1, from: v.from.map((x) => toolName(x, lists)), label: 'Tools' };
    else if (any[k]) {
      const [kind, label] = any[k];
      choose = { count: Number(v) || 1, from: kind ? lists[kind] : allTools(lists), label };
    } else if (v === true) fixed.push(toolName(k, lists));
  }
  return { fixed, choose };
}

// A 5etools spell filter: "level=0|class=Cleric;Wizard|school=N" → { levels, classes, schools, ritual }.
export function parseFilter(s) {
  const f = { levels: null, classes: null, schools: null, ritual: false, text: String(s) };
  for (const part of String(s).split('|')) {
    const [k, v = ''] = part.split('=');
    const vals = v.split(';').map((x) => x.trim()).filter(Boolean);
    const key = k.trim().toLowerCase();
    if (key === 'level') f.levels = vals.map(Number);
    else if (key === 'class') f.classes = vals.map(title);
    else if (key === 'school') f.schools = vals.map((x) => x.toUpperCase());
    else if (key === 'components & miscellaneous' && /ritual/i.test(v)) f.ritual = true;
  }
  return f;
}
export function matchesFilter(spell, f) {
  if (f.levels && !f.levels.includes(spell.level ?? 0)) return false;
  if (f.classes && !(spell._classes || []).some((c) => f.classes.some((n) => n.toLowerCase() === String(c.name).toLowerCase()))) return false;
  if (f.schools && !f.schools.includes(String(spell.school || '').toUpperCase())) return false;
  if (f.ritual && !(spell.meta && spell.meta.ritual)) return false;
  return true;
}
// Readable label for a choice: "Cleric cantrip", "level 1 Enchantment or Divination spell".
const SCHOOL = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };
function filterLabel(f) {
  const lv = f.levels && f.levels.length === 1 ? (f.levels[0] === 0 ? 'cantrip' : `level ${f.levels[0]} spell`) : 'spell';
  const cls = f.classes ? `${f.classes.join(' or ')} ` : '';
  const sch = f.schools ? `${f.schools.map((x) => SCHOOL[x] || x).join(' or ')} ` : '';
  return `${cls}${sch}${f.ritual ? 'ritual ' : ''}${lv}`.replace(/^\w/, (c) => c.toUpperCase());
}

// One additionalSpells entry → { label, ability, fixed: [{ref, uses}], choose: [{key, filter, count, label, uses}] }.
// Only what a character has from the start ("_" or level-keyed up to charLevel) is read; "s1"-style keys (spell slot
// levels) up to slotLevel.
function spellOption(a, idx, charLevel, slotLevel = 0) {
  const fixed = [];
  const choose = [];
  const add = (item, uses) => {
    if (typeof item === 'string') fixed.push({ ref: item.split('#')[0], uses });
    else if (item && typeof item.choose === 'string') {
      const filter = parseFilter(item.choose);
      choose.push({ key: `${idx}:${choose.length}`, filter, count: item.count || 1, label: filterLabel(filter), uses });
    }
  };
  const walk = (node, uses) => {
    if (Array.isArray(node)) { for (const x of node) add(x, uses); return; }
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.will)) for (const x of node.will) add(x, 0);
    for (const [per, byCount] of Object.entries(node.daily || {})) for (const x of [].concat(byCount)) add(x, parseInt(per, 10) || 1);
    for (const [per, byCount] of Object.entries(node.rest || {})) for (const x of [].concat(byCount)) add(x, parseInt(per, 10) || 1);
  };
  for (const kind of ['known', 'prepared', 'innate']) {
    for (const [lv, node] of Object.entries(a[kind] || {})) {
      // "s3": once you have spell slots of level 3 (the Adept feats); a number: from that character level.
      const slot = /^s(\d)$/.exec(lv);
      if (slot ? Number(slot[1]) > slotLevel : lv !== '_' && !(Number(lv) >= 1 && Number(lv) <= charLevel)) continue;
      walk(node, 0);
    }
  }
  const ab = a.ability;
  const ability = !ab ? null : typeof ab === 'string' ? ab : ab.choose ? ab.choose.filter((x) => ABIL.includes(x)) : null;
  return { label: (a.name || '').replace(/\s+Spells$/i, '') || null, ability, fixed, choose };
}

// A feat (5etools data) as the wizard / level up offer it. refName: the name the background or choice used
// ("Magic Initiate; Wizard" picks that version's spell list).
export function featGrants(f, refName, lists, charLevel = 1, slotLevel = 0) {
  if (!f) return null;
  const tools = toolGrants(f.toolProficiencies, lists);
  // Skilled: "three skills or tools".
  let skillsOrTools = null;
  const stl = (f.skillToolLanguageProficiencies || [])[0];
  if (stl && Array.isArray(stl.choose)) {
    const c = stl.choose.find((x) => (x.from || []).includes('anyTool') || (x.from || []).includes('anySkill'));
    if (c) skillsOrTools = { count: c.count || 1, skills: (c.from || []).includes('anySkill'), tools: (c.from || []).includes('anyTool') };
  }
  let add = f.additionalSpells;
  const ver = refName && (f._versions || []).find((v) => v && v.name && v.name.toLowerCase() === String(refName).toLowerCase() && v.additionalSpells);
  if (ver) add = ver.additionalSpells;
  const options = (add || []).map((a, i) => spellOption(a, i, charLevel, slotLevel)).filter((o) => o.fixed.length || o.choose.length);
  // "Magic Initiate; Wizard" → "Magic Initiate (Wizard)" as the spells' source on the sheet.
  const spells = options.length ? { options, from: ver ? ver.name.replace(/;\s*(.+)$/, ' ($1)') : f.name } : null;
  if (!tools.fixed.length && !tools.choose && !skillsOrTools && !spells) return null;
  return { tools, skillsOrTools, spells };
}

/**
 * Checks the picks for one feat's grants. picks: { tools: [], skills: [], option: 0, ability: 'int', spells: { key: [{name, source}] } }
 * ctx: { lists, ownedSkills: Set, ownedTools: Set, spellIndex: [5etools spells], label }
 * → { errors, skills: [], tools: [], spells: [{ name, source, level, from, kind: 'feat', uses, ability }] }
 */
export function checkFeatPicks(grants, picks, ctx) {
  const errors = [];
  const out = { errors, skills: [], tools: [], spells: [] };
  if (!grants) return out;
  const p = picks || {};
  const label = ctx.label || 'Feat';
  const owned = new Set([...(ctx.ownedTools || [])].map((x) => x.toLowerCase()));
  for (const t of grants.tools.fixed) if (!owned.has(t.toLowerCase())) out.tools.push(t);
  const toolPicks = Array.isArray(p.tools) ? p.tools.map(String) : [];
  const skillPicks = Array.isArray(p.skills) ? p.skills.map(skillName).filter(Boolean) : [];
  const allT = allTools(ctx.lists).map((x) => x.toLowerCase());
  const dupe = (arr) => arr.some((x, i) => arr.findIndex((y) => y.toLowerCase() === x.toLowerCase()) !== i);
  if (grants.tools.choose) {
    const c = grants.tools.choose;
    const from = c.from.map((x) => x.toLowerCase());
    const pool = from.filter((x) => !owned.has(x));
    const need = Math.min(c.count, pool.length);
    if (toolPicks.length !== need) errors.push(`${label}: choose ${need} ${c.label.toLowerCase()}.`);
    if (toolPicks.some((t) => !from.includes(t.toLowerCase()))) errors.push(`${label}: choose tools from its list.`);
    if (toolPicks.some((t) => owned.has(t.toLowerCase()))) errors.push(`${label}: you already have one of those tools.`);
    if (dupe(toolPicks)) errors.push(`${label}: a tool is chosen twice.`);
    out.tools.push(...toolPicks.map((t) => toolName(t, ctx.lists)));
  } else if (grants.skillsOrTools) {
    const g = grants.skillsOrTools;
    if (skillPicks.length + toolPicks.length !== g.count) errors.push(`${label}: choose ${g.count} ${g.skills && g.tools ? 'skills or tools' : g.tools ? 'tools' : 'skills'} in total.`);
    if (skillPicks.length && !g.skills) errors.push(`${label}: gives no skills.`);
    if (toolPicks.length && !g.tools) errors.push(`${label}: gives no tools.`);
    if (skillPicks.some((s) => ctx.ownedSkills.has(s))) errors.push(`${label}: you already have one of those skills.`);
    if (toolPicks.some((t) => !allT.includes(t.toLowerCase()))) errors.push(`${label}: unknown tool.`);
    if (toolPicks.some((t) => owned.has(t.toLowerCase()))) errors.push(`${label}: you already have one of those tools.`);
    if (dupe(skillPicks) || dupe(toolPicks)) errors.push(`${label}: something is chosen twice.`);
    out.skills.push(...skillPicks);
    out.tools.push(...toolPicks.map((t) => toolName(t, ctx.lists)));
  } else if (toolPicks.length || skillPicks.length) errors.push(`${label}: gives no skill or tool choice.`);

  if (grants.spells) {
    const opts = grants.spells.options;
    const idx = opts.length === 1 ? 0 : Number(p.option);
    const o = opts[idx];
    if (!o) { errors.push(`${label}: choose a spell list.`); return out; }
    const from = o.label && opts.length > 1 ? `${grants.spells.from} (${o.label})` : grants.spells.from;
    let ability = null;
    if (Array.isArray(o.ability)) {
      if (!o.ability.includes(p.ability)) errors.push(`${label}: choose the spellcasting ability (${o.ability.map((x) => x.toUpperCase()).join(', ')}).`);
      else ability = p.ability;
    } else if (o.ability && o.ability !== 'inherit') ability = o.ability;
    const find = (ref) => {
      const [n, src] = ref.split('|');
      return ctx.spellIndex.find((s) => s.name.toLowerCase() === n.toLowerCase() && (!src || s.source.toLowerCase() === src.toLowerCase()))
        || ctx.spellIndex.find((s) => s.name.toLowerCase() === n.toLowerCase());
    };
    for (const fx of o.fixed) {
      const s = find(fx.ref);
      out.spells.push({ name: s ? s.name : title(fx.ref.split('|')[0]), source: s ? s.source : (fx.ref.split('|')[1] || '').toUpperCase(), level: s ? s.level || 0 : 0, from, kind: 'feat', uses: fx.uses, ability });
    }
    const chosen = (p.spells && typeof p.spells === 'object') ? p.spells : {};
    const seen = new Set(out.spells.map((s) => s.name.toLowerCase()));
    for (const c of o.choose) {
      const list = Array.isArray(chosen[c.key]) ? chosen[c.key] : [];
      if (list.length !== c.count) errors.push(`${label}: choose ${c.count} ${c.label.toLowerCase()}${c.count > 1 ? 's' : ''}.`);
      for (const ref of list) {
        const s = ctx.spellIndex.find((x) => x.name === (ref && ref.name) && x.source === (ref && ref.source));
        if (!s || !matchesFilter(s, c.filter)) { errors.push(`${label}: ${ref && ref.name ? ref.name : 'a spell'} is not a ${c.label.toLowerCase()}.`); continue; }
        if (seen.has(s.name.toLowerCase())) { errors.push(`${label}: ${s.name} is chosen twice.`); continue; }
        seen.add(s.name.toLowerCase());
        out.spells.push({ name: s.name, source: s.source, level: s.level || 0, from, kind: 'feat', uses: c.uses, ability });
      }
    }
  }
  return out;
}

// "Cook's Utensils, Lute" ⇄ list, for the sheet's tool text.
export const splitTools = (text) => String(text || '').split(/\s*,\s*|\n/).map((x) => x.trim()).filter(Boolean);
