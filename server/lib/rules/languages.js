// Written by Irmak Hakman — 2026-11-21 17:10
// Languages (2024 rules): the standard and rare languages of the allowed books, what a character knows (kept as the
// sheet's comma list in details.languages), and language grants with the player's picks.
//
// A grant: { key, label, fixed: ['Thieves\' Cant'], choose: n, rare: bool, ifKnownChoose: n }
//   fixed: languages it gives; choose: how many the player picks; rare: rare languages may be picked too (otherwise
//   standard only); ifKnownChoose: when every fixed language is known already, pick this many instead (Cult of the
//   Dragon Initiate: Draconic, or another language if you know Draconic).

import { plain } from './core.js';

const norm = (s) => String(s || '').trim().toLowerCase();

// The languages players can learn: the allowed books' standard and rare ones (monster languages have no type).
// → [{ name, source, type: 'standard' | 'rare' }], Common first, then standard, then rare, by name.
export function languageList(db, codes) {
  const out = [];
  if (codes.length) {
    const q = `SELECT data_json FROM entities WHERE type = 'language' AND source IN (${codes.map(() => '?').join(',')})`;
    for (const r of db.prepare(q).all(...codes)) {
      const d = JSON.parse(r.data_json);
      if (d.type !== 'standard' && d.type !== 'rare') continue;
      if (out.some((x) => norm(x.name) === norm(d.name))) continue;
      out.push({ name: d.name, source: d.source, type: d.type });
    }
  }
  if (!out.some((x) => norm(x.name) === 'common')) out.push({ name: 'Common', source: '', type: 'standard' });
  const rank = (x) => (norm(x.name) === 'common' ? 0 : x.type === 'standard' ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

// "Common, Elvish; Dwarvish" ⇄ ['Common', 'Elvish', 'Dwarvish'].
export const splitLanguages = (text) => String(text || '').split(/\s*[,;\n]\s*/).map((x) => x.trim()).filter(Boolean);
export const joinLanguages = (names) => names.join(', ');

// A language text matched to the books: known names in the books' spelling, and what the books do not have.
export function matchLanguages(text, list) {
  const known = [];
  const unknown = [];
  for (const raw of splitLanguages(text)) {
    const hit = list.find((l) => norm(l.name) === norm(raw) || norm(l.name) === norm(plain(raw)));
    if (hit) { if (!known.includes(hit.name)) known.push(hit.name); } else if (!unknown.includes(raw)) unknown.push(raw);
  }
  return { known, unknown };
}

// The languages a feat's 5etools data gives: languageProficiencies [{ draconic: true }, { any: 1 }] (the second entry
// is the alternative when the first is known already), [{ "thieves' cant": true }], [{ anyStandard: 2 }].
export function featLanguageGrant(f, list, key = 'feat', label) {
  const lp = (f && f.languageProficiencies) || [];
  if (!lp.length) return null;
  const nameOf = (k) => (list.find((l) => norm(l.name) === norm(k)) || {}).name || k.replace(/(^|[\s'-])(\w)/g, (m, a, b) => a + b.toUpperCase());
  const read = (o) => {
    const fixed = [];
    let choose = 0;
    let rare = true;
    for (const [k, v] of Object.entries(o || {})) {
      if (k === 'any' || k === 'anyRare') choose += Number(v) || 1;
      else if (k === 'anyStandard') { choose += Number(v) || 1; rare = false; }
      else if (k === 'choose' && v && Array.isArray(v.from)) choose += v.count || 1;
      else if (v === true) fixed.push(nameOf(k));
    }
    return { fixed, choose, rare };
  };
  const first = read(lp[0]);
  const alt = lp[1] ? read(lp[1]) : null;
  return { key, label: label || f.name, fixed: first.fixed, choose: first.choose, rare: first.rare && (!alt || alt.rare),
    ifKnownChoose: first.fixed.length && alt && !alt.fixed.length ? alt.choose : 0 };
}

// Languages class features give, by feature name (2024): Rogue 1 Thieves' Cant (and one more), Druid 1 Druidic,
// Ranger 2 Deft Explorer (two). features: [{ name }] gained at this class level.
const CLASS_LANGUAGES = {
  "thieves' cant": { fixed: ["Thieves' Cant"], choose: 1 },
  druidic: { fixed: ['Druidic'], choose: 0 },
  'deft explorer': { fixed: [], choose: 2 },
};
export function classLanguageGrant(features, className, list) {
  const fixed = [];
  let choose = 0;
  for (const f of features || []) {
    const g = CLASS_LANGUAGES[norm(f.name)];
    if (!g) continue;
    for (const n of g.fixed) fixed.push((list.find((l) => norm(l.name) === norm(n)) || {}).name || n);
    choose += g.choose;
  }
  return fixed.length || choose ? { key: 'class', label: className, fixed, choose, rare: true, ifKnownChoose: 0 } : null;
}

// Checks the picks for a list of grants, in order, on top of the languages known before.
// picks: { [grant.key]: ['Elvish', …] }; ctx: { list, known: [names] } → { errors, added: [names], need: { key: n } }
export function checkLanguageGrants(grants, picks, ctx) {
  const errors = [];
  const added = [];
  const need = {};
  const known = new Set((ctx.known || []).map(norm));
  const p = picks && typeof picks === 'object' ? picks : {};
  // Every grant's fixed languages first, so a pick never takes one that another grant gives anyway.
  const wasKnown = new Set(known);
  for (const g of grants) for (const n of g.fixed) if (!known.has(norm(n))) { known.add(norm(n)); added.push(n); }
  for (const g of grants) {
    const count = g.choose + (g.ifKnownChoose && g.fixed.every((n) => wasKnown.has(norm(n))) ? g.ifKnownChoose : 0);
    const list = Array.isArray(p[g.key]) ? p[g.key].map(String) : [];
    const pool = ctx.list.filter((l) => (g.rare || l.type === 'standard') && !known.has(norm(l.name)));
    need[g.key] = Math.min(count, pool.length);
    if (!count) { if (list.length) errors.push(`${g.label}: gives no language to choose.`); continue; }
    const want = need[g.key];
    if (list.length !== want) errors.push(`${g.label}: choose ${want} language${want === 1 ? '' : 's'}.`);
    for (const x of list) {
      const hit = ctx.list.find((l) => norm(l.name) === norm(x));
      if (!hit) errors.push(`${g.label}: ${x} is not a language in the allowed books.`);
      else if (known.has(norm(hit.name))) errors.push(`${g.label}: you already know ${hit.name}.`);
      else if (!g.rare && hit.type !== 'standard') errors.push(`${g.label}: ${hit.name} is a rare language; choose a standard one.`);
      else { known.add(norm(hit.name)); added.push(hit.name); }
    }
  }
  return { errors, added, need };
}
