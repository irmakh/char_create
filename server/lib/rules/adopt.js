// Written by Irmak Hakman — 2026-11-21 18:05
// Adopting a character downloaded from char-sheet: match the sheet's text (class, subclass, species, background,
// feats, spells) to the imported books so it can be levelled up without a rebuild. Feats and backgrounds that are
// not found become hidden homemade drafts for the DM to complete.

import { ABILITIES, mod, proficiencyBonus, entriesText, bonusesFrom } from './core.js';
import { readSettings, allowedBookCodes } from '../../routes/settings.js';
import { parseFeatText } from '../../../public/js/lib/feattext.js';
import { lineageOf, versionShort, speciesSpeed } from './features.js';
import { speciesVersions } from './build.js';
import { languageList, matchLanguages, joinLanguages } from './languages.js';

const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

function all(db, type) {
  // Every imported book, newest first: a campaign may not allow a book any more, but its character still uses it.
  return db.prepare(`SELECT e.data_json, b.published FROM entities e JOIN books b ON b.code = e.source WHERE e.type = ? ORDER BY b.published DESC`)
    .all(type).map((r) => JSON.parse(r.data_json));
}

// A species' 5etools record by name (the newest book first), or null.
export function speciesData(db, name) {
  const n = norm(name);
  return n ? all(db, 'species').find((s) => norm(s.name) === n) || null : null;
}

// "Rogue 3 / Ranger 2" or "Wizard" (+ the sheet's total level) → [{ name, level }].
export function parseClasses(classText, totalLevel) {
  const parts = String(classText || '').split('/').map((s) => s.trim()).filter(Boolean);
  if (parts.length <= 1) return parts.length ? [{ name: parts[0].replace(/\s+\d+$/, ''), level: Number((parts[0].match(/(\d+)$/) || [])[1]) || totalLevel || 1 }] : [];
  return parts.map((p) => { const m = p.match(/^(.*?)\s+(\d+)$/); return m ? { name: m[1], level: Number(m[2]) } : { name: p, level: 1 }; });
}

// One line of the sheet's Feats text → a feat name, or '' when the line looks like description, not a name.
// "Alert (Background: Sage)" → "Alert"; "• Tough: +2 HP per level" → "Tough"; "Magic Initiate; Wizard" stays.
export function featName(line) {
  let s = String(line || '').trim().replace(/^[•\-*–—·]+\s*/, '');
  s = s.replace(/\s*\([^)]*\)\s*$/, '');                 // a trailing note: "(Background: Sage)", "(XPHB)"
  s = s.split(/\s*:\s+|\s+[–—-]\s+/)[0].trim();          // name before "Name: text" / "Name - text"
  if (!s || s.length > 50 || s.split(/\s+/).length > 6 || /[.!?]$/.test(s)) return '';
  return s;
}
// The sheet's Feats text → candidate feats: { line (the name line), name, description }.
// With dashed lines: the shared reader (public/js/lib/feattext.js: "pairs" or "blocks"). Without: one per line
// (comma lists split).
export function featLines(text) {
  const parsed = parseFeatText(text);
  if (parsed.style !== 'lines') return parsed.feats;
  const lines = String(text || '').split('\n');
  const out = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.includes(',') && !line.includes(':') ? line.split(',').map((p) => p.trim()) : [line];
    for (const p of parts) out.push({ line: p, name: featName(p) });
  }
  return out;
}

export function proposeAdoption(db, campaignId, ch) {
  const settings = readSettings(db, campaignId);
  const allowed = new Set(allowedBookCodes(db, settings));
  const classes = all(db, 'class');
  const subclasses = all(db, 'subclass');
  const pickFirst = (list) => list.sort((a, b) => (allowed.has(b.source) ? 1 : 0) - (allowed.has(a.source) ? 1 : 0))[0] || null;

  const sheetClasses = ch.classes.length === 1 && ch.classes[0].name.includes('/')
    ? parseClasses(ch.classes[0].name, ch.derived.level)
    : ch.classes.map((c) => ({ name: c.name, level: c.level }));
  // Every subclass name the sheet has, from any class ("Champion / Evoker" or one per class).
  const subNames = ch.classes.flatMap((k) => String((k.subclass && k.subclass.name) || '').split('/')).map((s) => s.trim()).filter(Boolean);

  const outClasses = sheetClasses.map((c, i) => {
    const hits = classes.filter((k) => norm(k.name) === norm(c.name));
    const best = pickFirst(hits);
    const subs = best ? subclasses.filter((s) => s.className === best.name && s.classSource === best.source) : [];
    // A subclass is matched by name against this class's own subclasses, whatever its place in the sheet's text:
    // "Fighter 2 / Wizard 3" with "Evoker" gives the Wizard its Evoker (not the Fighter nothing).
    const named = subNames.find((n) => subs.some((s) => norm(s.name) === norm(n) || norm(s.shortName) === norm(n)));
    const want = named || (sheetClasses.length === 1 ? subNames[0] || '' : '');
    const sub = want ? subs.find((s) => norm(s.name) === norm(want) || norm(s.shortName) === norm(want)) : null;
    return {
      sheetName: c.name, level: c.level,
      match: best ? { name: best.name, source: best.source } : null,
      options: classes.map((k) => ({ name: k.name, source: k.source })),
      subclassSheet: want || '',
      subclass: sub ? { name: sub.name, shortName: sub.shortName, source: sub.source } : null,
      subclassOptions: subs.map((s) => ({ name: s.name, shortName: s.shortName, source: s.source })),
    };
  });

  const speciesName = norm(ch.species.name).replace(/\s*\(.*\)$/, '');
  const species = pickFirst(all(db, 'species').filter((s) => norm(s.name) === speciesName));
  const bgs = all(db, 'background');
  const background = pickFirst(bgs.filter((b) => norm(b.name) === norm(ch.background.name)));
  const homeBg = background ? null : db.prepare("SELECT name FROM homebrew WHERE campaign_id = ? AND kind = 'background'").all(String(campaignId)).find((h) => norm(h.name) === norm(ch.background.name));

  const feats = all(db, 'feat');
  const homeFeats = db.prepare("SELECT name FROM homebrew WHERE campaign_id = ? AND kind = 'feat'").all(String(campaignId)).map((h) => h.name);
  // Every line of the sheet's Feats text: matched to a book feat, an existing homemade feat, not found, or not a
  // feat name at all (description text, kept on the sheet as it is).
  const rawFeats = ch.sheetText ? ch.sheetText.feats : (ch.feats || []).map((f) => f.name).join('\n');
  const featRows = featLines(rawFeats).map(({ line, name, description = '' }) => {
    if (!name) return { line, name: '', description, match: null, notAName: true };
    const hit = pickFirst(feats.filter((x) => norm(x.name) === norm(name)));
    const home = !hit && homeFeats.find((h) => norm(h) === norm(name));
    return {
      line, name, description,
      match: hit ? { name: hit.name, source: hit.source, category: hit.category || '', text: entriesText(hit.entries).join(' ').slice(0, 220) }
        : home ? { name: home, source: 'Homemade' } : null,
    };
  });

  const spells = all(db, 'spell');
  const tagged = [
    ...(ch.spells.cantrips || []).map((s) => ({ ...s, state: 'cantrip' })),
    ...(ch.spells.prepared || []).map((s) => ({ ...s, state: 'prepared' })),
    ...(ch.spells.known || []).map((s) => ({ ...s, state: 'not prepared' })),
  ];
  const spellRows = tagged.map((s) => {
    const hit = spells.find((x) => norm(x.name) === norm(s.name) && (!s.source || x.source === s.source)) || spells.find((x) => norm(x.name) === norm(s.name));
    return { name: s.name, state: s.state, match: hit ? { name: hit.name, source: hit.source, level: hit.level || 0 } : null };
  });

  // Subclasses per class ("Wizard|XPHB" → list), for when the user picks another class on the form.
  const subclassesByClass = {};
  for (const s of subclasses) {
    (subclassesByClass[`${s.className}|${s.classSource}`] ||= []).push({ name: s.name, shortName: s.shortName, source: s.source });
  }
  return {
    subclassesByClass,
    classes: outClasses,
    // The species with its lineage (the sheet's "Wood Elf" preselected as the book's "Wood Elf Lineage") and the
    // walking speed (the sheet's; the lineage's when the sheet has none).
    species: (() => {
      const versions = species ? speciesVersions(species) : [];
      const hit = species && ch.species.version ? lineageOf(species, ch.species.version) : null;
      const version = (hit ? versions.find((v) => norm(v) === norm(versionShort(hit.name))) : null)
        || versions.find((v) => norm(v) === norm(ch.species.version)) || null;   // a template's version ("Black")
      const speeds = Object.fromEntries(versions.map((v) => [v, speciesSpeed(species, v).speed]));
      const base = species ? speciesSpeed(species, '').base : 30;
      return {
        sheet: ch.species.version ? `${ch.species.name} (${ch.species.version})` : ch.species.name,
        match: species ? { name: species.name, source: species.source } : null,
        versions, version, speeds, baseSpeed: base,
        // The sheet's speed; a speed that is only the species' base (or none) becomes the lineage's (Wood Elf: 35).
        speed: (!Number(ch.derived.speed) || Number(ch.derived.speed) === base) && version ? speeds[version] : Number(ch.derived.speed) || base,
      };
    })(),
    background: { sheet: ch.background.name, match: background ? { name: background.name, source: background.source } : homeBg ? { name: homeBg.name, source: 'Homemade' } : null },
    feats: featRows,
    // Languages: the sheet's text matched to the allowed books' languages; what no book has stays as written.
    languages: (() => {
      const options = languageList(db, [...allowed]);
      const m = matchLanguages(ch.details && ch.details.languages, options);
      return { sheet: (ch.details && ch.details.languages) || '', known: m.known, unknown: m.unknown, options };
    })(),
    spells: { list: spellRows, matched: spellRows.filter((s) => s.match).length, unmatched: spellRows.filter((s) => !s.match).map((s) => s.name) },
    scores: ch.abilities.scores,
    hpMax: ch.derived.hpMax,
    sheet: {
      name: ch.name, level: ch.derived.level, classText: ch.classes.map((c) => c.name).join(' / '),
      subclass: subNames.join(' / '), species: ch.species.name, background: ch.background.name,
      skills: ch.skills || [], expertise: ch.expertise || [], saves: ch.saves || [],
    },
  };
}

// A hidden homemade draft for something the sheet names but no imported book has.
function draftHomebrew(db, campaignId, kind, name, now, text = '') {
  const existing = db.prepare('SELECT id FROM homebrew WHERE campaign_id = ? AND kind = ? AND lower(name) = lower(?)').get(String(campaignId), kind, name);
  if (existing) return false;
  const data = kind === 'feat'
    ? { name, category: 'G', prerequisite: '', minLevel: 4, abilityIncrease: [], repeatable: false, benefits: String(text).slice(0, 4000), needsDetails: true, fromCharsheet: true }
    : { name, abilities: [], skills: [], feat: null, tool: '', equipment: '', description: String(text).slice(0, 4000), needsDetails: true, fromCharsheet: true };
  db.prepare('INSERT INTO homebrew (campaign_id, kind, name, data_json, shown, created_by, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)')
    .run(String(campaignId), kind, name, JSON.stringify(data), 'char-sheet import', now);
  return true;
}

// Applies the confirmed details. choice: { classes: [{ name, source, level, subclass }], scores, hpMax }.
export function applyAdoption(db, campaignId, ch, choice, now = new Date().toISOString()) {
  const errors = [];
  const proposal = proposeAdoption(db, campaignId, ch);
  const classes = all(db, 'class');
  const subclasses = all(db, 'subclass');
  const picked = Array.isArray(choice && choice.classes) ? choice.classes : [];
  const outClasses = [];
  for (const c of picked) {
    const data = classes.find((k) => k.name === c.name && k.source === c.source);
    const level = Number(c.level);
    if (!data) { errors.push(`Choose an imported class for "${c.name || '?'}".`); continue; }
    if (!Number.isInteger(level) || level < 1 || level > 20) { errors.push(`${data.name}: level must be 1 to 20.`); continue; }
    let sub = null;
    if (c.subclass && c.subclass.name) {
      const s = subclasses.find((x) => x.name === c.subclass.name && x.source === c.subclass.source && x.className === data.name);
      if (!s) errors.push(`${data.name}: that subclass is not imported.`);
      else sub = { name: s.name, shortName: s.shortName, source: s.source };
    }
    outClasses.push({ name: data.name, source: data.source, level, subclass: sub, hd: (data.hd && data.hd.faces) || 8, hpGains: [], proficiency: data.proficiency || [] });
  }
  if (!outClasses.length) errors.push('Choose at least one class.');
  const total = outClasses.reduce((n, c) => n + c.level, 0);
  if (total > 20) errors.push('Total level cannot be above 20.');
  const scores = {};
  for (const a of ABILITIES) {
    scores[a] = Number(choice && choice.scores && choice.scores[a]);
    if (!Number.isInteger(scores[a]) || scores[a] < 1 || scores[a] > 30) errors.push(`${a.toUpperCase()} must be 1 to 30.`);
  }
  const hpMax = Number(choice && choice.hpMax);
  if (!Number.isInteger(hpMax) || hpMax < 1) errors.push('Max HP must be a whole number above 0.');
  // The lineage chosen on the confirm screen. The sheet's own wording is kept when it means the same lineage, so a
  // Send does not rewrite "Elf (Wood Elf)" as "Elf (Wood Elf Lineage)".
  const ps = proposal.species;
  let version = ch.species.version || null;
  if (ps.versions.length) {
    const want = choice && typeof choice.speciesVersion === 'string' ? choice.speciesVersion : ps.version;
    if (!want || !ps.versions.includes(want)) errors.push(`Choose the ${ps.match.name} option (lineage).`);
    else {
      const rec = all(db, 'species').find((s) => s.name === ps.match.name && s.source === ps.match.source);
      const sheetMeans = version ? lineageOf(rec, version) : null;
      const same = norm(version) === norm(want) || (sheetMeans && norm(versionShort(sheetMeans.name)) === norm(want));
      if (!same) version = want;
    }
  }
  const speed = choice && choice.speed !== undefined && choice.speed !== '' ? Number(choice.speed) : ps.speed;
  if (!Number.isInteger(speed) || speed < 0 || speed > 200) errors.push('Speed must be a whole number of feet (0 to 200).');
  // Languages as confirmed: book languages, or the sheet's own entries no book has (kept as written).
  let languages = null;
  if (choice && Array.isArray(choice.languages)) {
    const pl = proposal.languages;
    const out = [];
    for (const raw of choice.languages.map((x) => String(x).trim()).filter(Boolean)) {
      const book = pl.options.find((l) => norm(l.name) === norm(raw));
      const own = pl.unknown.find((u) => norm(u) === norm(raw));
      if (!book && !own) { errors.push(`${raw} is not a language in the allowed books or on the sheet.`); continue; }
      const name = book ? book.name : own;
      if (!out.some((x) => norm(x) === norm(name))) out.push(name);
    }
    languages = joinLanguages(out);
  }
  if (errors.length) return { errors };

  // Homemade drafts only for what the user ticked (choice.addHomebrew), under the names they gave; nothing is
  // added on its own. Unticked unknown feats stay on the character as plain names.
  const add = (choice && choice.addHomebrew) || {};
  const addFeats = new Map((Array.isArray(add.feats) ? add.feats : [])
    .filter((x) => x && typeof x.line === 'string' && typeof x.name === 'string' && x.name.trim())
    .map((x) => [x.line, x.name.trim().slice(0, 100)]));
  const created = { feats: [], backgrounds: [] };
  const feats = proposal.feats.filter((f) => !f.notAName).map((f) => {
    if (f.match) return { name: f.match.name, source: f.match.source, from: 'char-sheet', fromSheet: true };
    if (addFeats.has(f.line)) {
      const name = addFeats.get(f.line);
      if (draftHomebrew(db, campaignId, 'feat', name, now, f.description || '')) created.feats.push(name);
      return { name, source: 'Homemade', from: 'char-sheet', fromSheet: true };
    }
    return { name: f.name, source: '', from: 'char-sheet', fromSheet: true, notFound: true };
  });
  let background = proposal.background.match;
  if (!background && ch.background.name) {
    const bgName = add.background && typeof add.background.name === 'string' ? add.background.name.trim().slice(0, 100) : '';
    if (bgName) {
      if (draftHomebrew(db, campaignId, 'background', bgName, now)) created.backgrounds.push(bgName);
      background = { name: bgName, source: 'Homemade' };
    } else {
      background = { name: ch.background.name, source: '', notFound: true };
    }
  }
  // Spells keep their sheet entry when no imported book has them.
  const matchSpell = (list) => list.map((s) => {
    const hit = db.prepare("SELECT name, source FROM entities WHERE type = 'spell' AND lower(name) = lower(?) ORDER BY source = ? DESC").get(s.name, s.source || '');
    return hit ? { name: hit.name, source: hit.source } : s;
  });

  const next = JSON.parse(JSON.stringify(ch));
  next.classes = outClasses.map(({ proficiency, ...rest }) => rest); // eslint-disable-line no-unused-vars
  next.saves = next.saves && next.saves.length ? next.saves : (outClasses[0].proficiency || []);
  next.species = { ...next.species, ...(ps.match || {}), version };
  next.background = { ...(background || next.background), homemade: background ? background.source === 'Homemade' : false };
  next.abilities = { ...next.abilities, method: 'adopted', scores };
  next.feats = feats;
  if (languages !== null) next.details = { ...(next.details || {}), languages };
  next.spells = { ...next.spells, cantrips: matchSpell(next.spells.cantrips || []), prepared: matchSpell(next.spells.prepared || []), known: matchSpell(next.spells.known || []) };
  // Initiative keeps the sheet's bonus over the Dexterity modifier (Alert and the like).
  const initBonus = (Number.isFinite(Number(ch.derived.initiative)) ? Number(ch.derived.initiative) : mod(ch.abilities.scores.dex)) - mod(ch.abilities.scores.dex);
  next.derived = {
    ...next.derived, level: total, proficiencyBonus: proficiencyBonus(total), hpMax,
    hitDice: outClasses.map((c) => `${c.level}d${c.hd}`).join(' + '), initiative: mod(scores.dex) + initBonus, speed,
    features: [],                               // features added from now on (the sheet's own text is kept)
  };
  // Save and skill numbers stay what the sheet showed: the difference from the confirmed character's rules numbers
  // is kept as a bonus (a feat, an item, Jack of All Trades).
  next.bonuses = bonusesFrom(next, ch.sheetNumbers || {});
  delete next.sheetNumbers;
  next.importedFromSheet = false;
  next.adopted = { at: now, level: total };
  return { errors: [], character: next, created };
}
