// Written by Irmak Hakman — 2026-12-08 17:53
// cc character ⇄ char-sheet sheet. char-sheet stores one flat object of mostly string values keyed by the sheet's
// data-keys (context/charsheet_api_requests.md). cc writes only the keys it manages and keeps every other key
// (items, coins, roll history, …) as char-sheet has it.

import { ABILITIES, SKILLS, mod, signed, skillName, sheetNumbers, bonusesFrom } from './core.js';
import { featLines, featName } from './adopt.js';
import { appendFeatText, removeFeatText } from '../../../public/js/lib/feattext.js';
import { sheetSpellFrom5e, classesOf } from '../charsheet-spells.js';
import { splitTools } from './featgrants.js';
import { masteryLine, speciesSpeed, speedBonus } from './features.js';

const ABILITY_FULL = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
// A feat's spell (Magic Initiate…): the feat is its source; a spell it lets you cast without a slot gets its uses
// per Long Rest; the feat's spellcasting ability goes in the notes (char-sheet has no per-spell ability).
function featSpellExtra(g) {
  const extra = {};
  if (g.uses && Number(g.level) > 0) Object.assign(extra, { uses: g.uses, recharge: 'long', noSlot: true });
  if (g.ability && ABILITY_FULL[g.ability]) extra.notes = `${g.from}: ${ABILITY_FULL[g.ability]} is the spellcasting ability.${extra.uses ? ' Once per Long Rest without a spell slot.' : ''}`;
  return extra;
}

const UNIT = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', minute: 'minute', hour: 'hour' };

// A 5etools spell → char-sheet's sheet spell (normalizeSpell in char-sheet fills the rest).
// A spell as char-sheet's own "Add from library" makes it (its spellFrom5e), with prepared state and source:
// a granted spell (domain, oath…) is always prepared with its subclass as source; otherwise the character's class
// when the spell is on its list, or the subclass that casts it (Eldritch Knight, Arcane Trickster).
export function spellFor(ch, raw, preparedSet) {
  const key = `${raw.name}|${raw.source}`;
  const granted = ((ch.spells && ch.spells.granted) || []).find((g) => g.name === raw.name && g.source === raw.source);
  const on = classesOf(raw);
  const own = ch.classes.find((k) => on.some((c) => c.toLowerCase() === String(k.name).toLowerCase()));
  const caster = ch.classes.find((k) => k.subclass && k.subclass.name);
  if (granted && granted.kind === 'feat') {
    return sheetSpellFrom5e(raw, { prepared: true, always: true, source: { kind: 'feat', detail: granted.from || '' }, extra: featSpellExtra(granted) });
  }
  const source = granted ? { kind: 'subclass', detail: granted.from || '' }
    : own ? { kind: 'class', detail: own.name }
      : caster ? { kind: 'subclass', detail: caster.subclass.name } : undefined;
  return sheetSpellFrom5e(raw, { prepared: raw.level === 0 || preparedSet.has(key) || !!granted, always: !!granted, source });
}

// (Older, slimmer sheet spell; kept for reference. Sends use spellFor.)
export function sheetSpell(s, prepared) {
  const t = (s.time || [])[0];
  const r = s.range || {};
  const dist = r.distance || {};
  const dur = (s.duration || [])[0] || {};
  const durText = dur.type === 'instant' ? 'Instantaneous'
    : dur.type === 'permanent' ? 'Until dispelled'
      : dur.type === 'special' ? 'Special'
        : dur.duration ? `${dur.concentration ? 'Concentration, up to ' : ''}${dur.duration.amount} ${dur.duration.type}${dur.duration.amount > 1 ? 's' : ''}` : '';
  return {
    name: s.name,
    level: s.level || 0,
    school: s.school || '',
    book: [s.source, s.page ? `p${s.page}` : ''].filter(Boolean).join(' '),   // like char-sheet: "XPHB p245"
    castText: t ? `${t.number} ${UNIT[t.unit] || t.unit}` : '',
    range: dist.type === 'self' ? 'Self' : dist.type === 'touch' ? 'Touch' : dist.amount ? `${dist.amount} ${dist.type}` : (r.type || ''),
    duration: durText,
    conc: !!dur.concentration,
    ritual: !!(s.meta && s.meta.ritual),
    prepared: !!prepared,
  };
}

// cc → the sheet keys cc manages. spellObjects: the full 5etools spell objects of the chosen spells.
export function toSheet(ch, spellObjects = []) {
  const level = ch.derived.level;
  const pb = ch.derived.proficiencyBonus;
  const out = {
    name: ch.name,
    class: ch.classes.length === 1 ? ch.classes[0].name : ch.classes.map((c) => `${c.name} ${c.level}`).join(' / '),
    subclass: ch.classes.map((c) => c.subclass && c.subclass.name).filter(Boolean).join(' / '),
    level: String(level),
    background: ch.background.name,
    species: ch.species.version ? `${ch.species.name} (${ch.species.version})` : ch.species.name,
    alignment: ch.details.alignment || '',
    languages: ch.details.languages || '',
    profbonus: String(pb),               // char-sheet's field is a number input: "2", not "+2"
    hpmax: String(ch.derived.hpMax),
    hd: ch.derived.hitDice || ch.classes.map((c) => `${c.level}d${c.hd}`).join(' + '),
    speed: String(ch.derived.speed),
    'speed-base': String(ch.derived.speed),
    init: signed(ch.derived.initiative),
    feats: ch.feats.map((f) => `${f.name} (${f.from})`).join('\n'),
    features: [
      (ch.derived.traits || []).length ? `Species traits: ${ch.derived.traits.join(', ')}` : '',
      ...(ch.derived.features || []),
      masteryLine(ch),
    ].filter(Boolean).join('\n'),
    'prof-armor': (ch.derived.armor || []).join(', '),
    'prof-wpn': (ch.derived.weapons || []).join(', '),
    'prof-tools': ch.derived.tool || '',
    appearance: ch.details.appearance || '',
    backstory: ch.details.backstory || '',
  };
  for (const a of ABILITIES) {
    const m = mod(ch.abilities.scores[a]);
    out[a] = String(ch.abilities.scores[a]);
    const prof = ch.saves.includes(a);
    out[`save-prof-${a}`] = prof;
    out[`save-${a}`] = signed(m + (prof ? pb : 0) + ((ch.bonuses || {})[`save-${a}`] || 0));   // + a bonus cc does not model
  }
  const expertise = ch.expertise || [];
  SKILLS.forEach(([n, ab], i) => {
    const prof = ch.skills.includes(n);
    const exp = expertise.includes(n);
    out[`sk-prof-${i}`] = prof;
    if (exp) out[`sk-exp-${i}`] = true;
    out[`sk-${i}`] = signed(mod(ch.abilities.scores[ab]) + (prof ? pb : 0) * (exp ? 2 : 1) + ((ch.bonuses || {})[`sk-${i}`] || 0));
  });
  const prepared = new Set([...(ch.spells.prepared || []), ...(ch.spells.granted || [])].map((s) => `${s.name}|${s.source}`));
  // Cantrips and prepared spells are ticked; known-only spells (ch.spells.known) are not.
  out._spells = spellObjects.map((s) => spellFor(ch, s, prepared));

  // An adopted character keeps the sheet's own text: new feats and features go below it, and keys cc knows nothing
  // about (empty here) never blank what char-sheet has.
  if (ch.sheetText) {
    const newFeats = ch.feats.filter((f) => !f.fromSheet).map((f) => `${f.name} (${f.from})`);
    out.feats = [ch.sheetText.feats, ...newFeats].filter(Boolean).join('\n');
    out.features = [ch.sheetText.features, ...(ch.derived.features || []), masteryLine(ch)].filter(Boolean).join('\n');
    for (const k of Object.keys(out)) if (out[k] === '') delete out[k];
  }
  return out;
}

// After level ups: write only what changed between prev (cc's copy when it last matched the sheet) and next onto
// the sheet as it is. Values already on the sheet are never recalculated; gains are added on top of them.
// Returns { sheet, changes } or { error } when next is not a step forward from prev.
export function levelUpDelta(sheet, prev, next, newSpellObjects = []) {
  const s = { ...(sheet || {}) };
  const changes = [];
  const lvPrev = prev.derived.level;
  const lvNext = next.derived.level;
  // (No refusal when cc's copy is at a lower level, e.g. after restoring an older version: the user asked to be able
  // to send it. The differences are written in either direction and shown in the confirmation window first.)
  if (lvNext !== lvPrev) { s.level = String(lvNext); changes.push(`level ${lvPrev} → ${lvNext}`); }

  // Class text whenever cc's classes differ from when it last matched (a class added, a multiclass split changed, or
  // a step back that removed a class).
  const clsText = (c) => (c.classes.length === 1 ? c.classes[0].name : c.classes.map((k) => `${k.name} ${k.level}`).join(' / '));
  if (clsText(next) !== clsText(prev)) { s.class = clsText(next); changes.push(`class: ${s.class}`); }

  // Subclasses: one chosen in these level ups is added to the sheet's text; one that is gone (a step back) is removed.
  const subs = (c) => c.classes.map((k) => k.subclass && k.subclass.name).filter(Boolean);
  const gone = subs(prev).filter((n) => !subs(next).includes(n));
  if (gone.length) {
    const kept = String(s.subclass || '').split('/').map((x) => x.trim()).filter((x) => x && !gone.includes(x));
    s.subclass = kept.join(' / ');
    changes.push(`removed subclass: ${gone.join(', ')}`);
  }
  for (const k of next.classes) {
    const before = prev.classes.find((p) => p.name === k.name);
    if (k.subclass && !(before && before.subclass)) {
      s.subclass = [String(s.subclass || '').trim(), k.subclass.name].filter(Boolean).join(' / ');
      changes.push(`subclass: ${k.subclass.name}`);
    }
  }

  // Tool proficiencies (a feat such as Chef or Poisoner): new ones are added to the sheet's tool text, ones that are
  // gone (a step back) are taken off it; tools the sheet already lists stay as they are.
  const tPrev = splitTools(prev.derived && prev.derived.tool);
  const tNext = splitTools(next.derived && next.derived.tool);
  const lower = (l) => l.map((x) => x.toLowerCase());
  const onSheetTools = splitTools(s['prof-tools']);
  const newTools = tNext.filter((t) => !lower(tPrev).includes(t.toLowerCase()) && !lower(onSheetTools).includes(t.toLowerCase()));
  const lostTools = tPrev.filter((t) => !lower(tNext).includes(t.toLowerCase()));
  if (newTools.length || lostTools.length) {
    const kept = onSheetTools.filter((t) => !lower(lostTools).includes(t.toLowerCase()));
    s['prof-tools'] = [...kept, ...newTools].join(', ');
    if (newTools.length) changes.push(`tools: ${newTools.join(', ')}`);
    if (lostTools.length && kept.length !== onSheetTools.length) changes.push(`removed tools: ${lostTools.join(', ')}`);
  }

  // A step back: features, feats, skills and spells the removed levels had brought are taken off the sheet again
  // (only what cc added; the sheet's own text and spells stay).
  if (lvNext < lvPrev) {
    // Feature lines cc wrote as "<Class> <level>: <name>" for class levels that are gone.
    const top = new Map(next.classes.map((k) => [k.name, k.level]));
    const lostLine = (line) => {
      const m = String(line).match(/^(.+?) (\d+): /);
      return !!m && prev.classes.some((k) => k.name === m[1]) && Number(m[2]) > (top.get(m[1]) || 0);
    };
    const before = String(s.features || '').split('\n');
    const kept = before.filter((l) => !lostLine(l.trim()));
    if (kept.length !== before.length) { s.features = kept.join('\n'); changes.push(`removed ${before.length - kept.length} feature line(s) of the removed levels`); }
    // Feats taken at the removed levels ("Level N").
    const nextKeys = new Set((next.feats || []).map((f) => `${f.name}|${f.from}`));
    const lostFeats = (prev.feats || []).filter((f) => !nextKeys.has(`${f.name}|${f.from}`) && /^Level \d+$/.test(f.from || ''));
    if (lostFeats.length) {
      s.feats = removeFeatText(s.feats, lostFeats.map((f) => ({ name: f.name, note: f.from })));
      changes.push(`removed feats: ${lostFeats.map((f) => f.name).join(', ')}`);
    }
  }

  // Hit points: the gain goes on top of the sheet's max HP (current HP is left alone).
  const gain = (next.derived.hpMax || 0) - (prev.derived.hpMax || 0);
  if (gain) {
    const base = Number(s.hpmax);
    s.hpmax = String((Number.isFinite(base) && String(s.hpmax).trim() !== '' ? base : prev.derived.hpMax) + gain);
    changes.push(`max HP ${gain > 0 ? '+' : '−'}${Math.abs(gain)}`);
  }

  // Hit dice: "4d6" becomes "5d6" when the sheet holds one simple pool of that die; otherwise left as it is.
  const levelsGained = lvNext - lvPrev;
  if (levelsGained !== 0 && next.classes.length === 1) {
    const m = String(s.hd || '').trim().match(/^(\d+)d(\d+)$/);
    if (m && Number(m[2]) === next.classes[0].hd && Number(m[1]) + levelsGained >= 1) { s.hd = `${Number(m[1]) + levelsGained}d${m[2]}`; changes.push(`hit dice ${s.hd}`); }
  }

  // Ability Score Improvements: added to the score on the sheet.
  for (const a of ABILITIES) {
    const d = (next.abilities.scores[a] || 0) - (prev.abilities.scores[a] || 0);
    if (d) {
      const base = Number(s[a]);
      s[a] = String((Number.isFinite(base) && String(s[a]).trim() !== '' ? base : prev.abilities.scores[a]) + d);
      changes.push(`${a.toUpperCase()} ${d > 0 ? '+' : '−'}${Math.abs(d)}`);
    }
  }

  // Proficiency bonus for the new level, whenever the sheet's is missing or different (the user asked for it to be
  // filled in automatically). char-sheet's field is a number input: a plain "3", never "+3". Skill and save
  // numbers are not touched.
  // (Also corrects a "+2" written by earlier versions, which char-sheet's number field could not show.)
  if (lvNext !== lvPrev || !/^\d+$/.test(String(s.profbonus ?? '').trim())) {
    const pb = String(next.derived.proficiencyBonus);
    if (String(s.profbonus ?? '').trim() !== pb) {
      s.profbonus = pb;
      changes.push(`proficiency bonus +${pb}`);
    }
  }

  // New feats and features: appended below what the sheet has.
  const key = (f) => `${f.name}|${f.from}`;
  const oldFeats = new Set((prev.feats || []).map(key));
  const newFeats = (next.feats || []).filter((f) => !oldFeats.has(key(f)));
  if (newFeats.length) {
    // In the sheet's own style (name above, explanation between dashed lines; or blocks; or lines).
    s.feats = appendFeatText(s.feats, newFeats.map((f) => ({ name: f.name, note: f.from })));
    changes.push(`feats: ${newFeats.map((f) => f.name).join(', ')}`);
  }
  const oldFeatures = new Set(prev.derived.features || []);
  const newFeatures = (next.derived.features || []).filter((f) => !oldFeatures.has(f));
  if (newFeatures.length) { s.features = [String(s.features || '').trim(), ...newFeatures].filter(Boolean).join('\n'); changes.push(`${newFeatures.length} new feature line(s)`); }

  // New skill proficiencies and expertise: the box is ticked and the bonus goes on top of the sheet's own value.
  const pb = next.derived.proficiencyBonus;
  const num = (v) => { const n = Number(String(v ?? '').replace('+', '').trim()); return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : null; };
  SKILLS.forEach(([n, ab], i) => {
    const gotProf = (next.skills || []).includes(n) && !(prev.skills || []).includes(n);
    const gotExp = (next.expertise || []).includes(n) && !(prev.expertise || []).includes(n);
    if (!gotProf && !gotExp) return;
    const base = num(s[`sk-${i}`]) ?? mod(next.abilities.scores[ab]) + ((prev.skills || []).includes(n) ? pb : 0);
    const add = (gotProf ? pb : 0) + (gotExp ? pb : 0);
    if (gotProf) s[`sk-prof-${i}`] = true;
    if (gotExp) s[`sk-exp-${i}`] = true;
    s[`sk-${i}`] = signed(base + add);
    changes.push(`${n}: ${gotExp && gotProf ? 'proficiency and expertise' : gotExp ? 'expertise' : 'proficiency'} (+${add})`);
  });
  // Skills / expertise that are gone (a step back): the box is unticked and the bonus taken off the sheet's value.
  SKILLS.forEach(([n], i) => {
    const lostProf = (prev.skills || []).includes(n) && !(next.skills || []).includes(n);
    const lostExp = (prev.expertise || []).includes(n) && !(next.expertise || []).includes(n);
    if (!lostProf && !lostExp) return;
    const pbPrev = prev.derived.proficiencyBonus;
    const take = (lostProf ? pbPrev : 0) + (lostExp ? pbPrev : 0);
    if (lostProf) s[`sk-prof-${i}`] = false;
    if (lostExp) s[`sk-exp-${i}`] = false;
    const cur = num(s[`sk-${i}`]);
    if (cur !== null) s[`sk-${i}`] = signed(cur - take);
    changes.push(`removed ${n} ${lostProf && lostExp ? 'proficiency and expertise' : lostExp ? 'expertise' : 'proficiency'} (−${take})`);
  });

  // New spells: added when the sheet does not have them; spells already there stay untouched.
  let onSheet = [];
  try { onSheet = JSON.parse(s._spells || '[]'); } catch { onSheet = []; }
  const have = new Set(onSheet.filter(Boolean).map((x) => String(x.name || '').toLowerCase()));
  const prepared = new Set([...(next.spells.prepared || []), ...(next.spells.granted || [])].map((x) => `${x.name}|${x.source}`));
  const add = newSpellObjects.filter((x) => !have.has(x.name.toLowerCase())).map((x) => spellFor(next, x, prepared));
  if (add.length) { s._spells = JSON.stringify([...onSheet, ...add]); changes.push(`spells: ${add.map((x) => x.name).join(', ')}`); onSheet = [...onSheet, ...add]; }
  // Spells cc's copy no longer has (a step back): removed from the sheet's list.
  const allSp = (c) => [...(c.spells.cantrips || []), ...(c.spells.prepared || []), ...(c.spells.known || []), ...(c.spells.granted || [])].map((x) => x.name.toLowerCase());
  const nextSp = new Set(allSp(next));
  const lostSp = new Set(allSp(prev).filter((x) => !nextSp.has(x)));
  if (lvNext < lvPrev && lostSp.size) {
    const keptSp = onSheet.filter((x) => !(x && lostSp.has(String(x.name || '').toLowerCase())));
    if (keptSp.length !== onSheet.length) {
      changes.push(`removed spells: ${onSheet.filter((x) => x && lostSp.has(String(x.name || '').toLowerCase())).map((x) => x.name).join(', ')}`);
      s._spells = JSON.stringify(keptSp);
    }
  }

  return { sheet: s, changes };
}

// ── The same on both sides ──────────────────────────────────────────────────────────────────────────────────────
// Every value cc holds is compared with the char-sheet sheet; "in sync" means no difference at all. Values only
// char-sheet keeps (current and temporary HP, items, coins, notes, armor class, roll history…) are not cc's and are
// never compared or written.
const LABEL = {
  name: 'Name', class: 'Class', subclass: 'Subclass', level: 'Level', background: 'Background', species: 'Species',
  alignment: 'Alignment', languages: 'Languages', profbonus: 'Proficiency bonus', hpmax: 'Max HP', hd: 'Hit dice',
  speed: 'Speed', 'speed-base': 'Base speed', init: 'Initiative', 'prof-armor': 'Armor proficiencies', 'prof-wpn': 'Weapon proficiencies',
  'prof-tools': 'Tool proficiencies', appearance: 'Appearance', backstory: 'Backstory',
};
for (const a of ABILITIES) { LABEL[a] = ABILITY_FULL[a]; LABEL[`save-${a}`] = `${ABILITY_FULL[a]} save`; LABEL[`save-prof-${a}`] = `${ABILITY_FULL[a]} save proficiency`; }
SKILLS.forEach(([n], i) => { LABEL[`sk-${i}`] = n; LABEL[`sk-prof-${i}`] = `${n} proficiency`; LABEL[`sk-exp-${i}`] = `${n} expertise`; });
const BOOL = (k) => /^(save-prof-|sk-prof-|sk-exp-)/.test(k);
// What cannot be seen does not count: line endings (\r\n), spaces at line ends, extra blank lines, a typographic
// minus (−1 = -1), "+2" = "2" = " 2", and list spacing ("Light,Medium" = "Light, Medium").
const LISTS = new Set(['prof-armor', 'prof-wpn', 'prof-tools', 'languages']);
const clean = (k, v) => {
  let t = String(v ?? '').replace(/\r/g, '').split('\n').map((l) => l.replace(/[ \t ]+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  t = t.replace(/^[−–]/, '-');
  if (k === 'speed' || k === 'speed-base') t = t.replace(/\s*(ft\.?|feet)$/i, '');   // "30 ft" = "30"
  if (LISTS.has(k)) t = t.split(/\s*[,;]\s*/).filter(Boolean).map((x) => x.toLowerCase()).sort().join(',');
  return t;
};
const same = (k, a, b) => {
  if (BOOL(k)) return isTrue(a) === isTrue(b);
  const x = clean(k, a), y = clean(k, b);
  // char-sheet's proficiency field is a number input: "+2" there shows as empty, so it must be the plain "2".
  if (k !== 'profbonus' && /^[+-]?\d+$/.test(x) && /^[+-]?\d+$/.test(y)) return Number(x) === Number(y);
  return x === y;
};
const shown = (k, v) => (BOOL(k) ? (isTrue(v) ? 'yes' : 'no') : String(v ?? '').trim() || '–');
const ccFeatures = (ch) => [
  ...(ch.sheetText ? [] : (ch.derived.traits || []).length ? [`Species traits: ${ch.derived.traits.join(', ')}`] : []),
  ...(ch.derived.features || []),
  masteryLine(ch),
].filter(Boolean);
const spellList = (sheet) => { try { const v = JSON.parse((sheet && sheet._spells) || '[]'); return Array.isArray(v) ? v.filter(Boolean) : []; } catch { return []; } };
// A spell row with a name. A blank row on the sheet (no name yet) is char-sheet's own: never compared, read or removed.
const named = (x) => !!(x && String(x.name ?? '').trim());
const ccSpells = (ch) => {
  const out = new Map();   // lower name → { name, prepared }
  for (const s of (ch.spells.cantrips || []).filter(named)) out.set(s.name.toLowerCase(), { name: s.name, prepared: true });
  for (const s of (ch.spells.known || []).filter(named)) out.set(s.name.toLowerCase(), { name: s.name, prepared: false });
  for (const s of [...(ch.spells.prepared || []), ...(ch.spells.granted || [])].filter(named)) out.set(s.name.toLowerCase(), { name: s.name, prepared: true });
  return out;
};

// → [{ key, label, cc, sheet }]: every difference between cc's copy and the sheet (empty = the same).
export function sheetDiff(ch, sheet) {
  const s = sheet || {};
  const want = toSheet(ch, []);
  delete want._spells;
  const out = [];
  for (const [k, v] of Object.entries(want)) {
    if (k === 'feats' || k === 'features') continue;
    // A max HP cc does not know (0, read from a sheet without one) is never compared or written.
    if (k === 'hpmax' && !Number(v)) continue;
    // Base speed: char-sheet leaves it empty unless someone fills it in, so only a filled-in one is compared.
    if (k === 'speed-base' && !String(s['speed-base'] ?? '').trim()) continue;
    if (!same(k, v, s[k])) out.push({ key: k, label: LABEL[k] || k, cc: shown(k, v), sheet: shown(k, s[k]) });
  }
  SKILLS.forEach(([n], i) => {   // toSheet sets expertise only when there is some
    const k = `sk-exp-${i}`;
    if (!(k in want) && isTrue(s[k])) out.push({ key: k, label: LABEL[k], cc: 'no', sheet: 'yes' });
  });
  // Feats by name, whatever the text's layout; features: each line cc has must be on the sheet.
  const norm = (x) => featName(x).toLowerCase() || String(x || '').trim().toLowerCase();
  const ccFeats = new Map((ch.feats || []).map((f) => [norm(f.name), f.name]));
  const sheetFeats = new Map(featLines(s.feats).filter((f) => f.name).map((f) => [norm(f.name), f.name]));
  for (const [k, n] of ccFeats) if (!sheetFeats.has(k)) out.push({ key: 'feats', label: 'Feat', cc: n, sheet: 'missing' });
  for (const [k, n] of sheetFeats) if (!ccFeats.has(k)) out.push({ key: 'feats', label: 'Feat', cc: 'not in Character Creator', sheet: n });
  const sheetLines = new Set(String(s.features || '').replace(/\r/g, '').split('\n').map((l) => l.trim().toLowerCase()).filter(Boolean));
  for (const l of ccFeatures(ch)) if (!sheetLines.has(l.trim().toLowerCase())) out.push({ key: 'features', label: 'Feature', cc: l, sheet: 'missing' });
  // Spells: the same names, and the same prepared boxes for levelled spells.
  const want2 = ccSpells(ch);
  const have = new Map(spellList(s).filter(named).map((x) => [String(x.name).toLowerCase(), x]));
  for (const [k, w] of want2) {
    const h = have.get(k);
    if (!h) out.push({ key: '_spells', label: 'Spell', cc: w.name, sheet: 'missing' });
    else if (Number(h.level) > 0 && isTrue(h.prepared) !== w.prepared) out.push({ key: '_spells', label: `${w.name} prepared`, cc: w.prepared ? 'yes' : 'no', sheet: isTrue(h.prepared) ? 'yes' : 'no' });
  }
  for (const [k, h] of have) if (!want2.has(k)) out.push({ key: '_spells', label: 'Spell', cc: 'not in Character Creator', sheet: h.name });
  return out;
}

// The sheet with every value cc holds written exactly as cc has it; char-sheet's own values (current HP, items,
// coins, notes…) stay. Feats keep the sheet's layout; spells already on the sheet keep their link, notes and uses.
// spellObjects: 5etools objects for spells the sheet does not have yet. → { sheet, changes: ['Max HP 20 → 14', …] }
export function makeSame(sheet, ch, spellObjects = []) {
  const diff = sheetDiff(ch, sheet);
  const s = { ...(sheet || {}) };
  const want = toSheet(ch, []);
  for (const d of diff) {
    if (d.key === 'feats' || d.key === 'features' || d.key === '_spells') continue;
    s[d.key] = d.key in want ? want[d.key] : false;
    // Speed in the sheet's own style: "35 ft" stays "… ft".
    if ((d.key === 'speed' || d.key === 'speed-base') && /\s*(ft\.?|feet)$/i.test(String((sheet || {})[d.key] ?? '').trim())) {
      s[d.key] = `${want[d.key]} ${String(sheet[d.key]).trim().match(/(ft\.?|feet)$/i)[1]}`;
    }
  }
  // Feats: missing ones appended in the sheet's style, ones cc does not have taken off.
  const norm = (x) => featName(x).toLowerCase() || String(x || '').trim().toLowerCase();
  const sheetFeats = featLines(s.feats).filter((f) => f.name);
  const haveF = new Set(sheetFeats.map((f) => norm(f.name)));
  const ccF = new Set((ch.feats || []).map((f) => norm(f.name)));
  const extra = sheetFeats.filter((f) => !ccF.has(norm(f.name)));
  if (extra.length) s.feats = removeFeatText(s.feats, extra.map((f) => ({ name: f.name })));
  const missing = (ch.feats || []).filter((f) => !haveF.has(norm(f.name)));
  if (missing.length) s.feats = appendFeatText(s.feats, missing.map((f) => ({ name: f.name, note: f.from })));
  // Features: lines cc has that the sheet lacks go below what is there.
  const lines = new Set(String(s.features || '').replace(/\r/g, '').split('\n').map((l) => l.trim().toLowerCase()).filter(Boolean));
  const add = ccFeatures(ch).filter((l) => !lines.has(l.trim().toLowerCase()));
  if (add.length) s.features = [String(s.features || '').trim(), ...add].filter(Boolean).join('\n');
  const extraChanges = [];
  // Started over from level 1: the old character's feature lines go (the backup taken before keeps them), and
  // current HP is brought down to the new max HP when it is above it.
  if (ch.restarted) {
    const fresh = ccFeatures(ch).join('\n');
    if (String((sheet || {}).features || '').trim() !== fresh) { s.features = fresh; extraChanges.push('Features: the old character’s replaced with the new one’s'); }
    const max = Number(s.hpmax), cur = Number(s.hpcur);
    if (Number.isFinite(max) && Number.isFinite(cur) && String(s.hpcur ?? '').trim() && cur > max) { s.hpcur = String(max); extraChanges.push(`Current HP: ${cur} → ${max} (the new max HP)`); }
  }
  // Spells: cc's list; spells already on the sheet stay as char-sheet has them (prepared box set to cc's).
  const want2 = ccSpells(ch);
  const kept = spellList(s).filter((x) => !named(x) || want2.has(String(x.name).toLowerCase()))
    .map((x) => (named(x) && Number(x.level) > 0 ? { ...x, prepared: want2.get(String(x.name).toLowerCase()).prepared } : x));
  const keptNames = new Set(kept.filter(named).map((x) => String(x.name).toLowerCase()));
  const preparedSet = new Set([...(ch.spells.prepared || []), ...(ch.spells.granted || [])].map((x) => `${x.name}|${x.source}`));
  const added = spellObjects.filter((o) => want2.has(o.name.toLowerCase()) && !keptNames.has(o.name.toLowerCase())).map((o) => spellFor(ch, o, preparedSet));
  if (diff.some((d) => d.key === '_spells')) s._spells = JSON.stringify([...kept, ...added]);
  // Current HP is char-sheet's (it changes in play): never compared or changed, only filled in on an empty sheet.
  if (!String(s.hpcur ?? '').trim()) s.hpcur = s.hpmax;
  return { sheet: s, changes: [...diff.filter((d) => !(ch.restarted && d.key === 'features')).map((d) => `${d.label}: ${d.sheet} → ${d.cc}`), ...extraChanges] };
}

// Spells in next that prev did not have (cantrips, prepared and known lists).
export function newSpellRefs(prev, next) {
  const all = (c) => [...(c.spells.cantrips || []), ...(c.spells.prepared || []), ...(c.spells.known || []), ...(c.spells.granted || [])];
  const had = new Set(all(prev).map((x) => `${x.name}|${x.source}`.toLowerCase()));
  return all(next).filter((x) => !had.has(`${x.name}|${x.source}`.toLowerCase()));
}

// Lays cc's keys over the sheet char-sheet has: unmanaged keys stay; spells cc did not add stay too.
export function mergeIntoSheet(existing, managed) {
  const out = { ...(existing || {}), ...managed };
  let old = [];
  try { old = JSON.parse((existing && existing._spells) || '[]'); } catch { old = []; }
  // Spells already on the sheet stay exactly as char-sheet has them (prepared box, notes, uses, library link);
  // only spells the sheet does not have yet are added.
  const onSheet = new Set(old.filter(Boolean).map((s) => String(s.name || '').toLowerCase()));
  out._spells = JSON.stringify([...old, ...managed._spells.filter((s) => !onSheet.has(s.name.toLowerCase()))]);
  if (!existing || !existing.hpcur) out.hpcur = managed.hpmax;
  return out;
}

const isTrue = (v) => v === true || v === 'true' || v === 1 || v === '1' || v === 'on';

// char-sheet → a cc character (for "Download from char-sheet"): what the sheet can tell, nothing invented.
// "35 ft", "35", "35 feet" → 35; anything else → null.
export function parseSpeed(v) {
  const m = String(v ?? '').trim().match(/^(\d+)\s*(ft\.?|feet)?$/i);
  return m ? Number(m[1]) : null;
}
// "Elf (Wood Lineage)" → { name: 'Elf', version: 'Wood Lineage' }; "Human" → { name: 'Human', version: null }.
export function parseSpecies(text) {
  const t = String(text || '').trim();
  const m = t.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  return m && m[1] ? { name: m[1].trim(), version: m[2].trim() } : { name: t, version: null };
}

// What cc's copy is missing but the sheet or the books can tell, filled in without touching anything cc chose:
// - the species' lineage, when cc has none and the sheet names the same species with one (copies downloaded before
//   cc read "Elf (Wood Elf)"; a Send would otherwise drop it);
// - the walking speed a lineage sets (2024 Wood Elf: 35 ft), when cc's speed is still the species' base speed (plus
//   Monk/Barbarian speed).
// speciesData: the species' 5etools record (or null). → { character, filled: ['species lineage', 'speed'] } or null.
export function fillFromSheet(ch, sheet, speciesData) {
  if (!ch || !ch.species || !ch.derived) return null;
  const same = (a, b) => String(a || '').toLowerCase().replace(/\s+/g, ' ').trim() === String(b || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const next = JSON.parse(JSON.stringify(ch));
  const filled = [];
  // Spells without a name (read from a blank sheet row by earlier versions) are dropped from cc's copy.
  if (next.spells) {
    for (const k of ['cantrips', 'prepared', 'known', 'granted']) {
      if (Array.isArray(next.spells[k]) && next.spells[k].some((x) => !named(x))) { next.spells[k] = next.spells[k].filter(named); if (!filled.includes('nameless spells')) filled.push('nameless spells'); }
    }
  }
  const sp = parseSpecies((sheet && (sheet.species || sheet.race)) || '');
  if (!next.species.version && sp.version && same(sp.name, next.species.name)) { next.species.version = sp.version; filled.push('species lineage'); }
  if (speciesData && next.species.version) {
    const { base, speed } = speciesSpeed(speciesData, next.species.version);
    const bonus = speedBonus(next);
    if (speed !== base && Number(next.derived.speed) === base + bonus) { next.derived.speed = speed + bonus; filled.push('speed'); }
  }
  return filled.length ? { character: next, filled } : null;
}
// The sheet's class, level, subclass and hit-dice text → cc classes. "Wizard 3 / Rogue 1" with "3d6 + 1d8" and
// subclass "Evoker" → [{ Wizard 3, d6, Evoker }, { Rogue 1, d8 }]. A subclass list "A / B" goes in class order.
export function classesFromSheet(sheet, totalLevel) {
  const text = String(sheet.class || sheet['class-1'] || '').trim();
  const parts = text.split('/').map((x) => x.trim()).filter(Boolean);
  const list = parts.length <= 1
    ? [{ name: (parts[0] || '').replace(/\s+\d+$/, ''), level: totalLevel }]
    : parts.map((p) => { const m = p.match(/^(.*?)\s+(\d+)$/); return m ? { name: m[1], level: Number(m[2]) } : { name: p, level: 1 }; });
  const dice = [...String(sheet.hd || '').matchAll(/(\d+)\s*d\s*(\d+)/gi)].map((m) => Number(m[2]));
  const subs = String(sheet.subclass || '').split('/').map((x) => x.trim()).filter(Boolean);
  return list.map((c, i) => ({
    name: c.name, source: '', level: c.level,
    subclass: subs.length === list.length ? { name: subs[i] } : (i === 0 && subs.length ? { name: subs.join(' / ') } : null),
    hd: dice[i] || dice[0] || 8, hpGains: [],
  }));
}

export function fromSheet(sheet) {
  const scores = {};
  for (const a of ABILITIES) scores[a] = Number(sheet[a]) || 10;
  const level = Number(sheet.level || sheet['total-level']) || 1;
  const pb = 2 + Math.floor((level - 1) / 4);
  const skills = SKILLS.filter((_, i) => isTrue(sheet[`sk-prof-${i}`])).map(([n]) => n);
  let spells = [];
  try { spells = JSON.parse(sheet._spells || '[]'); } catch { spells = []; }
  spells = Array.isArray(spells) ? spells.filter(named) : [];
  const init = String(sheet.init ?? '').trim().replace(/^[−–]/, '-');
  const ch = {
    version: 1,
    name: sheet.name || '',
    classes: classesFromSheet(sheet, level),
    background: { name: sheet.background || '', source: '' },
    species: { ...parseSpecies(sheet.species || sheet.race || ''), source: '' },
    abilities: { method: 'imported', base: scores, bonus: {}, scores },
    skills: skills.map(skillName),
    saves: ABILITIES.filter((a) => isTrue(sheet[`save-prof-${a}`])),
    // Block-aware ("-------" separators: first line = name): each feat once, not each explanation line.
    feats: featLines(sheet.feats).filter((f) => f.name).map((f) => ({ name: f.name, source: '', from: 'char-sheet' })),
    equipment: null,
    spells: {
      cantrips: spells.filter((s) => Number(s.level) === 0).map((s) => ({ name: s.name, source: String(s.book || '').trim().split(/\s+/)[0] })),
      // Each spell keeps its own prepared box: known-but-not-prepared spells (a spellbook) are not "prepared".
      prepared: spells.filter((s) => Number(s.level) > 0 && isTrue(s.prepared)).map((s) => ({ name: s.name, source: String(s.book || '').trim().split(/\s+/)[0] })),
      known: spells.filter((s) => Number(s.level) > 0 && !isTrue(s.prepared)).map((s) => ({ name: s.name, source: String(s.book || '').trim().split(/\s+/)[0] })),
      ability: null,
    },
    details: { alignment: sheet.alignment || '', languages: sheet.languages || '', appearance: sheet.appearance || '', backstory: sheet.backstory || '' },
    // What the sheet says, kept as it is: speed "35 ft" is 35, the hit-dice text, initiative with any bonus (Alert),
    // the armor, weapon and tool lists.
    derived: {
      level, proficiencyBonus: pb, hpMax: Number(sheet.hpmax) || 0, speed: parseSpeed(sheet.speed) ?? 30, hitDice: String(sheet.hd || '').trim(),
      initiative: /^[+-]?\d+$/.test(init) ? Number(init) : mod(scores.dex),
      armor: listOf(sheet['prof-armor']), weapons: listOf(sheet['prof-wpn']), tool: sheet['prof-tools'] || '', traits: [],
    },
    importedFromSheet: true,
    expertise: SKILLS.filter((_, i) => isTrue(sheet[`sk-exp-${i}`])).map(([n]) => n),
    // The sheet's own text, kept as it is when cc sends the character back.
    sheetText: { feats: String(sheet.feats || ''), features: String(sheet.features || '') },
  };
  // Save and skill numbers that are not the rules number keep their difference as a bonus (and the sheet's numbers
  // are kept until the details are confirmed, when the bonuses are worked out again).
  ch.sheetNumbers = sheetNumbers(sheet);
  ch.bonuses = bonusesFrom(ch, ch.sheetNumbers);
  return ch;
}
const listOf = (text) => String(text || '').split(/\s*[,;]\s*/).map((x) => x.trim()).filter(Boolean);

// Brings cc's copy up to date with the char-sheet sheet (the sheet is the live state): scores, max HP, name, skills,
// expertise, saves, spells, feats/features text, details. Returns { character, changes } or, when the sheet's level
// or class no longer match (levelled outside cc), { character: fresh copy to confirm again, needsConfirm: true }.
export function refreshFromSheet(ch, sheet) {
  const fresh = fromSheet(sheet);
  if (!fresh.name) fresh.name = ch.name;
  if (ch.importedFromSheet) return { character: fresh, changes: ['re-read from char-sheet'] };
  // Classes compared as name/level pairs ("Wizard 3/Rogue 1" = "Wizard 3 / Rogue 1"), subclasses by name, case and
  // spacing aside. Another level, class or subclass in char-sheet = levelled outside cc: confirm the details again.
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const pairs = (list) => list.map((k) => `${norm(k.name)}:${k.level}`).sort().join('|');
  const subsOf = (list) => list.map((k) => norm(k.subclass && k.subclass.name)).filter(Boolean).join(' / ').split(' / ').filter(Boolean).sort().join('|');
  const classDiffers = String(sheet.class || '').trim() && pairs(fresh.classes) !== pairs(ch.classes);
  const subDiffers = String(sheet.subclass ?? '').trim() !== '' && subsOf(fresh.classes) !== subsOf(ch.classes);
  if (fresh.derived.level !== ch.derived.level || classDiffers || subDiffers) {
    return { character: fresh, needsConfirm: true, changes: [`char-sheet shows ${sheet.class || '?'}${sheet.subclass ? ` (${sheet.subclass})` : ''} level ${fresh.derived.level}; confirm the details again`] };
  }
  const next = JSON.parse(JSON.stringify(ch));
  const changes = [];
  const set = (label, before, after, apply) => { if (String(before) !== String(after)) { apply(); changes.push(`${label} ${before} → ${after}`); } };
  if (fresh.name) set('name', ch.name, fresh.name, () => { next.name = fresh.name; });
  for (const a of ABILITIES) {
    if (String(sheet[a] ?? '').trim() !== '') set(a.toUpperCase(), ch.abilities.scores[a], fresh.abilities.scores[a], () => { next.abilities.scores[a] = fresh.abilities.scores[a]; });
  }
  if (String(sheet.hpmax ?? '').trim() !== '') set('max HP', ch.derived.hpMax, fresh.derived.hpMax, () => { next.derived.hpMax = fresh.derived.hpMax; });
  // Initiative as the sheet has it (a bonus such as Alert's is kept); the Dexterity modifier when the sheet has none.
  const initSheet = String(sheet.init ?? '').trim();
  const initNow = /^[+-]?\d+$/.test(initSheet) ? Number(initSheet) : mod(next.abilities.scores.dex);
  set('initiative', signed(ch.derived.initiative ?? mod(ch.abilities.scores.dex)), signed(initNow), () => { next.derived.initiative = initNow; });
  const list = (x) => (x || []).slice().sort().join(', ');
  if (list(ch.skills) !== list(fresh.skills)) { next.skills = fresh.skills; changes.push('skills'); }
  if (list(ch.expertise) !== list(fresh.expertise)) { next.expertise = fresh.expertise; changes.push('expertise'); }
  if (list(ch.saves) !== list(fresh.saves) && fresh.saves.length) { next.saves = fresh.saves; changes.push('saving throws'); }
  // Spells: the sheet's lists; a spell keeps the book cc matched it to.
  const src = new Map([...(ch.spells.cantrips || []), ...(ch.spells.prepared || []), ...(ch.spells.known || [])].map((s) => [s.name.toLowerCase(), s.source]));
  const withSrc = (l) => l.map((s) => ({ name: s.name, source: src.get(s.name.toLowerCase()) || s.source }));
  const spellKey = (c) => ['cantrips', 'prepared', 'known'].map((k) => list((c.spells[k] || []).map((s) => s.name))).join('|');
  if (spellKey(ch) !== spellKey(fresh)) { changes.push('spells'); }
  next.spells = { ...next.spells, cantrips: withSrc(fresh.spells.cantrips), prepared: withSrc(fresh.spells.prepared), known: withSrc(fresh.spells.known) };
  // Feats and features: the sheet's text now holds everything (what cc sent is in it).
  if (!ch.sheetText || ch.sheetText.feats !== fresh.sheetText.feats || ch.sheetText.features !== fresh.sheetText.features) changes.push('feats/features text');
  const sheetFeats = fresh.feats.map((f) => {
    const had = (ch.feats || []).find((x) => x.name.toLowerCase() === f.name.toLowerCase());
    return { ...(had || {}), name: f.name, source: had ? had.source : '', from: 'char-sheet', fromSheet: true };
  });
  next.feats = sheetFeats;
  next.sheetText = fresh.sheetText;
  next.derived.features = [];
  next.spells.granted = [];   // granted spells are on the sheet now (in its spell list)
  next.details = { ...next.details, ...fresh.details };
  // Every other value the comparison checks is taken too, so nothing changed in char-sheet is reverted by a Send.
  const has = (k) => String(sheet[k] ?? '').trim() !== '';
  if (has('background') && norm(sheet.background) !== norm(ch.background && ch.background.name)) {
    set('background', ch.background.name, sheet.background.trim(), () => { next.background = { name: sheet.background.trim(), source: '' }; });
  }
  if (has('species')) {
    const sp = parseSpecies(sheet.species);
    const now = ch.species.version ? `${ch.species.name} (${ch.species.version})` : ch.species.name;
    if (norm(sheet.species) !== norm(now)) set('species', now, sheet.species.trim(), () => { next.species = { ...next.species, name: sp.name, version: sp.version, ...(norm(sp.name) === norm(ch.species.name) ? {} : { source: '' }) }; });
  }
  if (parseSpeed(sheet.speed) !== null) set('speed', ch.derived.speed, parseSpeed(sheet.speed), () => { next.derived.speed = parseSpeed(sheet.speed); });
  if (has('hd')) {
    const now = ch.derived.hitDice || ch.classes.map((k) => `${k.level}d${k.hd}`).join(' + ');
    if (norm(sheet.hd).replace(/\s/g, '') !== norm(now).replace(/\s/g, '')) set('hit dice', now, String(sheet.hd).trim(), () => { next.derived.hitDice = String(sheet.hd).trim(); });
  }
  const sameList = (a, b) => listOf(a).map(norm).sort().join(',') === listOf(b).map(norm).sort().join(',');
  if (sheet['prof-armor'] !== undefined && !sameList(sheet['prof-armor'], (ch.derived.armor || []).join(','))) { next.derived.armor = listOf(sheet['prof-armor']); changes.push('armor proficiencies'); }
  if (sheet['prof-wpn'] !== undefined && !sameList(sheet['prof-wpn'], (ch.derived.weapons || []).join(','))) { next.derived.weapons = listOf(sheet['prof-wpn']); changes.push('weapon proficiencies'); }
  if (sheet['prof-tools'] !== undefined && !sameList(sheet['prof-tools'], ch.derived.tool)) { next.derived.tool = String(sheet['prof-tools'] || ''); changes.push('tool proficiencies'); }
  // Bonuses worked out again from the sheet's numbers (the sheet is the live state here).
  const bonuses = bonusesFrom(next, sheetNumbers(sheet));
  if (JSON.stringify(bonuses) !== JSON.stringify(ch.bonuses || {})) { next.bonuses = bonuses; changes.push('save/skill bonuses'); }
  return { character: next, changes };
}
