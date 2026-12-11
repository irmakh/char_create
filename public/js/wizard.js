// Written by Irmak Hakman — 2026-12-11 11:51
// Creation wizard (level 1, 2024 rules). Each step offers only what the earlier choices, the campaign settings and
// the allowed books permit; the server checks the finished draft again on save.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const ABN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const ARRAY = [15, 14, 13, 12, 10, 8];
  const COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  const ALIGN = ['Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'Neutral', 'Chaotic Neutral', 'Lawful Evil', 'Neutral Evil', 'Chaotic Evil'];
  const STEPS = ['Class', 'Class features', 'Background', 'Species', 'Ability scores', 'Origin feat', 'Skills', 'Equipment', 'Spells', 'Details', 'Review'];
  const id = new URLSearchParams(location.search).get('id');
  // Start over from level 1: a new character replaces the one in this slot (a full backup is taken first).
  const restart = new URLSearchParams(location.search).get('restart') === '1';
  let oldName = '', oldLevel = null;

  let o = null;          // options from the server
  let d = {};            // the draft
  let step = 0;
  let spellCache = {};
  const mod = (s) => Math.floor((s - 10) / 2);
  const sg = (n) => (n >= 0 ? '+' + n : String(n));
  const same = (a, b) => a && b && a.name === b.name && a.source === b.source;

  const cls = () => o.classes.find((c) => same(c, d.class));
  const bg = () => o.backgrounds.find((b) => same(b, d.background));
  const sp = () => o.species.find((s) => same(s, d.species));
  const speciesFeat = () => (sp() && sp().originFeat ? o.originFeats.find((f) => same(f, d.speciesFeat)) : null);
  const asks = (g) => window.CCFeatPicks.asks(g);
  const featStepNeeded = () => !!((bg() && ((bg().tools && bg().tools.choose) || asks(bg().featGrants))) || (speciesFeat() && asks(speciesFeat().grants)));
  const skip = (i) => (STEPS[i] === 'Spells' && !(cls() && cls().caster)) || (STEPS[i] === 'Origin feat' && !featStepNeeded());
  // Level-1 feature choices (Divine Order, Primal Order, an Eldritch Invocation) and the extra cantrips they give.
  const pickedOptions = () => ((cls() && cls().choices) || []).flatMap((c) => ((d.featureChoices || {})[c.key] || []).map((n) => c.options.find((x) => x.name === n)).filter(Boolean));
  const extraCantrips = () => pickedOptions().reduce((n, x) => n + ((x.effects && x.effects.cantrips) || 0), 0);
  // Skills and tools the origin feats give (Skilled), and every tool the character has so far.
  const featSkillPicks = () => Object.values(d.featPicks || {}).flatMap((p) => (p && p.skills) || []);
  const allOwnedSkills = () => [...new Set([...(bg() ? bg().skills : []), ...(d.skills || []), ...(d.speciesSkills || []), ...featSkillPicks()])];
  const grantsOf = (k) => (k === 'background' ? bg() && bg().featGrants : speciesFeat() && speciesFeat().grants) || null;
  const allOwnedTools = () => [...((bg() && bg().tools && bg().tools.fixed) || []), ...((d.bgPicks && d.bgPicks.tools) || []),
    ...Object.entries(d.featPicks || {}).flatMap(([k, p]) => [...((p && p.tools) || []), ...((grantsOf(k) && grantsOf(k).tools.fixed) || [])])];
  // Languages: Common and two standard ones, the class's (Rogue, Druid) and the origin feats' (Harper Agent…).
  const langGrants = () => [o.startLanguages, cls() && cls().languages, bg() && bg().featLanguages ? { ...bg().featLanguages, key: 'background' } : null,
    speciesFeat() && speciesFeat().languages ? { ...speciesFeat().languages, key: 'species' } : null].filter(Boolean);
  const langPicker = () => {
    if (!d.languages || typeof d.languages !== 'object' || Array.isArray(d.languages)) d.languages = {};
    return window.CCLangPicks({ grants: langGrants(), picks: d.languages, list: o.languages || [], known: () => [], onChange: render });
  };
  const allLanguages = () => {
    const out = [];
    for (const g of langGrants()) for (const n of [...g.fixed, ...((d.languages && d.languages[g.key]) || [])]) if (!out.includes(n)) out.push(n);
    return out;
  };
  const featSpellNames = () => Object.values(d.featPicks || {}).flatMap((p) => Object.values((p && p.spells) || {}).flat().map((x) => x.name));

  function scores() {
    const out = {};
    for (const a of AB) out[a] = (Number((d.abilities.base || {})[a]) || 0) + (Number((d.abilities.bonus || {})[a]) || 0);
    return out;
  }

  // ── Steps ────────────────────────────────────────────────────────────────
  function opt(pressed, onclick, ...kids) { return el('button', { type: 'button', class: 'cc-opt', 'aria-pressed': String(!!pressed), onclick }, ...kids); }

  function stepClass() {
    if (!o.classes.length) return [el('p', null, 'No classes yet: the DM has to import a book (Books page) and allow it.')];
    return [el('div', { class: 'cc-pick' }, o.classes.map((c) => opt(same(c, d.class), () => {
      if (!same(c, d.class)) { d.class = { name: c.name, source: c.source }; d.skills = []; d.expertise = []; d.spells = { cantrips: [], prepared: [] }; d.fightingStyle = null; d.weaponMastery = []; d.featureChoices = {}; suggestScores(); }
      render();
    }, el('strong', null, c.name), el('small', null, `d${c.hd} · ${c.primary}`),
    el('small', { style: `color:var(${c.caster ? '--arc' : '--ash'})` }, c.caster ? 'Spellcaster' : 'No spells at level 1'),
    c.source !== 'XPHB' ? el('small', null, c.source) : null)))].filter(Boolean);
  }

  // The class's level-1 features with their text, and what they ask for: an option of a feature (Divine Order,
  // Primal Order), optional features (an Eldritch Invocation), a Fighting Style feat (Fighter) and Weapon Mastery.
  function stepFeatures() {
    const c = cls();
    if (!c) return [el('p', null, 'Choose a class first.')];
    const out = [];
    const asked = new Set((c.choices || []).map((x) => x.key));
    if ((c.features || []).length) {
      out.push(el('div', { class: 'cc-bar', style: 'display:grid;gap:var(--s2)' }, el('strong', null, `${c.name} level 1 features`),
        ...(c.features || []).map((f) => el('details', { class: 'cc-how' }, el('summary', null, f.name, asked.has(f.name) ? el('span', { class: 'cc-chip gold', style: 'margin-left:6px' }, 'choose below') : null),
          el('p', { class: 'cc-small', style: 'margin:0;white-space:pre-line' }, f.text || '')))));
    }
    d.featureChoices = d.featureChoices && typeof d.featureChoices === 'object' ? d.featureChoices : {};
    for (const ch of c.choices || []) {
      const picked = d.featureChoices[ch.key] = (d.featureChoices[ch.key] || []).filter((n) => ch.options.some((x) => x.name === n));
      out.push(el('div', { class: 'cc-field' }, el('strong', null, `${ch.label}: choose ${ch.count === 1 ? 'one' : ch.count} (${picked.length} of ${ch.count})`),
        el('div', { class: 'wz-chips' }, ch.options.map((x) => el('button', {
          type: 'button', 'aria-pressed': String(picked.includes(x.name)),
          onclick: () => {
            const i = picked.indexOf(x.name);
            if (i >= 0) picked.splice(i, 1); else if (ch.count === 1) picked.splice(0, picked.length, x.name); else if (picked.length < ch.count) picked.push(x.name);
            // Fewer extra cantrips now: drop the cantrips over the new limit.
            const max = (c.cantrips || 0) + extraCantrips();
            if (d.spells.cantrips.length > max) d.spells.cantrips.splice(max);
            render();
          },
        }, x.name))),
        ...ch.options.filter((x) => picked.includes(x.name)).map((x) => el('p', { class: 'cc-muted cc-small', style: 'margin:0;white-space:pre-line' }, `${x.name}: ${x.text}`))));
    }
    out.push(...classChoices());
    if (!(c.choices || []).length && !c.fightingStyle && !c.mastery) out.push(el('p', { class: 'cc-muted', style: 'margin:0' }, `A level 1 ${c.name}’s features ask for no choices.`));
    return out;
  }

  // Fighting Style feat (Fighter) and Weapon Mastery weapons.
  function classChoices() {
    const c = cls();
    if (!c) return [];
    const out = [];
    if (c.fightingStyle) {
      const styles = (o.fightingStyles || []).filter((f) => c.fightingStyle.categories.includes(f.category));
      const picked = styles.find((f) => same(f, d.fightingStyle));
      out.push(el('div', { class: 'cc-field' }, el('strong', null, 'Fighting Style (choose one)'),
        el('div', { class: 'wz-chips' }, styles.map((f) => el('button', {
          type: 'button', 'aria-pressed': String(same(f, d.fightingStyle)),
          onclick: () => { d.fightingStyle = { name: f.name, source: f.source }; render(); },
        }, f.name))),
        picked && picked.text ? el('p', { class: 'cc-muted cc-small', style: 'margin:0;white-space:pre-line' }, picked.text) : null));
    }
    if (c.mastery) {
      d.weaponMastery = d.weaponMastery || [];
      const names = d.weaponMastery.map((w) => w.name);
      out.push(el('div', { class: 'cc-field' },
        el('strong', null, `Weapon Mastery: choose ${c.mastery} kinds of weapon (${names.length} of ${c.mastery})`),
        el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, 'You can use the mastery property of these weapons. You can change them after a Long Rest (in char-sheet).'),
        el('div', { class: 'wz-chips' }, (o.weapons || []).map((w) => el('button', {
          type: 'button', 'aria-pressed': String(names.includes(w.name)),
          onclick: () => {
            const i = names.indexOf(w.name);
            if (i >= 0) d.weaponMastery.splice(i, 1); else if (d.weaponMastery.length < c.mastery) d.weaponMastery.push({ name: w.name, source: w.source });
            render();
          },
        }, `${w.name} (${w.mastery})`)))));
    }
    return out;
  }

  function stepBackground() {
    return [el('div', { class: 'cc-pick', style: 'grid-template-columns:repeat(auto-fill,minmax(min(100%, calc(230px*var(--fs,1))), 1fr))' }, o.backgrounds.map((b) => opt(same(b, d.background), () => {
      if (!same(b, d.background)) { d.background = { name: b.name, source: b.source }; d.abilities.bonus = {}; d.skills = (d.skills || []).filter((s) => !b.skills.includes(s)); d.bgPicks = { tools: [] }; d.featPicks = { ...(d.featPicks || {}), background: {} }; suggestBonus(); }
      render();
    }, el('span', { style: 'display:flex;justify-content:space-between;gap:8px' }, el('strong', null, b.name), el('span', { class: 'cc-chip ' + (b.homemade ? 'ok' : '') }, b.homemade ? 'Homemade' : b.source)),
    el('small', null, 'Abilities: ' + b.abilities.map((a) => a.toUpperCase()).join(', ')),
    el('small', null, 'Feat: ' + (b.feat ? b.feat.name : '–')),
    el('small', null, 'Skills: ' + b.skills.join(', '))))), bgFeatDesc()].filter(Boolean);
  }

  // The chosen background's origin feat, with its rules text (Magic Initiate; Wizard → Magic Initiate).
  function bgFeatDesc() {
    const b = bg();
    if (!b || !b.feat) return null;
    const ref = typeof b.feat === 'string' ? { name: b.feat } : b.feat;
    const base = String(ref.name).split(';')[0].trim().toLowerCase();
    const f = o.originFeats.find((x) => same(x, ref)) || o.originFeats.find((x) => x.name.toLowerCase() === String(ref.name).toLowerCase())
      || o.originFeats.find((x) => x.name.toLowerCase() === base);
    return window.CCFeatPicks.describe(f ? { ...f, name: ref.name } : { name: ref.name, source: ref.source || '', text: '' }, `(feat from ${b.name})`);
  }

  function stepSpecies() {
    const out = [el('div', { class: 'cc-pick' }, o.species.map((s) => opt(same(s, d.species), () => {
      if (!same(s, d.species)) { d.species = { name: s.name, source: s.source }; d.speciesVersion = null; d.speciesSkills = []; d.speciesFeat = null; d.featPicks = { ...(d.featPicks || {}), species: {} }; }
      render();
    }, el('strong', null, s.name), el('small', null, `${s.size} · speed ${s.speed} ft${s.darkvision ? ` · darkvision ${s.darkvision} ft` : ''}`),
    el('small', { style: 'color:var(--arc)' }, [s.versions.length ? 'Choose a lineage' : '', s.originFeat ? 'Extra origin feat' : '', s.skillChoice ? 'Skill choice' : ''].filter(Boolean).join(' · ') || ' '))))];
    const s = sp();
    if (s) {
      out.push(el('p', { class: 'cc-muted', style: 'margin:0' }, 'Traits: ' + (s.traits.join(', ') || '–')));
      const grid = el('div', { class: 'cc-form-grid' });
      if (s.versions.length) grid.append(select(`${s.name} option`, s.versions.map((v) => [v, v]), d.speciesVersion, (v) => { d.speciesVersion = v; render(); }));
      if (s.originFeat) grid.append(select('Origin feat', o.originFeats.map((f, i) => [String(i), `${f.name} (${f.homemade ? 'homemade' : f.source})`]),
        String(o.originFeats.findIndex((f) => same(f, d.speciesFeat))), (v) => { const f = o.originFeats[Number(v)]; d.speciesFeat = f ? { name: f.name, source: f.source } : null; d.featPicks = { ...(d.featPicks || {}), species: {} }; render(); }));
      if (grid.children.length) out.push(grid);
      if (s.originFeat) {
        if (speciesFeat()) out.push(window.CCFeatPicks.describe(speciesFeat()));
        out.push(window.CCFeatPicks.browse(o.originFeats, d.speciesFeat, (f) => { d.speciesFeat = { name: f.name, source: f.source }; d.featPicks = { ...(d.featPicks || {}), species: {} }; render(); }, 'origin feats'));
      }
    }
    return out;
  }

  function select(label, pairs, value, onchange) {
    const s = el('select', null, el('option', { value: '' }, 'Choose'), ...pairs.map(([v, l]) => el('option', { value: v, selected: v === value ? true : null }, l)));
    s.addEventListener('change', () => onchange(s.value));
    return el('label', { class: 'cc-field' }, label, s);
  }

  function suggestScores() {
    const c = cls();
    if (!c || d.abilities.method !== 'standardArray') return;
    d.abilities.base = {};
    c.priority.forEach((a, i) => { d.abilities.base[a] = ARRAY[i]; });
  }
  function suggestBonus() {
    const b = bg(), c = cls();
    if (!b) return;
    const order = c ? c.priority.filter((a) => b.abilities.includes(a)) : b.abilities;
    d.abilities.bonus = { [order[0]]: 2, [order[1]]: 1 };
  }

  function stepAbilities() {
    const m = o.settings.abilityMethods;
    const methods = [['standardArray', 'Standard array'], ['pointBuy', 'Point buy'], ['rolled', 'Rolled']];
    const tabs = el('div', { class: 'wz-chips', role: 'tablist' }, methods.map(([k, l]) => el('button', {
      type: 'button', role: 'tab', 'aria-pressed': String(d.abilities.method === k), disabled: m[k] ? null : true,
      onclick: () => { d.abilities.method = k; d.abilities.base = k === 'pointBuy' ? { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 } : {}; if (k === 'standardArray') suggestScores(); render(); },
    }, m[k] ? l : `${l} (off in this campaign)`)));
    const b = bg();
    const base = d.abilities.base || {};
    const used = Object.values(base).map(Number);
    const rows = AB.map((a) => {
      let input;
      if (d.abilities.method === 'standardArray') {
        input = el('select', { 'aria-label': `${ABN[a]} base score` }, el('option', { value: '' }, '–'),
          ...ARRAY.map((v) => el('option', { value: String(v), selected: Number(base[a]) === v ? true : null, disabled: used.includes(v) && Number(base[a]) !== v ? true : null }, String(v))));
        input.addEventListener('change', () => { base[a] = input.value ? Number(input.value) : undefined; d.abilities.base = base; render(); });
      } else {
        const [min, max] = d.abilities.method === 'pointBuy' ? [8, 15] : [3, 18];
        input = el('input', { type: 'number', min: String(min), max: String(max), value: base[a] ?? '', 'aria-label': `${ABN[a]} base score` });
        input.addEventListener('change', () => { base[a] = Math.min(max, Math.max(min, Number(input.value) || min)); d.abilities.base = base; render(); });
      }
      const bonus = Number((d.abilities.bonus || {})[a]) || 0;
      const total = (Number(base[a]) || 0) + bonus;
      return el('tr', null, el('td', null, el('strong', null, ABN[a])), el('td', null, input),
        el('td', { class: 'cc-muted' }, bonus ? '+' + bonus : (b && b.abilities.includes(a) ? '+0' : '')),
        el('td', null, el('strong', null, base[a] ? String(total) : '–')), el('td', { class: 'wz-mod' }, base[a] ? sg(mod(total)) : ''));
    });
    const out = [tabs];
    if (d.abilities.method === 'pointBuy') {
      const spent = AB.reduce((n, a) => n + (COST[base[a]] ?? 99), 0);
      out.push(el('p', { style: 'margin:0' }, 'Points left: ', el('strong', { style: `color:var(${27 - spent < 0 ? '--blood' : '--arc'})` }, String(27 - spent)), ' of 27'));
    }
    if (d.abilities.method === 'rolled') {
      out.push(el('button', { type: 'button', class: 'lt-btn', onclick: () => {
        const roll = () => { const r = [1, 2, 3, 4].map(() => 1 + Math.floor(Math.random() * 6)).sort((x, y) => x - y); return r[1] + r[2] + r[3]; };
        d.abilities.base = Object.fromEntries(AB.map((a) => [a, roll()])); render();
      } }, 'Roll 4d6 (drop lowest) for me'));
    }
    if (b) {
      const pattern = Object.values(d.abilities.bonus || {}).filter(Boolean).sort().join();
      out.push(el('div', { class: 'cc-field' }, `Background ${b.name}: +2 and +1, or +1 to all three of ${b.abilities.map((a) => ABN[a]).join(', ')}`,
        el('div', { class: 'wz-chips' },
          el('button', { type: 'button', 'aria-pressed': String(pattern === '1,1,1'), onclick: () => { d.abilities.bonus = Object.fromEntries(b.abilities.map((a) => [a, 1])); render(); } }, '+1 / +1 / +1'),
          ...b.abilities.map((a2) => b.abilities.filter((x) => x !== a2).map((a1) => el('button', {
            type: 'button', 'aria-pressed': String(d.abilities.bonus[a2] === 2 && d.abilities.bonus[a1] === 1),
            onclick: () => { d.abilities.bonus = { [a2]: 2, [a1]: 1 }; render(); },
          }, `+2 ${a2.toUpperCase()} / +1 ${a1.toUpperCase()}`))).flat())));
    }
    out.push(el('div', { style: 'overflow-x:auto;border:1px solid var(--rule);border-radius:var(--r-md)' },
      el('table', { class: 'wz-table' }, el('thead', null, el('tr', null, ...['Ability', 'Base', 'Background', 'Score', 'Modifier'].map((h) => el('th', null, h)))), el('tbody', null, rows))));
    return out;
  }

  function chipList(all, chosen, given, max, onToggle) {
    return el('div', { class: 'wz-chips' }, all.map((s) => {
      const isGiven = given.includes(s);
      return el('button', {
        type: 'button', class: isGiven ? 'given' : null, disabled: isGiven ? true : null, 'aria-pressed': String(isGiven || chosen.includes(s)),
        onclick: () => { const i = chosen.indexOf(s); if (i >= 0) chosen.splice(i, 1); else if (chosen.length < max) chosen.push(s); onToggle(); },
      }, isGiven ? `${s} (have it)` : s);
    }));
  }

  // Origin feat (and background tool) choices: tools, Skilled's skills or tools, Magic Initiate's spells.
  const featUi = {};
  function featPanel(key, title, grants, picks) {
    const id = key + '|' + title;
    if (!featUi[key] || featUi[key].id !== id || featUi[key].picks !== picks) {
      featUi[key] = { id, picks, ui: window.CCFeatPicks({
        title, grants, picks, tools: o.tools, allSkills: o.skills, onChange: render,
        owned: () => ({ skills: allOwnedSkills().filter((x) => !(picks.skills || []).includes(x)), tools: allOwnedTools().filter((x) => !(picks.tools || []).includes(x)) }),
      }) };
    }
    return featUi[key].ui.el();
  }
  function stepFeats() {
    const b = bg(), f = speciesFeat();
    if (!b) return [el('p', null, 'Choose a background first.')];
    d.featPicks = d.featPicks || {};
    d.bgPicks = d.bgPicks || { tools: [] };
    const out = [];
    if (b.tools && b.tools.choose) out.push(featPanel('bgTools', 'Background ' + b.name + ': tools', { tools: { fixed: [], choose: b.tools.choose } }, d.bgPicks));
    if (asks(b.featGrants)) { d.featPicks.background = d.featPicks.background || {}; out.push(featPanel('background', b.feat.name.replace(/;\s*(.+)$/, ' ($1)') + ' (from ' + b.name + ')', b.featGrants, d.featPicks.background)); }
    if (f && asks(f.grants)) { d.featPicks.species = d.featPicks.species || {}; out.push(featPanel('species', f.name + ' (from ' + sp().name + ')', f.grants, d.featPicks.species)); }
    return out.length ? out : [el('p', { class: 'cc-muted' }, 'Your origin feats ask for no choices.')];
  }

  function stepSkills() {
    const c = cls(), b = bg(), s = sp();
    if (!c || !b) return [el('p', null, 'Choose a class and a background first.')];
    const given = [...b.skills, ...featSkillPicks()];
    const out = [];
    if (c.skillChoice) {
      d.skills = (d.skills || []).filter((x) => !given.includes(x));
      const from = c.skillChoice.from || o.skills;
      out.push(el('p', { style: 'margin:0' }, featSkillPicks().length ? `From ${b.name} and your origin feat: ` : `From ${b.name}: `, el('strong', { style: 'color:var(--verdigris)' }, given.join(', ')),
        `. Choose ${c.skillChoice.count - d.skills.length} more from the ${c.name} list.`));
      out.push(chipList(from, d.skills, given, c.skillChoice.count, render));
    }
    if (s && s.skillChoice) {
      d.speciesSkills = (d.speciesSkills || []).filter((x) => !given.includes(x) && !d.skills.includes(x));
      out.push(el('p', { style: 'margin:0' }, `${s.name}: choose ${s.skillChoice.count}.`));
      out.push(chipList((s.skillChoice.from || o.skills).filter((x) => !d.skills.includes(x)), d.speciesSkills, given, s.skillChoice.count, render));
    }
    // Expertise from a level-1 class feature (Rogue): skills you are proficient in.
    if (c.expertise) {
      const ownedNow = allOwnedSkills().filter((x) => !c.expertise.from || c.expertise.from.includes(x));
      d.expertise = (d.expertise || []).filter((x) => ownedNow.includes(x));
      const max = Math.min(c.expertise.count, ownedNow.length);
      out.push(el('p', { style: 'margin:0' }, el('strong', null, 'Expertise'), ' (' + c.name + '): choose ' + max + ' of your skill proficiencies (' + d.expertise.length + ' of ' + max + '). Your proficiency bonus is doubled for them.'));
      out.push(ownedNow.length ? chipList(ownedNow, d.expertise, [], max, render) : el('p', { class: 'cc-muted' }, 'Choose your skills above first.'));
    }
    return out;
  }

  function stepEquipment() {
    const c = cls();
    return [el('div', { class: 'cc-pick', style: 'grid-template-columns:repeat(auto-fill,minmax(min(100%, calc(260px*var(--fs,1))), 1fr))' },
      opt(d.equipment === 'A', () => { d.equipment = 'A'; render(); }, el('strong', null, 'Starting gear'), el('small', null, (c && c.equipment) || 'Your class starting equipment, plus your background gear.')),
      opt(d.equipment === 'B', () => { d.equipment = 'B'; render(); }, el('strong', null, 'Gold'), el('small', null, 'Gold instead of the gear, to buy your own. The amount comes from the class and background.')))];
  }

  function stepSpells() {
    const c = cls();
    if (!c || !c.caster) return [el('p', { class: 'cc-bar cc-muted' }, `A level 1 ${c ? c.name : 'character'} has no class spells, so this step is skipped.`)];
    const list = spellCache[c.name];
    if (!list) {
      api('GET', `/api/build/spells?class=${encodeURIComponent(c.name)}`).then((l) => { spellCache[c.name] = l; render(); }).catch((e) => showMsg($('msg'), e.message, 'err'));
      return [el('p', { class: 'cc-muted' }, 'Loading spells…')];
    }
    // One picker per class and spell choice (a new class starts a new choice); it keeps its own DOM across redraws.
    if (!picker || picker.cls !== c.name || picker.ref !== d.spells || picker.extra !== extraCantrips()) {
      const groups = [
        c.cantrips ? { key: 'cantrips', label: extraCantrips() ? `Cantrips (${c.cantrips} + ${extraCantrips()} from ${pickedOptions().filter((x) => x.effects && x.effects.cantrips).map((x) => x.name).join(', ')})` : 'Cantrips', max: c.cantrips + extraCantrips(), test: (s) => s.level === 0 } : null,
        c.prepared ? { key: 'prepared', label: 'Level 1 spells', max: c.prepared, test: (s) => s.level === 1 } : null,
      ].filter(Boolean);
      picker = { cls: c.name, ref: d.spells, extra: extraCantrips(), ui: window.CCSpellPicker({ spells: list.filter((s) => groups.some((g) => g.test(s))), groups, chosen: d.spells, onChange: render }) };
    }
    return [picker.ui.el];
  }
  let picker = null;

  function stepDetails() {
    const text = (key, label, attrs) => { const i = el('input', { type: 'text', value: d[key] || '', ...attrs }); i.addEventListener('input', () => { d[key] = i.value; sofar(); }); return el('label', { class: 'cc-field' }, label, i); };
    const area = (key, label) => { const t = el('textarea', { rows: '4' }); t.value = d[key] || ''; t.addEventListener('input', () => { d[key] = t.value; }); return el('label', { class: 'cc-field' }, label, t); };
    return [el('div', { class: 'cc-form-grid' }, text('name', 'Character name', { maxlength: '100' }),
      select('Alignment', ALIGN.map((a) => [a, a]), d.alignment, (v) => { d.alignment = v; })),
    el('section', { class: 'cc-bar', style: 'display:grid;gap:var(--s2)' }, el('strong', null, 'Languages'), langPicker().el()),
    area('appearance', 'Appearance'), area('backstory', 'Backstory')];
  }

  function stepReview() {
    const c = cls(), b = bg(), s = sp();
    const sc = scores();
    const hp = c ? Math.max(1, c.hd + mod(sc.con || 10)) : '–';
    const best = c ? c.priority[0] : 'int';
    const items = [
      ['Name', d.name || '–'], ['Class', c ? `${c.name} 1` : '–'],
      ['Class features', c ? (c.features || []).map((f) => { const ch = (c.choices || []).find((x) => x.key === f.name); const p = ch && (d.featureChoices || {})[ch.key]; return p && p.length ? `${f.name} (${p.join(', ')})` : f.name; }).join(', ') || '–' : '–'],
['Background', b ? `${b.name}${b.feat ? ' · ' + b.feat.name : ''}` : '–'],
      ['Species', s ? s.name + (d.speciesVersion ? ` (${d.speciesVersion})` : '') : '–'], ['Hit points', String(hp)],
      [ABN[best], sc[best] ? `${sc[best]} (${sg(mod(sc[best]))})` : '–'],
      ['Skills', allOwnedSkills().join(', ') || '–'],
      ['Expertise', (d.expertise || []).join(', ') || '–'],
      ['Tools', allOwnedTools().join(', ') || '–'],
      ['Languages', allLanguages().join(', ') || '–'],
      ['Spells', [...d.spells.cantrips, ...d.spells.prepared].map((x) => x.name).join(', ') || '–'],
      ['Feat spells', featSpellNames().join(', ') || '–'],
    ];
    return [el('div', { class: 'wz-review' }, items.map(([k, v]) => el('div', null, el('span', null, k), el('strong', null, v)))),
      el('div', { class: 'cc-actions', style: 'align-items:center' },
        el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: (e) => window.CC.busy(e.currentTarget, save) }, 'Save in Character Creator'),
        el('span', { class: 'cc-muted cc-small' }, 'char-sheet does not change. Open the character’s View screen and press Send to char-sheet when you want it there.'))];
  }

  const RENDER = [stepClass, stepFeatures, stepBackground, stepSpecies, stepAbilities, stepFeats, stepSkills, stepEquipment, stepSpells, stepDetails, stepReview];
  const HINTS = [
    'Your class decides hit points, skills, spells and most of what comes next.',
    'What your class gives at level 1, and the choices its features ask for.',
    'Your background gives ability score increases, an origin feat and two skills.',
    'Your species gives traits like speed, senses and resistances. Some ask for one more choice.',
    'Set your six ability scores, then add your background increases.',
    'Some origin feats and backgrounds ask for choices: tools, skills, or spells (Magic Initiate).',
    'Skills from your background are already yours. Choose the rest from your class list.',
    'Take your class starting gear, or gold to buy your own.',
    'Choose cantrips and level 1 spells from your class list.',
    'Name, alignment, languages and the story of your character.',
    'Check everything, then save it in Character Creator. Send it to char-sheet from the character’s View screen.',
  ];

  function notes() {
    const c = cls();
    const fChoices = (c && c.choices) || [];
    const fNote = !c ? '' : pickedOptions().length ? pickedOptions().map((x) => x.name).join(', ')
      : fChoices.length || c.fightingStyle || c.mastery ? 'Choices to make' : 'No choices';
    return [d.class && d.class.name, fNote, d.background && d.background.name, d.species && d.species.name,
      ({ standardArray: 'Standard array', pointBuy: 'Point buy', rolled: 'Rolled' })[d.abilities.method] || '',
      featStepNeeded() ? 'Choices to make' : 'No choices',
      c && c.skillChoice ? `${(d.skills || []).length} of ${c.skillChoice.count} chosen` : '',
      d.equipment === 'A' ? 'Starting gear' : d.equipment === 'B' ? 'Gold' : '',
      c && c.caster ? `${d.spells.cantrips.length + d.spells.prepared.length} chosen` : 'Skipped (no spells)',
      d.name || '', ''];
  }

  function sofar() {
    $('sofar').textContent = [d.class && d.class.name, d.background && d.background.name, d.species && d.species.name].filter(Boolean).join(' · ') || 'Nothing chosen yet';
  }

  function go(i) {
    while (i > 0 && i < STEPS.length - 1 && skip(i)) i += i > step ? 1 : -1;
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    document.querySelector('.wz-side').classList.remove('open');
    render();
    $('main').focus();
    // A new step starts at its top (on a phone the previous step was scrolled far down).
    if ($('main').getBoundingClientRect().top < 0) $('prog').scrollIntoView({ block: 'start' });
  }

  function render() {
    const n = notes();
    $('steps').replaceChildren(...STEPS.map((name, i) => el('button', {
      type: 'button', class: i < step ? 'done' : null, 'aria-current': i === step ? 'step' : null, disabled: skip(i) ? true : null, onclick: () => go(i),
    }, el('span', { class: 'num' }, String(i + 1)), el('span', { class: 'lbl' }, name, el('small', null, n[i] || ' ')))));
    let next = step + 1; while (next < STEPS.length - 1 && skip(next)) next++;
    // Phones: one line with the step and a thin progress bar; "All steps" opens the full list above.
    const side = document.querySelector('.wz-side');
    const open = side.classList.contains('open');
    const so = [d.class && d.class.name, d.background && d.background.name, d.species && d.species.name].filter(Boolean);
    $('prog').replaceChildren(...[
      el('div', { class: 'wz-prog-row' },
        el('strong', null, `Step ${step + 1} of ${STEPS.length} · ${STEPS[step]}`),
        el('button', { type: 'button', class: 'lt-btn-quiet', 'aria-expanded': String(open), 'aria-controls': 'steps',
          onclick: () => { side.classList.toggle('open'); render(); } }, open ? 'Hide steps' : 'All steps')),
      el('div', { class: 'wz-bar', role: 'progressbar', 'aria-valuemin': '1', 'aria-valuemax': String(STEPS.length), 'aria-valuenow': String(step + 1), 'aria-label': 'Progress' },
        STEPS.map((x, i) => el('span', { class: i < step ? 'd' : i === step ? 'c' : skip(i) ? 's' : null }))),
      so.length ? el('div', { class: 'wz-so' }, so.map((x) => el('span', { class: 'cc-chip gold' }, x))) : null].filter(Boolean));
    $('main').replaceChildren(
      el('div', null, el('span', { class: 'cc-small cc-muted', style: 'font-weight:600' }, `Step ${step + 1} of ${STEPS.length}`), el('h2', null, STEPS[step]), el('p', { class: 'cc-muted', style: 'margin:0' }, HINTS[step])),
      ...RENDER[step]().filter(Boolean),
      el('div', { class: 'wz-nav' },
        el('button', { type: 'button', class: 'lt-btn', disabled: step === 0 ? true : null, onclick: () => go(step - 1) }, 'Back'),
        step < STEPS.length - 1 ? el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => go(step + 1) }, `Next: ${STEPS[next]}`) : el('span')));
    sofar();
  }

  async function save() {
    const c = cls(), b = bg(), s = sp();
    const sc = scores();
    const ok = await window.CC.confirmChanges({
      title: `Save ${d.name || 'this character'}?`,
      intro: 'Nothing has been saved yet. Check the character, then confirm.',
      sections: [
        { heading: 'New level 1 character', rows: [
          { label: 'Class', after: c ? c.name : '–' },
          pickedOptions().length ? { label: 'Feature choices', after: pickedOptions().map((x) => x.name).join(', ') } : null,
          { label: 'Background', after: b ? b.name : '–' },
          { label: 'Species', after: s ? s.name + (d.speciesVersion ? ` (${d.speciesVersion})` : '') : '–' },
          { label: 'Max HP', after: c ? String(Math.max(1, c.hd + mod(sc.con || 10))) : '–' },
          ...AB.map((a) => ({ label: ABN[a], after: sc[a] ? String(sc[a]) : '–' })),
          { label: 'Skills', after: allOwnedSkills().join(', ') || '–' },
          (d.expertise || []).length ? { label: 'Expertise', after: d.expertise.join(', ') } : null,
          allOwnedTools().length ? { label: 'Tools', after: allOwnedTools().join(', ') } : null,
          { label: 'Spells', after: [...d.spells.cantrips, ...d.spells.prepared].map((x) => x.name).join(', ') || '–' },
          featSpellNames().length ? { label: 'Feat spells', after: featSpellNames().join(', ') } : null,
        ] },
        restart ? { heading: 'Starting over', note: `The old character${oldName ? ` (${oldName}${oldLevel ? `, level ${oldLevel}` : ''})` : ''} is replaced in Character Creator by this new level 1 character. A full backup of it (Character Creator’s copy, the char-sheet sheet and its pictures) is saved first; the DM can restore it from Backups on the character screen.` } : null,
        { heading: 'char-sheet', note: restart ? 'Not changed yet. The next Send to char-sheet replaces the old character there: class, level, scores, max HP, skills, feats, features and spells become the new ones; items, coins, notes and pictures stay.' : 'Not changed. The character is saved in Character Creator only; Send to char-sheet on the character’s View screen puts it there.' },
      ].filter(Boolean),
      confirmText: restart ? 'Back up and start over' : 'Confirm and save',
    });
    if (!ok) { showMsg($('msg'), 'Not saved. Nothing was changed.', ''); return; }
    showMsg($('msg'), 'Saving…');
    try {
      await api('PUT', `/api/characters/${encodeURIComponent(id)}/build`, { draft: d, ...(restart ? { restart: true } : {}) });
      location.href = '/?saved=' + encodeURIComponent(`${d.name || 'Character'} saved in Character Creator. char-sheet does not have it yet: open View and press Send to char-sheet when you want it there.`);
    } catch (err) {
      showMsg($('msg'), err.code === 'BAD_DRAFT' && err.message ? `Not saved: ${err.message}` : err.message, 'err');
    }
  }

  page({ active: 'characters' }).then(async (user) => {
    if (!user) return;
    if (!id) { showMsg($('msg'), 'No character chosen. Open the wizard from the Characters page.', 'err'); return; }
    try {
      const [opts, cur] = await Promise.all([api('GET', '/api/build/options'), api('GET', `/api/characters/${encodeURIComponent(id)}`)]);
      o = opts;
      $('books').textContent = o.books.length ? `Books allowed in this campaign: ${o.books.join(', ')}` : 'No books allowed yet';
      oldName = (cur.character && cur.character.name) || cur.name || '';
      oldLevel = cur.character && Array.isArray(cur.character.classes) ? cur.character.classes.reduce((n, k) => n + (Number(k.level) || 0), 0) || null : null;
      // Starting over begins from an empty draft (not the old build's choices).
      const saved = !restart && cur.character && cur.character.draft;
      d = saved ? JSON.parse(JSON.stringify(saved)) : {};
      const firstMethod = ['standardArray', 'pointBuy', 'rolled'].find((k) => o.settings.abilityMethods[k]);
      d.abilities = d.abilities || { method: firstMethod, base: {}, bonus: {} };
      if (!o.settings.abilityMethods[d.abilities.method]) d.abilities = { method: firstMethod, base: {}, bonus: {} };
      d.spells = d.spells || { cantrips: [], prepared: [] };
      d.skills = d.skills || [];
      if (cur.character) $('title').textContent = `Edit ${cur.character.name}`;
      if (cur.sync && cur.sync.pulled.length) showMsg($('msg'), `Synced from char-sheet first: ${cur.sync.pulled.join(', ')}.`, 'ok');
      if (restart) {
        $('title').textContent = `Start ${oldName || 'this character'} over from level 1`;
        showMsg($('msg'), 'Building a new level 1 character for this slot. Nothing changes until you confirm at the end; then the old character is backed up and replaced.', '');
      } else if (cur.character && !saved) showMsg($('msg'), 'This character came from char-sheet; building it again here starts from level 1.', '');
      $('main').tabIndex = -1;
      render();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  });
})();
