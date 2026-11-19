// Written by Irmak Hakman — 2026-11-19 19:00
// cc character ⇄ char-sheet sheet. char-sheet stores one flat object of mostly string values keyed by the sheet's
// data-keys (context/charsheet_api_requests.md). cc writes only the keys it manages and keeps every other key
// (items, coins, roll history, …) as char-sheet has it.

import { ABILITIES, SKILLS, mod, signed, skillName } from './core.js';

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
    feats: String(sheet.feats || '').split('\n').filter(Boolean).map((l) => ({ name: l, source: '', from: 'char-sheet' })),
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
