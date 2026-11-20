// Written by Irmak Hakman — 2026-11-20 15:44
// Deterministic 5e (2024) numbers and text helpers. No I/O.

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABILITY_NAMES = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const POINT_BUY_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const POINT_BUY_BUDGET = 27;

// The 18 skills in char-sheet's sheet order (sk-0 … sk-17) with their abilities.
export const SKILLS = [
  ['Acrobatics', 'dex'], ['Animal Handling', 'wis'], ['Arcana', 'int'], ['Athletics', 'str'], ['Deception', 'cha'],
  ['History', 'int'], ['Insight', 'wis'], ['Intimidation', 'cha'], ['Investigation', 'int'], ['Medicine', 'wis'],
  ['Nature', 'int'], ['Perception', 'wis'], ['Performance', 'cha'], ['Persuasion', 'cha'], ['Religion', 'int'],
  ['Sleight of Hand', 'dex'], ['Stealth', 'dex'], ['Survival', 'wis'],
];
export const skillName = (lower) => (SKILLS.find(([n]) => n.toLowerCase() === String(lower).toLowerCase()) || [null])[0];

export const mod = (score) => Math.floor((Number(score) - 10) / 2);
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
export const proficiencyBonus = (level) => 2 + Math.floor((Math.max(1, level) - 1) / 4);

export function pointBuyCost(base) {
  let total = 0;
  for (const a of ABILITIES) {
    const c = POINT_BUY_COST[base[a]];
    if (c === undefined) return null;
    total += c;
  }
  return total;
}

// Average hit points for one level after the first (2024: half the die rounded up, i.e. faces/2 + 1).
// The rules number of a saving throw ("save-con") or skill ("sk-3"): ability modifier + proficiency (doubled with
// expertise). ch: a cc character (abilities.scores, saves, skills, expertise, derived.proficiencyBonus).
export function ruleNumber(ch, key) {
  const pb = Number(ch.derived && ch.derived.proficiencyBonus) || 0;
  const scores = (ch.abilities && ch.abilities.scores) || {};
  let m = key.match(/^save-(str|dex|con|int|wis|cha)$/);
  if (m) return mod(scores[m[1]] ?? 10) + ((ch.saves || []).includes(m[1]) ? pb : 0);
  m = key.match(/^sk-(\d+)$/);
  if (m && SKILLS[Number(m[1])]) {
    const [n, ab] = SKILLS[Number(m[1])];
    return mod(scores[ab] ?? 10) + ((ch.skills || []).includes(n) ? pb * ((ch.expertise || []).includes(n) ? 2 : 1) : 0);
  }
  return null;
}
// The save and skill numbers a sheet holds: { 'save-con': 7, 'sk-3': 4, … } (only numbers that are set).
export function sheetNumbers(sheet) {
  const out = {};
  const keys = [...ABILITIES.map((a) => `save-${a}`), ...SKILLS.map((_, i) => `sk-${i}`)];
  for (const k of keys) {
    const t = String((sheet || {})[k] ?? '').trim().replace(/^[−–]/, '-');
    if (/^[+-]?\d+$/.test(t)) out[k] = Number(t);
  }
  return out;
}
// Bonuses cc does not model (a feat, an item, Jack of All Trades): sheet number − rules number, per save and skill.
// cc's number is then rules + bonus, the same as the sheet's, and it moves with the proficiency bonus.
export function bonusesFrom(ch, numbers) {
  const out = {};
  for (const [k, v] of Object.entries(numbers || {})) {
    const r = ruleNumber(ch, k);
    if (r !== null && v !== r) out[k] = v - r;
  }
  return out;
}

export const averageHitDie = (faces) => faces / 2 + 1;
export const firstLevelHp = (faces, conMod) => Math.max(1, faces + conMod);
export const levelUpHp = (gain, conMod) => Math.max(1, gain + conMod);

// 5etools text: "{@spell fire bolt|xphb}" → "fire bolt", "{@dice 1d6}" → "1d6", "{@b text}" → "text".
export function plain(text) {
  let s = String(text ?? '');
  for (let i = 0; i < 5 && s.includes('{@'); i++) {
    s = s.replace(/\{@(\w+)\s+([^{}]*?)\}/g, (_, tag, body) => {
      const parts = body.split('|');
      // These tags show their first part; most others show an optional third part ("{@item Dagger|XPHB|Daggers}").
      if (['filter', 'link', 'book', 'adventure', 'quickref', 'area', 'footnote', 'hover', 'loader', '5etools'].includes(tag)) return parts[0];
      return (parts.length > 2 && parts[2] ? parts[2] : parts[0]);
    });
  }
  return s;
}

// Flattens 5etools "entries" into plain paragraphs (headings become "Name. text").
export function entriesText(entries, out = []) {
  for (const e of [].concat(entries || [])) {
    if (typeof e === 'string') out.push(plain(e));
    else if (e && typeof e === 'object') {
      if (e.type === 'list' && Array.isArray(e.items)) {
        for (const it of e.items) {
          if (typeof it === 'string') out.push('• ' + plain(it));
          else if (it && it.name) out.push(`• ${plain(it.name)}. ${entriesText(it.entries || [it.entry]).join(' ')}`);
          else entriesText([it], out);
        }
      } else if (e.type === 'table') {
        out.push(`[${plain(e.caption || 'Table')}]`);
      } else if (e.name && e.entries) {
        out.push(`${plain(e.name)}. ${entriesText(e.entries).join(' ')}`);
      } else if (e.entries) entriesText(e.entries, out);
      else if (e.entry) entriesText([e.entry], out);
    }
  }
  return out;
}
