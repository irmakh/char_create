// Written by Irmak Hakman — 2026-11-19 19:00
// cc character ⇄ char-sheet sheet. char-sheet stores one flat object of mostly string values keyed by the sheet's
// data-keys (context/charsheet_api_requests.md). cc writes only the keys it manages and keeps every other key
// (items, coins, roll history, …) as char-sheet has it.

import { ABILITIES, SKILLS, mod, signed, skillName } from './core.js';
import { featLines } from './adopt.js';

const UNIT = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', minute: 'minute', hour: 'hour' };

// A 5etools spell → char-sheet's sheet spell (normalizeSpell in char-sheet fills the rest).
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
    book: s.source,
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
    profbonus: signed(pb),
    hpmax: String(ch.derived.hpMax),
    hd: ch.classes.map((c) => `${c.level}d${c.hd}`).join(' + '),
    speed: String(ch.derived.speed),
    'speed-base': String(ch.derived.speed),
    init: signed(ch.derived.initiative),
    feats: ch.feats.map((f) => `${f.name} (${f.from})`).join('\n'),
    features: [
      (ch.derived.traits || []).length ? `Species traits: ${ch.derived.traits.join(', ')}` : '',
      ...(ch.derived.features || []),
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
    out[`save-${a}`] = signed(m + (prof ? pb : 0));
  }
  const expertise = ch.expertise || [];
  SKILLS.forEach(([n, ab], i) => {
    const prof = ch.skills.includes(n);
    const exp = expertise.includes(n);
    out[`sk-prof-${i}`] = prof;
    if (exp) out[`sk-exp-${i}`] = true;
    out[`sk-${i}`] = signed(mod(ch.abilities.scores[ab]) + (prof ? pb : 0) * (exp ? 2 : 1));
  });
  const prepared = new Set((ch.spells.prepared || []).map((s) => `${s.name}|${s.source}`));
  // Cantrips and prepared spells are ticked; known-only spells (ch.spells.known) are not.
  out._spells = spellObjects.map((s) => sheetSpell(s, s.level === 0 || prepared.has(`${s.name}|${s.source}`)));

  // An adopted character keeps the sheet's own text: new feats and features go below it, and keys cc knows nothing
  // about (empty here) never blank what char-sheet has.
  if (ch.sheetText) {
    const newFeats = ch.feats.filter((f) => !f.fromSheet).map((f) => `${f.name} (${f.from})`);
    out.feats = [ch.sheetText.feats, ...newFeats].filter(Boolean).join('\n');
    out.features = [ch.sheetText.features, ...(ch.derived.features || [])].filter(Boolean).join('\n');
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
  if (lvNext < lvPrev) return { error: 'This copy is at a lower level than when it last matched char-sheet. Use "Restore everything" in History, or download the sheet again.' };
  if (lvNext !== lvPrev) { s.level = String(lvNext); changes.push(`level ${lvPrev} → ${lvNext}`); }

  // Class text only when a class was added (multiclass) or a multiclass split changed.
  const clsText = (c) => (c.classes.length === 1 ? c.classes[0].name : c.classes.map((k) => `${k.name} ${k.level}`).join(' / '));
  if (next.classes.length > 1 && clsText(next) !== clsText(prev)) { s.class = clsText(next); changes.push(`class: ${s.class}`); }

  // A subclass chosen in these level ups is added to the sheet's subclass text.
  for (const k of next.classes) {
    const before = prev.classes.find((p) => p.name === k.name);
    if (k.subclass && !(before && before.subclass)) {
      s.subclass = [String(s.subclass || '').trim(), k.subclass.name].filter(Boolean).join(' / ');
      changes.push(`subclass: ${k.subclass.name}`);
    }
  }

  // Hit points: the gain goes on top of the sheet's max HP (current HP is left alone).
  const gain = (next.derived.hpMax || 0) - (prev.derived.hpMax || 0);
  if (gain) {
    const base = Number(s.hpmax);
    s.hpmax = String((Number.isFinite(base) && String(s.hpmax).trim() !== '' ? base : prev.derived.hpMax) + gain);
    changes.push(`max HP +${gain}`);
  }

  // Hit dice: "4d6" becomes "5d6" when the sheet holds one simple pool of that die; otherwise left as it is.
  const levelsGained = lvNext - lvPrev;
  if (levelsGained > 0 && next.classes.length === 1) {
    const m = String(s.hd || '').trim().match(/^(\d+)d(\d+)$/);
    if (m && Number(m[2]) === next.classes[0].hd) { s.hd = `${Number(m[1]) + levelsGained}d${m[2]}`; changes.push(`hit dice ${s.hd}`); }
  }

  // Ability Score Improvements: added to the score on the sheet.
  for (const a of ABILITIES) {
    const d = (next.abilities.scores[a] || 0) - (prev.abilities.scores[a] || 0);
    if (d) {
      const base = Number(s[a]);
      s[a] = String((Number.isFinite(base) && String(s[a]).trim() !== '' ? base : prev.abilities.scores[a]) + d);
      changes.push(`${a.toUpperCase()} +${d}`);
    }
  }

  // Proficiency bonus only when the level up raised it (skill and save numbers are not touched).
  if (next.derived.proficiencyBonus !== prev.derived.proficiencyBonus) {
    s.profbonus = signed(next.derived.proficiencyBonus);
    changes.push(`proficiency bonus ${s.profbonus}`);
  }

  // New feats and features: appended below what the sheet has.
  const key = (f) => `${f.name}|${f.from}`;
  const oldFeats = new Set((prev.feats || []).map(key));
  const newFeatLines = (next.feats || []).filter((f) => !oldFeats.has(key(f))).map((f) => `${f.name} (${f.from})`);
  if (newFeatLines.length) {
    const before = String(s.feats || '').trim();
    // A sheet that keeps feats as blocks separated by "-------" lines gets new feats as new blocks.
    const blocks = /^\s*-{3,}\s*$/m.test(before);
    s.feats = blocks ? [before, ...newFeatLines].filter(Boolean).join('\n-------\n') : [before, ...newFeatLines].filter(Boolean).join('\n');
    changes.push(`feats: ${newFeatLines.join(', ')}`);
  }
  const oldFeatures = new Set(prev.derived.features || []);
  const newFeatures = (next.derived.features || []).filter((f) => !oldFeatures.has(f));
  if (newFeatures.length) { s.features = [String(s.features || '').trim(), ...newFeatures].filter(Boolean).join('\n'); changes.push(`${newFeatures.length} new feature line(s)`); }

  // New spells: added when the sheet does not have them; spells already there stay untouched.
  let onSheet = [];
  try { onSheet = JSON.parse(s._spells || '[]'); } catch { onSheet = []; }
  const have = new Set(onSheet.filter(Boolean).map((x) => String(x.name || '').toLowerCase()));
  const prepared = new Set((next.spells.prepared || []).map((x) => `${x.name}|${x.source}`));
  const add = newSpellObjects.filter((x) => !have.has(x.name.toLowerCase())).map((x) => sheetSpell(x, x.level === 0 || prepared.has(`${x.name}|${x.source}`)));
  if (add.length) { s._spells = JSON.stringify([...onSheet, ...add]); changes.push(`spells: ${add.map((x) => x.name).join(', ')}`); }

  return { sheet: s, changes };
}

// Spells in next that prev did not have (cantrips, prepared and known lists).
export function newSpellRefs(prev, next) {
  const all = (c) => [...(c.spells.cantrips || []), ...(c.spells.prepared || []), ...(c.spells.known || [])];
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
export function fromSheet(sheet) {
  const scores = {};
  for (const a of ABILITIES) scores[a] = Number(sheet[a]) || 10;
  const level = Number(sheet.level || sheet['total-level']) || 1;
  const pb = 2 + Math.floor((level - 1) / 4);
  const skills = SKILLS.filter((_, i) => sheet[`sk-prof-${i}`] === true || sheet[`sk-prof-${i}`] === 'true').map(([n]) => n);
  let spells = [];
  try { spells = JSON.parse(sheet._spells || '[]'); } catch { spells = []; }
  return {
    version: 1,
    name: sheet.name || '',
    classes: [{ name: sheet.class || sheet['class-1'] || '', source: '', level, subclass: sheet.subclass ? { name: sheet.subclass } : null, hd: Number(String(sheet.hd || '').split('d')[1]) || 8, hpGains: [] }],
    background: { name: sheet.background || '', source: '' },
    species: { name: sheet.species || sheet.race || '', source: '', version: null },
    abilities: { method: 'imported', base: scores, bonus: {}, scores },
    skills: skills.map(skillName),
    saves: ABILITIES.filter((a) => sheet[`save-prof-${a}`] === true || sheet[`save-prof-${a}`] === 'true'),
    // Block-aware ("-------" separators: first line = name): each feat once, not each explanation line.
    feats: featLines(sheet.feats).filter((f) => f.name).map((f) => ({ name: f.name, source: '', from: 'char-sheet' })),
    equipment: null,
    spells: {
      cantrips: spells.filter((s) => Number(s.level) === 0).map((s) => ({ name: s.name, source: s.book || '' })),
      // Each spell keeps its own prepared box: known-but-not-prepared spells (a spellbook) are not "prepared".
      prepared: spells.filter((s) => Number(s.level) > 0 && isTrue(s.prepared)).map((s) => ({ name: s.name, source: s.book || '' })),
      known: spells.filter((s) => Number(s.level) > 0 && !isTrue(s.prepared)).map((s) => ({ name: s.name, source: s.book || '' })),
      ability: null,
    },
    details: { alignment: sheet.alignment || '', languages: sheet.languages || '', appearance: sheet.appearance || '', backstory: sheet.backstory || '' },
    derived: { level, proficiencyBonus: pb, hpMax: Number(sheet.hpmax) || 0, speed: Number(sheet.speed) || 30, hitDice: sheet.hd || '', initiative: mod(scores.dex), armor: [], weapons: [], tool: sheet['prof-tools'] || '', traits: [] },
    importedFromSheet: true,
    expertise: SKILLS.filter((_, i) => sheet[`sk-exp-${i}`] === true || sheet[`sk-exp-${i}`] === 'true').map(([n]) => n),
    // The sheet's own text, kept as it is when cc sends the character back.
    sheetText: { feats: String(sheet.feats || ''), features: String(sheet.features || '') },
  };
}
