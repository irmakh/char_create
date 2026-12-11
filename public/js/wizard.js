// Written by Irmak Hakman — 2026-12-11 21:23
// Creation wizard (level 1, 2024 rules). Each step offers only what the earlier choices, the campaign settings and
// the allowed books permit; the server checks the finished draft again on save.
//
// Layout (redesign A): a step rail whose dots say done / needs a choice / re-check / optional, the step in the
// middle (option cards with search, filters and compare), and a details panel for the option in view. Every open
// choice is an issue: the Issues button in the top bar lists them in build order with a Fix button that jumps to the
// field (J / K go to the next / previous issue). Changing the class keeps earlier picks and marks the ones that no
// longer fit for re-checking instead of wiping them. The draft is kept in this browser until it is saved.

(function () {
  const { api, el, page, showMsg, icon } = window.CC;
  const $ = (id) => document.getElementById(id);
  const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const ABN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const ABS = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' };
  const ARRAY = [15, 14, 13, 12, 10, 8];
  const COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  const ALIGN = ['Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'Neutral', 'Chaotic Neutral', 'Lawful Evil', 'Neutral Evil', 'Chaotic Evil'];
  const STEPS = ['Class', 'Class features', 'Background', 'Species', 'Ability scores', 'Origin feat', 'Skills', 'Equipment', 'Spells', 'Details', 'Review'];
  const TITLES = ['Choose a class', 'Class features', 'Choose a background', 'Choose a species', 'Set ability scores', 'Origin feat choices', 'Choose skills', 'Starting equipment', 'Choose spells', 'Name and details', 'Review'];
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
    'Every value below is what Character Creator saves. char-sheet changes only when you send it.',
  ];
  const id = new URLSearchParams(location.search).get('id');
  // Start over from level 1: a new character replaces the one in this slot (a full backup is taken first).
  const restart = new URLSearchParams(location.search).get('restart') === '1';
  const phone = () => window.matchMedia('(max-width:760px)').matches;
  let oldName = '', oldLevel = null, slotName = '';

  let o = null;          // options from the server
  let d = {};            // the draft
  let step = 0;
  const spellCache = {};
  const mod = (s) => Math.floor((s - 10) / 2);
  const sg = (n) => (n >= 0 ? '+' + n : String(n));
  const same = (a, b) => !!(a && b && a.name === b.name && a.source === b.source);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const charName = () => (d.name || '').trim() || slotName || 'your character';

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
  const hasScores = () => AB.every((a) => Number((d.abilities.base || {})[a]));
  const conMod = () => (hasScores() ? mod(scores().con) : 0);
  const maxHp = (c = cls()) => (c ? Math.max(1, c.hd + conMod()) : null);
  const spellDc = (c = cls()) => (c && c.spellAbility && hasScores() ? 8 + 2 + mod(scores()[c.spellAbility]) : null);
  const speedOf = () => { const s = sp(); if (!s) return null; return (s.versionSpeed && s.versionSpeed[d.speciesVersion]) || s.speed; };

  // ── Issues: every open choice, in build order ────────────────────────────
  // { step, kind: 'needs' | 'stale', tag, title, why, fix: 'Fix label', target: 'data-fix value' }
  function issues() {
    const out = [];
    const add = (i, kind, title, why, fix, target) => { if (!skip(i)) out.push({ step: i, kind, tag: `${kind === 'stale' ? 'Re-check' : 'Missing'} · ${STEPS[i]}`, title, why, fix: fix || 'Fix', target }); };
    const c = cls(), b = bg(), s = sp();
    if (!c) add(0, 'needs', 'No class chosen', 'Your class decides most of what comes next.', 'Choose a class', 'class');
    if (c) {
      for (const ch of c.choices || []) {
        const n = ((d.featureChoices || {})[ch.key] || []).filter((x) => ch.options.some((y) => y.name === x)).length;
        if (n < ch.count) add(1, 'needs', `${ch.label} · not chosen`, `A level 1 ${c.name} chooses ${ch.count === 1 ? 'one option' : ch.count} of ${ch.label}.`, `Choose ${ch.label}`, `fc-${ch.key}`);
      }
      if (c.fightingStyle && !d.fightingStyle) add(1, 'needs', 'Fighting Style · not chosen', 'Choose the Fighting Style feat your class gives.', 'Choose a style', 'fstyle');
      if (c.mastery && (d.weaponMastery || []).length < c.mastery) add(1, 'needs', `Weapon Mastery · ${(d.weaponMastery || []).length} of ${c.mastery}`, `Choose ${c.mastery} kinds of weapon whose mastery you can use.`, 'Choose weapons', 'mastery');
    }
    if (!b) add(2, 'needs', 'No background chosen', 'Your background gives ability increases, an origin feat and two skills.', 'Choose a background', 'background');
    if (!s) add(3, 'needs', 'No species chosen', 'Your species gives traits such as speed and senses.', 'Choose a species', 'species');
    if (s && s.versions.length && !s.versions.includes(d.speciesVersion)) add(3, 'needs', `${s.name} option · not chosen`, `Choose which ${s.name} you are: ${s.versions.join(', ')}.`, 'Choose the option', 'sversion');
    if (s && s.originFeat && !speciesFeat()) add(3, 'needs', 'Species origin feat · not chosen', `${s.name} gives an extra origin feat.`, 'Choose a feat', 'sfeat');
    // Ability scores
    const a = d.abilities, base = a.base || {};
    if (!hasScores()) add(4, 'needs', `Ability scores · ${AB.filter((k) => Number(base[k])).length} of 6 set`, a.method === 'standardArray' ? 'Give each of 15, 14, 13, 12, 10 and 8 to one ability.' : 'Set all six base scores.', 'Set scores', 'scores');
    else if (a.method === 'pointBuy' && AB.reduce((n, k) => n + (COST[base[k]] ?? 99), 0) > 27) add(4, 'needs', 'Point buy · over 27 points', 'Lower some scores until you spend 27 points or fewer.', 'Fix scores', 'scores');
    if (b) {
      const pat = Object.entries(a.bonus || {}).filter(([k, v]) => v && b.abilities.includes(k)).map(([, v]) => v).sort().join();
      if (pat !== '1,2' && pat !== '1,1,1') add(4, 'needs', 'Background increases · not chosen', `${b.name}: +2 and +1, or +1 to all three of ${b.abilities.map((k) => ABN[k]).join(', ')}.`, 'Choose increases', 'bonus');
    }
    // Origin feat choices
    if (b && b.tools && b.tools.choose) { const m = window.CCFeatPicks.missing({ tools: { fixed: [], choose: b.tools.choose } }, d.bgPicks); if (m) add(5, 'needs', `${b.name} tools · ${plural(m, 'choice')} left`, `Choose ${b.tools.choose.count} ${b.tools.choose.label.toLowerCase()}.`, 'Choose tools', 'feat-bgTools'); }
    if (b && asks(b.featGrants)) { const m = window.CCFeatPicks.missing(b.featGrants, (d.featPicks || {}).background); if (m) add(5, 'needs', `${b.feat.name.replace(/;\s*(.+)$/, ' ($1)')} · ${plural(m, 'choice')} left`, `Your origin feat from ${b.name} asks for choices.`, 'Choose', 'feat-background'); }
    const sf = speciesFeat();
    if (sf && asks(sf.grants)) { const m = window.CCFeatPicks.missing(sf.grants, (d.featPicks || {}).species); if (m) add(5, 'needs', `${sf.name} · ${plural(m, 'choice')} left`, `Your origin feat from ${s.name} asks for choices.`, 'Choose', 'feat-species'); }
    // Skills
    if (c && c.skillChoice) {
      const from = c.skillChoice.from || o.skills;
      const given = [...(b ? b.skills : []), ...featSkillPicks()];
      const stale = (d.skills || []).filter((x) => !from.includes(x) && !given.includes(x));
      const ok = (d.skills || []).filter((x) => from.includes(x) && !given.includes(x));
      if (stale.length) add(6, 'stale', `${stale.join(', ')} ${stale.length === 1 ? 'is' : 'are'} not ${c.name} skill${stale.length === 1 ? '' : 's'}`, `Picked${d.changedFrom ? ` as a ${d.changedFrom}` : ''} before you changed class. They are kept until you replace them.`, `Replace ${plural(stale.length, 'skill')}`, 'skills');
      if (ok.length < c.skillChoice.count && !stale.length) add(6, 'needs', `${c.name} skills · ${ok.length} of ${c.skillChoice.count} chosen`, `Choose ${c.skillChoice.count - ok.length} more from the ${c.name} list.`, `Choose ${plural(c.skillChoice.count - ok.length, 'skill')}`, 'skills');
    }
    if (s && s.skillChoice && (d.speciesSkills || []).length < s.skillChoice.count) add(6, 'needs', `${s.name} skill · not chosen`, `${s.name} gives ${plural(s.skillChoice.count, 'skill')} of your choice.`, 'Choose', 'sskills');
    if (c && c.expertise) {
      const max = Math.min(c.expertise.count, allOwnedSkills().filter((x) => !c.expertise.from || c.expertise.from.includes(x)).length);
      if ((d.expertise || []).length < max) add(6, 'needs', `Expertise · ${(d.expertise || []).length} of ${max}`, `${c.name}: choose ${max} of your skill proficiencies to double.`, 'Choose expertise', 'expertise');
    }
    if (d.equipment !== 'A' && d.equipment !== 'B') add(7, 'needs', 'Starting equipment · not chosen', 'Take your class starting gear, or gold to buy your own.', 'Choose', 'equipment');
    // Spells
    if (c && c.caster) {
      const list = spellCache[c.name];
      const onList = (x) => !list || list.some((y) => y.name === x.name);
      const stale = [...(d.spells.cantrips || []), ...(d.spells.prepared || [])].filter((x) => !onList(x));
      if (stale.length) add(8, 'stale', `${plural(stale.length, 'spell')} ${stale.length === 1 ? 'is' : 'are'} not ${c.name} spell${stale.length === 1 ? '' : 's'}`, `${stale.map((x) => x.name).join(', ')}: picked${d.changedFrom ? ` as a ${d.changedFrom}` : ''} before you changed class. They are kept until you replace them.`, `Replace ${plural(stale.length, 'spell')}`, 'spells');
      const nc = (d.spells.cantrips || []).filter(onList).length, np = (d.spells.prepared || []).filter(onList).length;
      const mc = (c.cantrips || 0) + extraCantrips(), mp = c.prepared || 0;
      if (!stale.length && (nc < mc || np < mp)) add(8, 'needs', `Spells · ${nc + np} of ${mc + mp} chosen`, [nc < mc ? `${mc - nc} cantrip${mc - nc === 1 ? '' : 's'}` : '', np < mp ? `${mp - np} level 1 spell${mp - np === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ') + ' still to choose.', 'Choose spells', 'spells');
    }
    if (!(d.name || '').trim()) add(9, 'needs', 'No name yet', 'Give your character a name.', 'Name your character', 'name');
    const lm = langPicker().missing();
    if (lm) add(9, 'needs', `Languages · ${plural(lm, 'choice')} left`, 'Choose the languages your character knows.', 'Choose languages', 'languages');
    // The server's rules check (Review): anything it still refuses that the list above does not name.
    if (!out.length && serverErrors.length) for (const e of serverErrors) out.push({ step: guessStep(e), kind: 'needs', tag: `Rules check · ${STEPS[guessStep(e)]}`, title: e, why: 'Character Creator checks every rule again before saving.', fix: 'Go there', target: null });
    return out;
  }
  let serverErrors = [];
  const guessStep = (t) => {
    const s = String(t).toLowerCase();
    const map = [[/expertise|skill/, 6], [/spell|cantrip/, 8], [/language/, 9], [/feature|order|invocation|fighting|mastery/, 1], [/background/, 2], [/species|lineage/, 3], [/score|ability|increase|point/, 4], [/feat|tool/, 5], [/gear|gold|equipment/, 7], [/class/, 0], [/name/, 9]];
    for (const [re, i] of map) if (re.test(s)) return i;
    return 10;
  };

  // A step's state: 'cur' | 'done' | 'needs' | 'stale' | 'optional' | 'todo', with the hint under its name.
  function stepInfo(i, all) {
    const mine = all.filter((x) => x.step === i);
    const c = cls();
    const hint = [c ? c.name : 'Not chosen',
      !c ? 'Choose a class first' : pickedOptions().length ? pickedOptions().map((x) => x.name).join(', ') : (c.choices || []).length || c.fightingStyle || c.mastery ? 'Choices to make' : 'No choices',
      bg() ? bg().name : 'Not chosen', sp() ? sp().name + (d.speciesVersion ? ` (${d.speciesVersion})` : '') : 'Not chosen',
      ({ standardArray: 'Standard array', pointBuy: 'Point buy', rolled: 'Rolled' })[d.abilities.method] || '',
      featStepNeeded() ? 'Choices made' : 'No choices',
      c && c.skillChoice ? `${allOwnedSkills().length} skills` : '',
      d.equipment === 'A' ? 'Starting gear' : d.equipment === 'B' ? 'Gold' : 'Not chosen',
      c && c.caster ? `${d.spells.cantrips.length + d.spells.prepared.length} chosen` : 'Skipped (no spells)',
      (d.name || '').trim() || 'Optional story',
      all.length ? `${plural(all.length, 'issue')} left` : 'Ready to save'][i];
    if (skip(i)) return { state: 'skipped', hint: i === 8 ? 'Skipped (no spells)' : 'No choices' };
    if (mine.some((x) => x.kind === 'needs')) {
      const m = mine.find((x) => x.kind === 'needs');
      return { state: 'needs', hint: mine.length > 1 ? `${plural(mine.length, 'issue')}` : m.title.replace(/ · /, ': ') };
    }
    if (mine.length) return { state: 'stale', hint: 'Class changed: re-check' };
    if (i === 10) return { state: all.length ? 'optional' : 'done', hint };
    if (i === 9 && !(d.appearance || d.backstory)) return { state: (d.name || '').trim() ? 'done' : 'optional', hint };
    return { state: 'done', hint };
  }

  // ── Option cards, details and compare ────────────────────────────────────
  const view = { q: '', filter: 'all', looking: null, compare: { class: [], background: [], species: [] } };
  const kindOf = (i) => ['class', null, 'background', 'species'][i];
  const listOf = (k) => (k === 'class' ? o.classes : k === 'background' ? o.backgrounds : o.species);
  const chosenOf = (k) => (k === 'class' ? cls() : k === 'background' ? bg() : sp());
  const keyOf = (x) => `${x.name}|${x.source}`;
  const armorText = (c) => (c.armor && c.armor.length ? c.armor.join(', ') : 'None');
  const factsLine = (k, x) => (k === 'class' ? `d${x.hd} · ${x.primary.replace(/ and /g, ', ')} · ${x.caster ? ({ full: 'full caster', '1/2': 'half caster', '1/3': 'third caster', pact: 'pact magic' })[x.progression] || 'spells' : (x.armor && x.armor.length ? `${x.armor[0].toLowerCase()} armor` : 'no armor')}`
    : k === 'background' ? `${x.abilities.map((a) => ABS[a]).join(', ')} · ${x.feat ? x.feat.name.replace(/;.*$/, '') : 'no feat'}`
      : `${x.size} · ${x.speed} ft${x.darkvision ? ` · darkvision ${x.darkvision}` : ''}`);
  const FILTERS = {
    class: [['all', 'All', () => true], ['martial', 'Weapons first', (c) => !c.caster], ['full', 'Full spellcaster', (c) => c.progression === 'full'],
      ['half', 'Half caster', (c) => c.progression === '1/2' || c.progression === '1/3'], ['pact', 'Pact magic', (c) => c.progression === 'pact']],
    background: [['all', 'All', () => true], ...AB.map((a) => [a, `+${ABS[a]}`, (b) => b.abilities.includes(a)]), ['home', 'Homemade', (b) => b.homemade]],
    species: [['all', 'All', () => true], ['dark', 'Darkvision', (s) => s.darkvision > 0], ['lineage', 'Lineage to choose', (s) => s.versions.length > 0], ['feat', 'Extra origin feat', (s) => s.originFeat]],
  };

  function choose(k, x) {
    if (k === 'class') {
      if (!same(x, d.class)) {
        const prev = cls();
        d.class = { name: x.name, source: x.source };
        // Earlier picks stay; the ones that no longer fit are marked for re-checking (Skills, Spells).
        d.changedFrom = prev ? prev.name : null;
        d.featureChoices = {};
        if (!x.fightingStyle) d.fightingStyle = null;
        if (!x.mastery) d.weaponMastery = [];
        else d.weaponMastery = (d.weaponMastery || []).slice(0, x.mastery);
        if (!x.expertise) d.expertise = [];
        if (!x.caster) d.spells = { cantrips: [], prepared: [] };
        else if (!spellCache[x.name]) loadSpells(x.name);
        suggestScores();
      }
    } else if (k === 'background') {
      if (!same(x, d.background)) { d.background = { name: x.name, source: x.source }; d.abilities.bonus = {}; d.skills = (d.skills || []).filter((s) => !x.skills.includes(s)); d.bgPicks = { tools: [] }; d.featPicks = { ...(d.featPicks || {}), background: {} }; suggestBonus(); }
    } else if (!same(x, d.species)) { d.species = { name: x.name, source: x.source }; d.speciesVersion = null; d.speciesSkills = []; d.speciesFeat = null; d.featPicks = { ...(d.featPicks || {}), species: {} }; }
    view.looking = keyOf(x);
    render();
  }

  function optionCards(k) {
    const all = listOf(k);
    if (!all.length) return [el('p', { class: 'cc-note' }, k === 'class' ? 'No classes yet: the DM has to import a book (Books page) and allow it.' : 'Nothing to choose from: the DM has to import and allow a book first.')];
    const flt = FILTERS[k].filter(([key, , t]) => key === 'all' || all.some(t));
    if (!flt.some(([key]) => key === view.filter)) view.filter = 'all';
    const test = flt.find(([key]) => key === view.filter)[2];
    const q = view.q.trim().toLowerCase();
    const shown = all.filter((x) => test(x) && (!q || x.name.toLowerCase().includes(q)));
    const cmp = view.compare[k];
    const cards = shown.map((x) => {
      const on = same(x, chosenOf(k));
      const inCmp = cmp.includes(keyOf(x));
      const box = el('input', { type: 'checkbox', checked: inCmp ? true : null, 'aria-label': `Compare ${x.name}`, disabled: !inCmp && cmp.length >= 3 ? true : null });
      box.addEventListener('change', () => { if (box.checked) cmp.push(keyOf(x)); else cmp.splice(cmp.indexOf(keyOf(x)), 1); render(); });
      return el('div', { class: 'wz-opt' + (view.looking === keyOf(x) ? ' viewing' : '') },
        el('button', { type: 'button', class: 'wz-pick', 'aria-pressed': String(on), 'data-fix': on ? k : null,
          onclick: () => { if (phone()) openSheet(k, x); else choose(k, x); } },
        el('span', { class: 'wz-glyph', 'aria-hidden': 'true' }, x.name.trim().slice(0, 1).toUpperCase()),
        el('span', { class: 'wz-opt-text' }, el('strong', null, x.name), el('span', null, factsLine(k, x)),
          x.homemade ? el('span', { class: 'tag' }, 'Homemade') : x.source !== 'XPHB' && x.source !== 'Homemade' ? el('span', { class: 'more' }, x.source) : null)),
        el('label', { class: 'wz-cmp', title: 'Compare' }, box));
    });
    return [
      el('div', { class: 'cc-filters', role: 'group', 'aria-label': `Filter ${k === 'class' ? 'classes' : k === 'background' ? 'backgrounds' : 'species'}` },
        flt.map(([key, label, t]) => el('button', { type: 'button', class: 'cc-filter', 'aria-pressed': String(view.filter === key), onclick: () => { view.filter = key; render(); } },
          label, key === 'all' ? el('span', { class: 'cc-count' }, String(all.length)) : null))),
      el('div', { class: 'wz-opts', 'data-fix': chosenOf(k) ? null : k }, cards.length ? cards : el('p', { class: 'cc-muted' }, 'Nothing matches.')),
    ];
  }

  // The details panel: the option in view (the one last tapped, else the chosen one).
  function looking(k) {
    const all = listOf(k);
    return all.find((x) => keyOf(x) === view.looking) || chosenOf(k) || null;
  }
  function details(k, x) {
    if (!x) return [el('p', { class: 'cc-muted' }, `Pick a ${k} to see what it gives.`)];
    const on = same(x, chosenOf(k));
    const who = (d.name || '').trim() ? `${d.name.trim()}’s` : 'your';
    const head = el('div', { class: 'wz-aside-head' },
      el('span', { class: 'cc-tile on', 'aria-hidden': 'true' }, x.name.trim().slice(0, 1).toUpperCase()),
      el('div', null, el('strong', null, x.name), el('span', { class: on ? 'ok' : '' }, on ? `Chosen${k === 'class' && hasScores() ? ` · suits ${ABN[x.priority[0]]} ${scores()[x.priority[0]]}` : ''}` : x.homemade ? 'Homemade' : `From ${x.source}`)));
    const facts = (pairs) => el('dl', { class: 'wz-facts' }, pairs.filter(Boolean).map(([dt, dd]) => el('div', null, el('dt', null, dt), el('dd', null, dd))));
    const block = (h, ...kids) => el('div', { class: 'wz-block' }, el('h3', { class: 'cc-h-small' }, h), ...kids);
    const sheet = (rows) => el('ul', { class: 'wz-sheet' }, rows.filter(Boolean).map(([a, b, plain]) => el('li', null, el('span', null, a), el('strong', { class: plain ? 'plain' : null }, b))));
    const firstLine = (t) => String(t || '').split('\n')[0].split(/(?<=\.)\s/)[0];
    if (k === 'class') {
      const b = bg();
      const overlap = b && x.skillChoice ? b.skills.filter((s) => (x.skillChoice.from || []).includes(s)) : [];
      return [head,
        el('p', null, `Primary ability: ${x.primary}. ${x.caster ? `Casts spells from level 1: ${plural(x.cantrips, 'cantrip')}${x.prepared ? `, ${x.prepared} prepared spells` : ''}.` : 'No spells at level 1.'}`),
        facts([['Hit die', `d${x.hd}`], ['Saves', (x.saves || []).map((a) => ABS[a] || a).join(', ') || '–'], ['Armor', armorText(x)], ['Weapons', (x.weapons || []).join(', ') || 'None']]),
        (x.features || []).length ? block('At level 1', ...x.features.map((f) => el('p', null, el('strong', null, f.name), f.text ? ` · ${firstLine(f.text)}` : ''))) : null,
        block(`On ${who} sheet`, sheet([
          ['Max HP', hasScores() ? `${x.hd} + Con ${conMod()} = ${maxHp(x)}` : `${x.hd} + Con`],
          x.caster && x.spellAbility ? ['Spell save DC', spellDc(x) ? String(spellDc(x)) : `8 + 2 + ${ABS[x.spellAbility]}`] : null,
          x.skillChoice ? ['Skills', `${x.skillChoice.count} of ${(x.skillChoice.from || ['any']).join(', ')}`, true] : null])),
        overlap.length ? el('p', { class: 'cc-note' }, `${b.name} already gives ${overlap.join(' and ')}, so ${overlap.length === 1 ? 'it is' : 'those are'} greyed out in Skills.`) : null,
      ].filter(Boolean);
    }
    if (k === 'background') {
      return [head,
        x.description ? el('p', null, String(x.description).slice(0, 400)) : null,
        facts([['Abilities', x.abilities.map((a) => ABN[a]).join(', ')], ['Origin feat', x.feat ? x.feat.name.replace(/;\s*(.+)$/, ' ($1)') : '–'], ['Skills', x.skills.join(', ')], ['Tools', (x.tools && x.tools.fixed.length ? x.tools.fixed.join(', ') : x.tools && x.tools.choose ? `${x.tools.choose.count} ${x.tools.choose.label.toLowerCase()}` : x.tool) || '–']]),
        x.feat ? block('Origin feat', featDesc(x)) : null,
        block(`On ${who} sheet`, sheet([['Ability increases', '+2 / +1 or +1 / +1 / +1', true], ['Skills', x.skills.join(', ')], x.equipment ? ['Equipment', 'Background gear, or gold', true] : null])),
      ].filter(Boolean);
    }
    const tt = x.traitText && x.traitText.length ? x.traitText : (x.traits || []).map((n) => ({ name: n, text: '' }));
    const before = maxHp(), dwarf = /toughness/i.test(tt.map((t) => t.name).join(' '));
    return [head,
      facts([['Size', x.size], ['Speed', `${x.speed} ft`], ['Darkvision', x.darkvision ? `${x.darkvision} ft` : 'None'], ['Choices', [x.versions.length ? 'lineage' : '', x.originFeat ? 'origin feat' : '', x.skillChoice ? 'skill' : ''].filter(Boolean).join(', ') || 'None']]),
      tt.length ? block('Traits', el('ul', { class: 'wz-traits' }, tt.map((t) => el('li', null, el('strong', null, t.name), t.text ? el('span', null, ` · ${firstLine(t.text)}`) : null)))) : null,
      before ? block(`On ${who} sheet`, sheet([['Speed', `${x.speed} ft`], dwarf ? ['Max HP', `${before} → ${before + 1}`] : ['Max HP', String(before)]])) : null,
    ].filter(Boolean);
  }
  function featDesc(b) {
    const ref = typeof b.feat === 'string' ? { name: b.feat } : b.feat;
    const base = String(ref.name).split(';')[0].trim().toLowerCase();
    const f = o.originFeats.find((x) => same(x, ref)) || o.originFeats.find((x) => x.name.toLowerCase() === String(ref.name).toLowerCase())
      || o.originFeats.find((x) => x.name.toLowerCase() === base);
    return el('div', { class: 'wz-feat' }, el('strong', null, ref.name.replace(/;\s*(.+)$/, ' ($1)')), el('p', { class: 'wz-text' }, (f && f.text) || 'No description.'));
  }

  // Phones: tapping an option opens its details as a sheet with Compare and Choose.
  function openSheet(k, x) {
    const dlg = el('dialog', { class: 'cc-dialog', 'aria-label': `${x.name} details` });
    const close = () => { dlg.close(); dlg.remove(); };
    const cmp = view.compare[k];
    const inCmp = cmp.includes(keyOf(x));
    dlg.append(el('span', { class: 'cc-sheet-handle', 'aria-hidden': 'true' }),
      el('div', { class: 'cc-dlg-body', style: 'padding-top:6px' }, ...details(k, x)),
      el('div', { class: 'cc-dlg-foot', style: 'flex-direction:row' },
        el('button', { type: 'button', class: 'lt-btn cc-btn-ghost', style: 'flex:1', onclick: () => { if (inCmp) cmp.splice(cmp.indexOf(keyOf(x)), 1); else if (cmp.length < 3) cmp.push(keyOf(x)); close(); render(); } }, inCmp ? 'Uncompare' : 'Compare'),
        el('button', { type: 'button', class: 'lt-btn lt-btn-primary', style: 'flex:2', onclick: () => { close(); choose(k, x); } }, same(x, chosenOf(k)) ? 'Chosen' : `Choose ${x.name}`)));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.append(dlg);
    dlg.showModal();
  }

  function compareDialog(k) {
    const items = view.compare[k].map((key) => listOf(k).find((x) => keyOf(x) === key)).filter(Boolean);
    const rows = k === 'class' ? [['Hit die', (x) => `d${x.hd}`], ['Primary', (x) => x.primary], ['Saves', (x) => (x.saves || []).map((a) => ABS[a]).join(', ')], ['Armor', armorText], ['Weapons', (x) => (x.weapons || []).join(', ') || 'None'],
      ['Spells at 1', (x) => (x.caster ? `${x.cantrips} cantrips, ${x.prepared} prepared` : 'None')], ['Skills', (x) => (x.skillChoice ? `${x.skillChoice.count} of ${(x.skillChoice.from || ['any']).join(', ')}` : '–')],
      ['Max HP', (x) => (hasScores() ? String(maxHp(x)) : `${x.hd} + Con`)], ['Level 1', (x) => (x.features || []).map((f) => f.name).join(', ')]]
      : k === 'background' ? [['Abilities', (x) => x.abilities.map((a) => ABN[a]).join(', ')], ['Origin feat', (x) => (x.feat ? x.feat.name.replace(/;\s*(.+)$/, ' ($1)') : '–')], ['Skills', (x) => x.skills.join(', ')], ['Tools', (x) => (x.tools && x.tools.fixed.join(', ')) || x.tool || '–']]
        : [['Size', (x) => x.size], ['Speed', (x) => `${x.speed} ft`], ['Darkvision', (x) => (x.darkvision ? `${x.darkvision} ft` : 'None')], ['Traits', (x) => (x.traits || []).join(', ')], ['Choices', (x) => [x.versions.length ? `lineage (${x.versions.join(', ')})` : '', x.originFeat ? 'origin feat' : '', x.skillChoice ? 'a skill' : ''].filter(Boolean).join(', ') || 'None']];
    const dlg = el('dialog', { class: 'cc-dialog wz-compare', 'aria-labelledby': 'cmp-title' });
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.append(el('span', { class: 'cc-sheet-handle', 'aria-hidden': 'true' }),
      el('div', { class: 'cc-dlg-head' }, el('p', { class: 'cc-eyebrow cc-accent' }, 'Side by side'), el('h2', { id: 'cmp-title' }, items.map((x) => x.name).join(' · '))),
      el('div', { class: 'cc-dlg-body' }, el('table', { class: 'cc-table' },
        el('thead', null, el('tr', null, el('th', { scope: 'col' }, ''), items.map((x) => el('th', { scope: 'col' }, x.name)))),
        el('tbody', null, rows.map(([h, f]) => el('tr', null, el('th', { scope: 'row' }, h), items.map((x) => el('td', null, f(x)))))))),
      el('div', { class: 'cc-dlg-foot' }, el('button', { type: 'button', class: 'lt-btn cc-btn-ghost', onclick: close }, 'Close'),
        ...items.map((x) => el('button', { type: 'button', class: 'lt-btn' + (same(x, chosenOf(k)) ? ' lt-btn-primary' : ''), onclick: () => { close(); choose(k, x); } }, same(x, chosenOf(k)) ? `${x.name} (chosen)` : `Choose ${x.name}`))));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.append(dlg);
    dlg.showModal();
  }

  // ── Steps ────────────────────────────────────────────────────────────────
  const section = (title, state, target, ...kids) => el('section', { class: `wz-section ${state || ''}`, 'data-fix': target || null },
    el('header', null, state ? el('span', { class: `wz-dot ${state}`, 'aria-hidden': 'true' }, state === 'done' ? '✓' : state === 'needs' ? '!' : '↻') : null, el('h3', null, title)), ...kids);

  function stepClass() { return optionCards('class'); }

  // The class's level-1 features with their text, and what they ask for: an option of a feature (Divine Order,
  // Primal Order), optional features (an Eldritch Invocation), a Fighting Style feat (Fighter) and Weapon Mastery.
  function stepFeatures() {
    const c = cls();
    if (!c) return [el('p', { class: 'cc-note' }, 'Choose a class first.')];
    const out = [];
    const asked = new Set((c.choices || []).map((x) => x.key));
    if ((c.features || []).length) {
      out.push(section(`${c.name} level 1 features`, null, null,
        ...(c.features || []).map((f) => el('details', { class: 'cc-how' }, el('summary', null, el('strong', { style: 'color:var(--bone)' }, f.name), asked.has(f.name) ? el('span', { class: 'cc-chip gold', style: 'margin-left:8px' }, 'choose below') : null),
          el('p', { class: 'wz-text' }, f.text || '')))));
    }
    d.featureChoices = d.featureChoices && typeof d.featureChoices === 'object' ? d.featureChoices : {};
    for (const ch of c.choices || []) {
      const picked = d.featureChoices[ch.key] = (d.featureChoices[ch.key] || []).filter((n) => ch.options.some((x) => x.name === n));
      out.push(section(`${ch.label}: choose ${ch.count === 1 ? 'one' : ch.count}`, picked.length >= ch.count ? 'done' : 'needs', `fc-${ch.key}`,
        el('div', { class: 'lu-radios' }, ch.options.map((x) => el('button', {
          type: 'button', class: 'lu-radio', 'aria-pressed': String(picked.includes(x.name)),
          onclick: () => {
            const i = picked.indexOf(x.name);
            if (i >= 0) picked.splice(i, 1); else if (ch.count === 1) picked.splice(0, picked.length, x.name); else if (picked.length < ch.count) picked.push(x.name);
            // Fewer extra cantrips now: drop the cantrips over the new limit.
            const max = (c.cantrips || 0) + extraCantrips();
            if (d.spells.cantrips.length > max) d.spells.cantrips.splice(max);
            render();
          },
        }, el('span', { class: 'dot', 'aria-hidden': 'true' }), el('span', null, el('strong', null, x.name), x.text ? el('small', { style: 'display:block' }, x.text.split('\n')[0].slice(0, 160)) : null)))),
        ...ch.options.filter((x) => picked.includes(x.name)).map((x) => el('p', { class: 'wz-text' }, `${x.name}: ${x.text}`))));
    }
    out.push(...classChoices());
    if (!(c.choices || []).length && !c.fightingStyle && !c.mastery) out.push(el('p', { class: 'cc-note' }, `A level 1 ${c.name}’s features ask for no choices.`));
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
      out.push(section('Fighting Style: choose one', picked ? 'done' : 'needs', 'fstyle',
        el('div', { class: 'wz-chips' }, styles.map((f) => el('button', {
          type: 'button', 'aria-pressed': String(same(f, d.fightingStyle)),
          onclick: () => { d.fightingStyle = { name: f.name, source: f.source }; render(); },
        }, f.name))),
        picked && picked.text ? el('p', { class: 'wz-text' }, picked.text) : null));
    }
    if (c.mastery) {
      d.weaponMastery = d.weaponMastery || [];
      const names = d.weaponMastery.map((w) => w.name);
      out.push(section(`Weapon Mastery: ${names.length} of ${c.mastery}`, names.length >= c.mastery ? 'done' : 'needs', 'mastery',
        el('p', { class: 'cc-muted cc-small' }, 'You can use the mastery property of these kinds of weapon. You can change them after a Long Rest (in char-sheet).'),
        el('div', { class: 'wz-chips' }, (o.weapons || []).map((w) => el('button', {
          type: 'button', 'aria-pressed': String(names.includes(w.name)), disabled: !names.includes(w.name) && names.length >= c.mastery ? true : null,
          onclick: () => {
            const i = names.indexOf(w.name);
            if (i >= 0) d.weaponMastery.splice(i, 1); else if (d.weaponMastery.length < c.mastery) d.weaponMastery.push({ name: w.name, source: w.source });
            render();
          },
        }, `${w.name} (${w.mastery})`)))));
    }
    return out;
  }

  function stepBackground() { return optionCards('background'); }

  function stepSpecies() {
    const out = optionCards('species');
    const s = sp();
    if (s) {
      if (s.versions.length) {
        out.push(section(`${s.name}: choose an option`, s.versions.includes(d.speciesVersion) ? 'done' : 'needs', 'sversion',
          el('div', { class: 'wz-chips' }, s.versions.map((v) => el('button', { type: 'button', 'aria-pressed': String(d.speciesVersion === v), onclick: () => { d.speciesVersion = v; render(); } },
            v + (s.versionSpeed && s.versionSpeed[v] ? ` · speed ${s.versionSpeed[v]} ft` : ''))))));
      }
      if (s.originFeat) {
        out.push(section(`${s.name}: an extra origin feat`, speciesFeat() ? 'done' : 'needs', 'sfeat',
          el('div', { class: 'wz-chips' }, o.originFeats.map((f) => el('button', {
            type: 'button', 'aria-pressed': String(same(f, d.speciesFeat)),
            onclick: () => { d.speciesFeat = { name: f.name, source: f.source }; d.featPicks = { ...(d.featPicks || {}), species: {} }; render(); },
          }, f.name.replace(/;\s*(.+)$/, ' ($1)') + (f.homemade ? ' · Homemade' : '')))),
          speciesFeat() ? window.CCFeatPicks.describe(speciesFeat()) : null,
          window.CCFeatPicks.browse(o.originFeats, d.speciesFeat, (f) => { d.speciesFeat = { name: f.name, source: f.source }; d.featPicks = { ...(d.featPicks || {}), species: {} }; render(); }, 'origin feats')));
      }
    }
    return out;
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
    const tabs = el('div', { class: 'cc-seg', role: 'radiogroup', 'aria-label': 'Method', style: 'max-width:520px' }, methods.map(([k, l]) => el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(d.abilities.method === k), disabled: m[k] ? null : true, title: m[k] ? null : 'Off in this campaign',
      onclick: () => { d.abilities.method = k; d.abilities.base = k === 'pointBuy' ? { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 } : {}; if (k === 'standardArray') suggestScores(); render(); },
    }, l)));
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
      out.push(el('button', { type: 'button', class: 'lt-btn', style: 'align-self:flex-start', onclick: () => {
        const roll = () => { const r = [1, 2, 3, 4].map(() => 1 + Math.floor(Math.random() * 6)).sort((x, y) => x - y); return r[1] + r[2] + r[3]; };
        d.abilities.base = Object.fromEntries(AB.map((a) => [a, roll()])); render();
      } }, 'Roll 4d6 (drop lowest) for me'));
    }
    out.push(section('Base scores', hasScores() ? 'done' : 'needs', 'scores', el('div', { style: 'overflow-x:auto;border:1px solid var(--rule-hi);border-radius:var(--r-sm)' },
      el('table', { class: 'wz-table' }, el('thead', null, el('tr', null, ...['Ability', 'Base', 'Background', 'Score', 'Modifier'].map((h) => el('th', null, h)))), el('tbody', null, rows)))));
    if (b) {
      const pattern = Object.values(d.abilities.bonus || {}).filter(Boolean).sort().join();
      const okPat = pattern === '1,2' || pattern === '1,1,1';
      out.push(section(`${b.name} increases: +2 and +1, or +1 to all three`, okPat ? 'done' : 'needs', 'bonus',
        el('div', { class: 'wz-chips' },
          el('button', { type: 'button', 'aria-pressed': String(pattern === '1,1,1'), onclick: () => { d.abilities.bonus = Object.fromEntries(b.abilities.map((a) => [a, 1])); render(); } }, '+1 / +1 / +1'),
          ...b.abilities.map((a2) => b.abilities.filter((x) => x !== a2).map((a1) => el('button', {
            type: 'button', 'aria-pressed': String(d.abilities.bonus[a2] === 2 && d.abilities.bonus[a1] === 1),
            onclick: () => { d.abilities.bonus = { [a2]: 2, [a1]: 1 }; render(); },
          }, `+2 ${a2.toUpperCase()} / +1 ${a1.toUpperCase()}`))).flat())));
    }
    return out;
  }

  function chipList(all, chosen, given, max, onToggle, stale = []) {
    return el('div', { class: 'wz-chips' }, [...stale.map((s) => el('button', {
      type: 'button', class: 'stale', 'aria-pressed': 'true', title: 'Not on this list any more: tap to remove',
      onclick: () => { chosen.splice(chosen.indexOf(s), 1); onToggle(); },
    }, `${s} ✕`)), ...all.map((s) => {
      const isGiven = given.includes(s);
      const full = !chosen.includes(s) && chosen.filter((x) => all.includes(x)).length >= max;
      return el('button', {
        type: 'button', class: isGiven ? 'given' : null, disabled: isGiven || full ? true : null, 'aria-pressed': String(isGiven || chosen.includes(s)),
        onclick: () => { const i = chosen.indexOf(s); if (i >= 0) chosen.splice(i, 1); else if (chosen.filter((x) => all.includes(x)).length < max) chosen.push(s); onToggle(); },
      }, isGiven ? `${s} · have it` : s);
    })]);
  }

  // Origin feat (and background tool) choices: tools, Skilled's skills or tools, Magic Initiate's spells.
  const featUi = {};
  function featPanel(key, title, grants, picks) {
    const id2 = key + '|' + title;
    if (!featUi[key] || featUi[key].id !== id2 || featUi[key].picks !== picks) {
      featUi[key] = { id: id2, picks, ui: window.CCFeatPicks({
        title, grants, picks, tools: o.tools, allSkills: o.skills, onChange: render,
        owned: () => ({ skills: allOwnedSkills().filter((x) => !(picks.skills || []).includes(x)), tools: allOwnedTools().filter((x) => !(picks.tools || []).includes(x)) }),
      }) };
    }
    const left = window.CCFeatPicks.missing(grants, picks);
    const box = featUi[key].ui.el();
    box.classList.add('wz-section', left ? 'needs' : 'done');
    box.classList.remove('cc-bar');
    box.dataset.fix = `feat-${key}`;
    return box;
  }
  function stepFeats() {
    const b = bg(), f = speciesFeat();
    if (!b) return [el('p', { class: 'cc-note' }, 'Choose a background first.')];
    d.featPicks = d.featPicks || {};
    d.bgPicks = d.bgPicks || { tools: [] };
    const out = [];
    if (b.tools && b.tools.choose) out.push(featPanel('bgTools', 'Background ' + b.name + ': tools', { tools: { fixed: [], choose: b.tools.choose } }, d.bgPicks));
    if (asks(b.featGrants)) { d.featPicks.background = d.featPicks.background || {}; out.push(featPanel('background', b.feat.name.replace(/;\s*(.+)$/, ' ($1)') + ' (from ' + b.name + ')', b.featGrants, d.featPicks.background)); }
    if (f && asks(f.grants)) { d.featPicks.species = d.featPicks.species || {}; out.push(featPanel('species', f.name + ' (from ' + sp().name + ')', f.grants, d.featPicks.species)); }
    return out.length ? out : [el('p', { class: 'cc-note' }, 'Your origin feats ask for no choices.')];
  }

  function stepSkills() {
    const c = cls(), b = bg(), s = sp();
    if (!c || !b) return [el('p', { class: 'cc-note' }, 'Choose a class and a background first.')];
    const given = [...b.skills, ...featSkillPicks()];
    const out = [];
    if (c.skillChoice) {
      d.skills = (d.skills || []).filter((x) => !given.includes(x));
      const from = c.skillChoice.from || o.skills;
      const stale = d.skills.filter((x) => !from.includes(x));
      const ok = d.skills.filter((x) => from.includes(x));
      out.push(section(`${c.name} skills: ${ok.length} of ${c.skillChoice.count}`, stale.length ? 'stale' : ok.length >= c.skillChoice.count ? 'done' : 'needs', 'skills',
        el('p', { class: 'cc-small' }, featSkillPicks().length ? `From ${b.name} and your origin feat: ` : `From ${b.name}: `, el('strong', { class: 'cc-ok-text' }, given.join(', ')), '.'),
        stale.length ? el('p', { class: 'cc-small cc-accent-text' }, `Picked${d.changedFrom ? ` as a ${d.changedFrom}` : ''} before you changed class: ${stale.join(', ')}. Tap to remove, then choose ${c.name} skills.`) : null,
        chipList(from, d.skills, given, c.skillChoice.count, render, stale)));
    }
    if (s && s.skillChoice) {
      d.speciesSkills = (d.speciesSkills || []).filter((x) => !given.includes(x) && !d.skills.includes(x));
      out.push(section(`${s.name}: choose ${s.skillChoice.count}`, d.speciesSkills.length >= s.skillChoice.count ? 'done' : 'needs', 'sskills',
        chipList((s.skillChoice.from || o.skills).filter((x) => !d.skills.includes(x)), d.speciesSkills, given, s.skillChoice.count, render)));
    }
    // Expertise from a level-1 class feature (Rogue): skills you are proficient in.
    if (c.expertise) {
      const ownedNow = allOwnedSkills().filter((x) => !c.expertise.from || c.expertise.from.includes(x));
      d.expertise = (d.expertise || []).filter((x) => ownedNow.includes(x));
      const max = Math.min(c.expertise.count, ownedNow.length);
      out.push(section(`Expertise (${c.name}): ${d.expertise.length} of ${max}`, d.expertise.length >= max ? 'done' : 'needs', 'expertise',
        el('p', { class: 'cc-small cc-muted' }, 'Your proficiency bonus is doubled for these skills.'),
        ownedNow.length ? chipList(ownedNow, d.expertise, [], max, render) : el('p', { class: 'cc-muted' }, 'Choose your skills above first.')));
    }
    return out.length ? out : [el('p', { class: 'cc-note' }, 'No skills to choose.')];
  }

  function stepEquipment() {
    const c = cls();
    return [el('div', { class: 'lu-radios', 'data-fix': 'equipment' },
      el('button', { type: 'button', class: 'lu-radio', 'aria-pressed': String(d.equipment === 'A'), onclick: () => { d.equipment = 'A'; render(); } },
        el('span', { class: 'dot', 'aria-hidden': 'true' }), el('span', null, el('strong', null, 'Starting gear'), el('small', { style: 'display:block' }, (c && c.equipment) || 'Your class starting equipment, plus your background gear.'))),
      el('button', { type: 'button', class: 'lu-radio', 'aria-pressed': String(d.equipment === 'B'), onclick: () => { d.equipment = 'B'; render(); } },
        el('span', { class: 'dot', 'aria-hidden': 'true' }), el('span', null, el('strong', null, 'Gold'), el('small', { style: 'display:block' }, 'Gold instead of the gear, to buy your own. The amount comes from the class and background.'))))];
  }

  function loadSpells(name) {
    return api('GET', `/api/build/spells?class=${encodeURIComponent(name)}`).then((l) => { spellCache[name] = l; render(); }).catch((e) => showMsg($('msg'), e.message, 'err'));
  }
  let picker = null;
  function stepSpells() {
    const c = cls();
    if (!c || !c.caster) return [el('p', { class: 'cc-note' }, `A level 1 ${c ? c.name : 'character'} has no class spells, so this step is skipped.`)];
    const list = spellCache[c.name];
    if (!list) { loadSpells(c.name); return [el('p', { class: 'cc-muted' }, 'Loading spells…')]; }
    const stale = [...d.spells.cantrips, ...d.spells.prepared].filter((x) => !list.some((y) => y.name === x.name));
    const out = [];
    if (stale.length) {
      out.push(el('div', { class: 'wz-inline-issue stale', 'data-fix': 'spells' },
        el('span', { html: icon('alert') }).firstChild,
        el('span', null, el('strong', null, 'Re-check. '), `You changed class${d.changedFrom ? ` from ${d.changedFrom}` : ''} to ${c.name}. `, el('strong', null, stale.map((x) => x.name).join(', ')), ` ${stale.length === 1 ? 'is not a' : 'are not'} ${c.name} spell${stale.length === 1 ? '' : 's'}.`),
        el('button', { type: 'button', class: 'lt-btn lt-btn-primary cc-btn-sm', onclick: () => {
          d.spells.cantrips = d.spells.cantrips.filter((x) => list.some((y) => y.name === x.name));
          d.spells.prepared = d.spells.prepared.filter((x) => list.some((y) => y.name === x.name));
          picker = null; render();
        } }, `Replace ${plural(stale.length, 'spell')}`)));
    }
    // One picker per class and spell choice (a new class starts a new choice); it keeps its own DOM across redraws.
    if (!picker || picker.cls !== c.name || picker.ref !== d.spells || picker.extra !== extraCantrips()) {
      const groups = [
        c.cantrips ? { key: 'cantrips', label: extraCantrips() ? `Cantrips (${c.cantrips} + ${extraCantrips()} from ${pickedOptions().filter((x) => x.effects && x.effects.cantrips).map((x) => x.name).join(', ')})` : 'Cantrips', max: c.cantrips + extraCantrips(), test: (s) => s.level === 0 } : null,
        c.prepared ? { key: 'prepared', label: 'Level 1 spells', max: c.prepared, test: (s) => s.level === 1 } : null,
      ].filter(Boolean);
      picker = { cls: c.name, ref: d.spells, extra: extraCantrips(), ui: window.CCSpellPicker({ spells: list.filter((s) => groups.some((g) => g.test(s))), groups, chosen: d.spells, onChange: render }) };
    }
    out.push(el('div', { 'data-fix': stale.length ? null : 'spells' }, picker.ui.el));
    return out;
  }

  function stepDetails() {
    const text = (key, label, attrs) => { const i = el('input', { type: 'text', value: d[key] || '', ...attrs }); i.addEventListener('input', () => { d[key] = i.value; keep(); paintChrome(); }); return el('label', { class: 'cc-field', 'data-fix': key }, label, i); };
    const area = (key, label) => { const t = el('textarea', { rows: '4' }); t.value = d[key] || ''; t.addEventListener('input', () => { d[key] = t.value; keep(); }); return el('label', { class: 'cc-field' }, label, t); };
    const sel = el('select', null, el('option', { value: '' }, 'Choose'), ...ALIGN.map((a) => el('option', { value: a, selected: d.alignment === a ? true : null }, a)));
    sel.addEventListener('change', () => { d.alignment = sel.value; keep(); });
    const lp = langPicker();
    return [el('div', { class: 'cc-form-grid' }, text('name', 'Character name', { maxlength: '100' }), el('label', { class: 'cc-field' }, 'Alignment', sel)),
      section('Languages', lp.missing() ? 'needs' : 'done', 'languages', lp.el() || el('p', { class: 'cc-muted' }, 'Nothing to choose.')),
      area('appearance', 'Appearance (optional)'), area('backstory', 'Backstory (optional)')];
  }

  function stepReview(all) {
    const c = cls(), b = bg(), s = sp();
    const sc = scores();
    const fixLink = (iss) => el('button', { type: 'button', class: 'cc-link', onclick: () => fix(iss) }, 'Fix');
    const inline = (iss) => el('div', { class: `wz-inline-issue ${iss.kind === 'stale' ? 'stale' : ''}` }, el('span', { html: icon('alert') }).firstChild,
      el('span', null, el('strong', null, iss.title)), fixLink(iss));
    const at = (i) => all.filter((x) => x.step === i);
    const row = (k, v) => el('p', { class: 'wz-row' }, el('span', null, k), el('span', null, v));
    const skillChips = el('div', { class: 'wz-skills' },
      ...(b ? b.skills.map((x) => el('span', null, `${x} · ${b.name}`)) : []),
      ...(d.skills || []).filter((x) => c && c.skillChoice && (c.skillChoice.from || o.skills).includes(x)).map((x) => el('span', null, `${x} · ${c.name}`)),
      ...(d.speciesSkills || []).map((x) => el('span', null, `${x} · ${s ? s.name : 'species'}`)),
      ...featSkillPicks().map((x) => el('span', null, `${x} · feat`)),
      ...at(6).map((iss) => el('button', { type: 'button', onclick: () => fix(iss) }, iss.kind === 'stale' ? iss.fix : `+ ${iss.title}`)));
    const cantrips = d.spells.cantrips.map((x) => x.name), prepared = d.spells.prepared.map((x) => x.name);
    return [
      el('div', { class: 'wz-abil' }, AB.map((a) => el('div', null, el('span', null, a.toUpperCase()), el('strong', null, hasScores() ? sg(mod(sc[a])) : '–'), el('small', null, hasScores() ? String(sc[a]) : '–')))),
      ...at(4).map(inline),
      el('div', { class: 'wz-review' },
        el('section', null,
          el('h3', null, 'Class and features'),
          c ? row(`${c.name} 1`, (c.features || []).map((f) => f.name).join(', ') || '–') : null,
          pickedOptions().length ? row('Chosen', pickedOptions().map((x) => x.name).join(', ')) : null,
          d.fightingStyle ? row('Fighting Style', d.fightingStyle.name) : null,
          (d.weaponMastery || []).length ? row('Weapon Mastery', d.weaponMastery.map((w) => w.name).join(', ')) : null,
          ...[...at(0), ...at(1)].map(inline),
          el('h3', null, 'Origin'),
          row('Background', b ? b.name : '–'), row('Species', s ? s.name + (d.speciesVersion ? ` (${d.speciesVersion})` : '') : '–'),
          b && b.feat ? row('Origin feat', b.feat.name.replace(/;\s*(.+)$/, ' ($1)') + (speciesFeat() ? `, ${speciesFeat().name}` : '')) : null,
          ...[...at(2), ...at(3), ...at(5)].map(inline),
          el('h3', null, 'Skills'), skillChips,
          (d.expertise || []).length ? row('Expertise', d.expertise.join(', ')) : null,
          allOwnedTools().length ? row('Tools', allOwnedTools().join(', ')) : null),
        el('section', null,
          el('h3', null, 'Spells'),
          c && c.caster ? el('p', null, el('span', { class: 'cc-muted' }, 'Cantrips · '), cantrips.join(', ') || '–') : el('p', { class: 'cc-muted' }, 'No class spells at level 1.'),
          c && c.caster ? el('p', null, el('span', { class: 'cc-muted' }, 'Prepared · '), prepared.join(', ') || '–') : null,
          featSpellNames().length ? el('p', null, el('span', { class: 'cc-muted' }, 'From feats · '), featSpellNames().join(', ')) : null,
          ...at(8).map(inline),
          el('h3', null, 'Combat'),
          el('p', { class: 'cc-muted' }, 'HP ', el('strong', { class: 'cc-accent-text' }, maxHp() ? String(maxHp()) : '–'),
            ' · Initiative ', el('strong', { class: 'cc-accent-text' }, hasScores() ? sg(mod(sc.dex)) : '–'),
            ' · Speed ', el('strong', { class: 'cc-accent-text' }, speedOf() ? `${speedOf()} ft` : '–'),
            ' · Proficiency ', el('strong', { class: 'cc-accent-text' }, '+2'),
            spellDc() ? [' · Spell DC ', el('strong', { class: 'cc-accent-text' }, String(spellDc()))] : null),
          el('h3', null, 'Details'),
          row('Name', (d.name || '').trim() || '–'), row('Alignment', d.alignment || '–'), row('Languages', allLanguages().join(', ') || '–'),
          row('Equipment', d.equipment === 'A' ? 'Starting gear' : d.equipment === 'B' ? 'Gold' : '–'),
          ...[...at(7), ...at(9)].map(inline))),
    ];
  }

  const RENDER = [stepClass, stepFeatures, stepBackground, stepSpecies, stepAbilities, stepFeats, stepSkills, stepEquipment, stepSpells, stepDetails, stepReview];

  // ── Issues tray, Fix, J / K ──────────────────────────────────────────────
  let cursor = -1;
  function issueCard(iss, i) {
    return el('li', { class: `wz-issue ${iss.kind === 'stale' ? 'stale' : ''} ${i === cursor ? 'cur' : ''}` },
      el('span', { class: 'tag' }, iss.tag), el('strong', null, iss.title), el('span', null, iss.why),
      el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => { cursor = i; window.CC.closePop($('tray')); fix(iss); } }, iss.fix, el('span', { html: icon('arrow') }).firstChild));
  }
  function issuesList(all, { tray } = {}) {
    return [
      el('div', { class: 'wz-tray-head' }, el('h2', null, all.length ? `${plural(all.length, 'issue')} to fix` : 'Nothing to fix'),
        tray ? el('button', { type: 'button', class: 'cc-icon-btn', 'aria-label': 'Close issues', 'data-close': true, onclick: () => window.CC.closePop($('tray')), html: '<svg class="lt-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' }) : null),
      all.length ? el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, 'In build order. Fix takes you to the field.') : null,
      all.length ? el('ol', { class: 'wz-issues' }, all.map(issueCard))
        : el('p', { class: 'wz-none' }, el('span', { html: icon('check') }).firstChild, el('span', null, 'Every choice is made. Review it and save.')),
      el('p', { class: 'wz-keys' }, 'Keyboard: ', el('kbd', null, 'J'), ' next issue · ', el('kbd', null, 'K'), ' previous · the same list opens from the top bar on every step.'),
    ];
  }
  function fix(iss) {
    go(iss.step, { keepScroll: true });
    requestAnimationFrame(() => {
      const t = iss.target && document.querySelector(`[data-fix="${iss.target}"]`);
      const node = t || $('main');
      node.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      node.classList.remove('wz-flash'); void node.offsetWidth; node.classList.add('wz-flash');
      const f = node.matches('button, input, select, textarea') ? node : node.querySelector('input:not([disabled]), select, textarea, button:not([disabled])');
      if (f) f.focus({ preventScroll: true });
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !o) return;
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (k !== 'j' && k !== 'k') return;
    const all = issues();
    if (!all.length) return;
    e.preventDefault();
    cursor = k === 'j' ? (cursor + 1) % all.length : (cursor - 1 + all.length) % all.length;
    fix(all[cursor]);
    window.CC.toast(`Issue ${cursor + 1} of ${all.length}: ${all[cursor].title}`);
  });

  // ── Draft kept in this browser ───────────────────────────────────────────
  let keyName = null, savedAt = null, keepTimer = null;
  function keep() {
    if (!keyName) return;
    clearTimeout(keepTimer);
    keepTimer = setTimeout(() => {
      try { localStorage.setItem(keyName, JSON.stringify({ at: Date.now(), step, d })); savedAt = Date.now(); paintSaved(); } catch { /* storage full or off: nothing kept */ }
    }, 300);
  }
  function paintSaved() {
    if (!savedAt) { $('saved-at').textContent = ''; return; }
    const s = Math.round((Date.now() - savedAt) / 1000);
    $('saved-at').textContent = `Draft kept ${s < 5 ? 'just now' : s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`}`;
  }
  setInterval(paintSaved, 10000);

  // ── Drawing ──────────────────────────────────────────────────────────────
  function go(i, { keepScroll } = {}) {
    while (i > 0 && i < STEPS.length - 1 && skip(i)) i += i > step ? 1 : -1;
    const changed = i !== step;
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    if (changed) { view.q = ''; view.filter = 'all'; view.looking = null; }
    toggleRail(false);
    if (step === 10) checkOnServer();
    const draw = () => { render(); if (!keepScroll) { $('main').focus({ preventScroll: true }); window.scrollTo({ top: 0 }); } };
    if (changed && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(draw); else draw();
  }
  async function checkOnServer() {
    try {
      const out = await api('POST', '/api/build/check', { draft: clean(d) });
      const was = serverErrors.join('|');
      serverErrors = out.errors || [];
      if (serverErrors.join('|') !== was) render();
    } catch { /* the save checks again */ }
  }
  const clean = (x) => { const c = JSON.parse(JSON.stringify(x)); delete c.changedFrom; return c; };

  function paintChrome(all = issues()) {
    $('issues-n').textContent = String(all.length);
    $('issues-btn').classList.toggle('ok', !all.length);
    $('issues-label').textContent = all.length ? (phone() ? 'Issues' : 'Issues to fix') : (phone() ? 'Ready' : 'Ready to save');
    $('phone-step').textContent = `${charName()} · step ${step + 1} of ${STEPS.length}`;
    $('phone-title').textContent = step === 10 ? 'Review' : TITLES[step];
  }

  function render() {
    const all = issues();
    if (cursor >= all.length) cursor = -1;
    const infos = STEPS.map((_, i) => stepInfo(i, all));
    // Rail
    $('steps').replaceChildren(...STEPS.map((name, i) => {
      const inf = infos[i];
      const cur = i === step;
      const mark = inf.state === 'done' ? '✓' : inf.state === 'needs' ? '!' : inf.state === 'stale' ? '↻' : inf.state === 'skipped' ? '–' : cur ? String(i + 1) : '·';
      return el('button', { type: 'button', class: 'wz-step', 'aria-current': cur ? 'step' : null, disabled: inf.state === 'skipped' ? true : null, onclick: () => go(i),
        'aria-label': `${name}: ${inf.state === 'needs' ? 'needs a choice' : inf.state === 'stale' ? 're-check' : inf.state}` },
      el('span', { class: `wz-dot ${cur ? 'cur' : inf.state}`, 'aria-hidden': 'true' }, cur ? String(i + 1) : mark),
      el('span', { class: 'wz-step-text' }, el('b', null, name), el('small', { class: inf.state === 'needs' || inf.state === 'stale' ? inf.state : null }, inf.hint)));
    }));
    const c = cls();
    $('live').replaceChildren(el('span', { class: 'cc-eyebrow' }, 'Live sheet'),
      el('div', { class: 'wz-live-grid' },
        el('span', null, el('strong', null, maxHp() ? String(maxHp()) : '–'), el('small', null, 'HP')),
        el('span', null, el('strong', null, speedOf() ? String(speedOf()) : '–'), el('small', null, 'Speed')),
        c && c.caster ? el('span', null, el('strong', null, spellDc() ? String(spellDc()) : '–'), el('small', null, 'Spell DC'))
          : el('span', null, el('strong', null, '+2'), el('small', null, 'Prof'))));
    // Phone progress: one segment per step, coloured by state; tapping it opens the step list.
    $('prog').replaceChildren(el('button', { type: 'button', class: 'wz-segs', style: 'all:unset;display:grid;grid-template-columns:repeat(11,minmax(0,1fr));gap:3px;cursor:pointer;padding:6px 0',
      'aria-label': `Steps: ${infos.filter((x) => x.state === 'done').length} done, ${infos.filter((x) => x.state === 'needs').length} need a choice, ${infos.filter((x) => x.state === 'stale').length} to re-check. Show all steps`,
      onclick: () => toggleRail(true) },
    infos.map((x, i) => el('span', { class: i === step ? 'cur' : x.state }))));
    // Main
    const k = kindOf(step);
    let next = step + 1; while (next < STEPS.length - 1 && skip(next)) next++;
    const head = el('div', { class: 'wz-head' },
      el('div', null, el('p', { class: 'cc-eyebrow cc-accent' }, step === 10 ? `Step 11 of 11 · Review` : `Step ${step + 1} of ${STEPS.length}`),
        el('h2', null, step === 10 ? `${charName().replace(/^./, (x) => x.toUpperCase())}${c ? `, ${c.name} 1` : ''}` : TITLES[step]),
        el('p', null, step === 10 ? [sp() && sp().name, bg() && bg().name].filter(Boolean).join(' · ') + (sp() || bg() ? ' · ' : '') + HINTS[10] : HINTS[step])),
      k ? searchBox(k) : null);
    const body = el('div', { class: 'wz-body' }, ...RENDER[step](all).filter(Boolean));
    const cmp = k ? view.compare[k].map((key) => listOf(k).find((x) => keyOf(x) === key)).filter(Boolean) : [];
    const bottom = step === 10
      ? el('div', { class: 'wz-bottom' },
        el('button', { type: 'button', class: 'lt-btn cc-btn-ghost', onclick: () => go(step - 1) }, 'Back'),
        el('span', { class: 'cc-sum', style: 'text-align:right' }, all.length ? `Fix ${plural(all.length, 'issue')} to save. Your draft is kept meanwhile.` : 'char-sheet does not change: send it from the character screen when you want it there.'),
        el('button', { type: 'button', class: 'lt-btn lt-btn-primary', disabled: all.length ? true : null, onclick: (e) => window.CC.busy(e.currentTarget, save) }, restart ? 'Back up and start over' : 'Save character'))
      : el('div', { class: 'wz-bottom' },
        step > 0 ? el('button', { type: 'button', class: 'lt-btn cc-btn-ghost', onclick: () => go(step - 1) }, 'Back') : null,
        el('span', { class: 'cc-sum' }, cmp.length ? ['Comparing ', el('strong', null, cmp.map((x) => x.name).join(', '))] : all.length ? `${plural(all.length, 'issue')} left in the whole build.` : 'Every choice is made.'),
        cmp.length >= 2 ? el('button', { type: 'button', class: 'lt-btn', onclick: () => compareDialog(k) }, `Compare ${cmp.length} side by side`) : null,
        el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => go(step + 1) }, `Next: ${STEPS[next]}`));
    const keepFocus = document.activeElement && document.activeElement.id === 'wz-q';
    $('main').replaceChildren(head, body, bottom);
    if (keepFocus) { const q = $('wz-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    // Aside: details of the option in view, the issues on Review, else the sheet so far.
    const aside = $('aside');
    if (k) aside.replaceChildren(...details(k, looking(k)));
    else if (step === 10) aside.replaceChildren(...issuesList(all));
    else aside.replaceChildren(...sheetSoFar(all));
    $('tray').replaceChildren(...issuesList(all, { tray: true }));
    paintChrome(all);
    keep();
  }
  // Phones: the step list slides in from the left over a scrim.
  function toggleRail(open) {
    $('rail').classList.toggle('open', open);
    let scrim = document.getElementById('wz-scrim');
    if (open && !scrim) {
      scrim = el('div', { id: 'wz-scrim', class: 'wz-scrim', onclick: () => toggleRail(false) });
      document.body.append(scrim);
    }
    if (!open && scrim) scrim.remove();
    if (open) { const f = $('rail').querySelector('[aria-current="step"]'); if (f) f.focus(); }
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('rail').classList.contains('open')) toggleRail(false); });
  function searchBox(k) {
    const i = el('input', { type: 'search', id: 'wz-q', value: view.q, placeholder: `Search ${k === 'class' ? 'classes' : k === 'background' ? 'backgrounds' : 'species'}`, 'aria-label': 'Search' });
    i.addEventListener('input', () => { view.q = i.value; render(); });
    return el('label', { class: 'cc-search' }, el('span', { html: icon('search') }).firstChild, i);
  }
  function sheetSoFar(all) {
    const c = cls(), b = bg(), s = sp();
    const who = (d.name || '').trim() ? `${d.name.trim()}’s` : 'your';
    return [
      el('h3', { class: 'cc-h-small' }, `On ${who} sheet so far`),
      el('ul', { class: 'wz-sheet' },
        el('li', null, el('span', null, 'Class'), el('strong', { class: 'plain' }, c ? `${c.name} 1` : '–')),
        el('li', null, el('span', null, 'Background'), el('strong', { class: 'plain' }, b ? b.name : '–')),
        el('li', null, el('span', null, 'Species'), el('strong', { class: 'plain' }, s ? s.name + (d.speciesVersion ? ` (${d.speciesVersion})` : '') : '–')),
        el('li', null, el('span', null, 'Max HP'), el('strong', null, maxHp() ? String(maxHp()) : '–')),
        spellDc() ? el('li', null, el('span', null, 'Spell save DC'), el('strong', null, String(spellDc()))) : null,
        el('li', null, el('span', null, 'Skills'), el('strong', { class: 'plain' }, allOwnedSkills().join(', ') || '–'))),
      hasScores() ? el('div', { class: 'wz-abil', style: 'grid-template-columns:repeat(3,minmax(0,1fr))' }, AB.map((a) => el('div', null, el('span', null, a.toUpperCase()), el('strong', { style: 'font-size:20px' }, String(scores()[a])), el('small', null, sg(mod(scores()[a])))))) : null,
      all.length ? el('p', { class: 'cc-note' }, `${plural(all.length, 'issue')} left. The Issues button lists them; J and K jump between them.`) : el('p', { class: 'cc-note ok' }, el('span', { html: icon('check') }).firstChild, el('span', null, 'Every choice is made.')),
    ].filter(Boolean);
  }

  async function save() {
    const c = cls(), b = bg(), s = sp();
    const sc = scores();
    const ok = await window.CC.confirmChanges({
      title: `Save ${charName()}?`,
      intro: 'Nothing has been saved yet. Check the character, then confirm.',
      sections: [
        { heading: 'New level 1 character', cols: ['Field', 'Before', 'After saving'], rows: [
          { label: 'Class', after: c ? c.name : '–' },
          pickedOptions().length ? { label: 'Feature choices', after: pickedOptions().map((x) => x.name).join(', ') } : null,
          { label: 'Background', after: b ? b.name : '–' },
          { label: 'Species', after: s ? s.name + (d.speciesVersion ? ` (${d.speciesVersion})` : '') : '–' },
          { label: 'Max HP', after: c ? String(maxHp()) : '–' },
          ...AB.map((a) => ({ label: ABN[a], after: sc[a] ? String(sc[a]) : '–' })),
          { label: 'Skills', after: allOwnedSkills().join(', ') || '–' },
          (d.expertise || []).length ? { label: 'Expertise', after: d.expertise.join(', ') } : null,
          allOwnedTools().length ? { label: 'Tools', after: allOwnedTools().join(', ') } : null,
          { label: 'Spells', after: [...d.spells.cantrips, ...d.spells.prepared].map((x) => x.name).join(', ') || '–' },
          featSpellNames().length ? { label: 'Feat spells', after: featSpellNames().join(', ') } : null,
        ] },
        restart ? { heading: 'Starting over', note: `The old character${oldName ? ` (${oldName}${oldLevel ? `, level ${oldLevel}` : ''})` : ''} is replaced in Character Creator by this new level 1 character. A full backup of it (Character Creator’s copy, the char-sheet sheet and its pictures) is saved first; the DM can restore it from Backups on the character screen.` } : null,
        { heading: 'char-sheet', note: restart ? 'Not changed yet. The next Send to char-sheet replaces the old character there: class, level, scores, max HP, skills, feats, features and spells become the new ones; items, coins, notes and pictures stay.' : 'Not changed. The character is saved in Character Creator only; Send to char-sheet on the character’s screen puts it there.' },
      ].filter(Boolean),
      safe: restart ? 'A full backup of the old character is made first. You can restore it from Backups.' : null,
      confirmText: restart ? 'Back up and start over' : 'Confirm and save',
    });
    if (!ok) { window.CC.toast('Not saved. Nothing was changed.'); return; }
    try {
      await api('PUT', `/api/characters/${encodeURIComponent(id)}/build`, { draft: clean(d), ...(restart ? { restart: true } : {}) });
      try { localStorage.removeItem(keyName); } catch { /* nothing kept */ }
      location.href = '/?saved=' + encodeURIComponent(`${charName()} saved in Character Creator. char-sheet does not have it yet: open it and press Send to char-sheet when you want it there.`);
    } catch (err) {
      showMsg($('msg'), err.code === 'BAD_DRAFT' && err.message ? `Not saved: ${err.message}` : err.message, 'err');
      if (err.errors) { serverErrors = err.errors; render(); }
    }
  }

  page({ active: 'characters', flow: true }).then(async (user) => {
    if (!user) return;
    if (!id) { showMsg($('msg'), 'No character chosen. Open the wizard from the Characters page.', 'err'); return; }
    window.CC.pop($('issues-btn'), $('tray'), { place: phone() ? 'sheet' : 'below-end' });
    try {
      const [opts, cur] = await Promise.all([api('GET', '/api/build/options'), api('GET', `/api/characters/${encodeURIComponent(id)}`)]);
      o = opts;
      oldName = (cur.character && cur.character.name) || cur.name || '';
      slotName = cur.name || oldName;
      oldLevel = cur.character && Array.isArray(cur.character.classes) ? cur.character.classes.reduce((n, k) => n + (Number(k.level) || 0), 0) || null : null;
      // Starting over begins from an empty draft (not the old build's choices).
      const saved = !restart && cur.character && cur.character.draft;
      d = saved ? JSON.parse(JSON.stringify(saved)) : {};
      // A draft kept in this browser (not saved yet) comes back where it was left.
      keyName = `cc-wizard:${user.campaignId || ''}:${id}${restart ? ':restart' : ''}`;
      let kept = null;
      try { kept = JSON.parse(localStorage.getItem(keyName) || 'null'); } catch { kept = null; }
      if (kept && kept.d && JSON.stringify(kept.d) !== JSON.stringify(d)) {
        const savedCopy = d;
        d = kept.d; step = Math.min(10, Number(kept.step) || 0); savedAt = kept.at;
        const msg = $('msg');
        showMsg(msg, `Your unsaved draft from ${new Date(kept.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} is back.`, 'ok');
        msg.append(' ', el('button', { type: 'button', class: 'lt-btn cc-btn-sm', onclick: () => {
          try { localStorage.removeItem(keyName); } catch { /* nothing kept */ }
          d = savedCopy; normalize(); step = 0; savedAt = null; showMsg(msg, ''); render();
        } }, saved ? 'Start from the saved build' : 'Start again'));
      }
      normalize();
      $('title').textContent = restart ? `Start ${oldName || 'this character'} over` : cur.character ? `Edit ${cur.character.name}` : `Building ${slotName || 'a character'}`;
      document.title = `${$('title').textContent} · Character Creator`;
      if (cur.sync && cur.sync.pulled.length) window.CC.toast(`Synced from char-sheet first: ${cur.sync.pulled.join(', ')}.`);
      if (restart && !$('msg').textContent) showMsg($('msg'), 'Building a new level 1 character for this slot. Nothing changes until you confirm at the end; then the old character is backed up and replaced.', '');
      else if (cur.character && !saved && !$('msg').textContent) showMsg($('msg'), 'This character came from char-sheet; building it again here starts from level 1.', '');
      if (cls() && cls().caster) loadSpells(cls().name);
      render();
      paintSaved();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  });
  function normalize() {
    const firstMethod = ['standardArray', 'pointBuy', 'rolled'].find((k) => o.settings.abilityMethods[k]);
    d.abilities = d.abilities || { method: firstMethod, base: {}, bonus: {} };
    if (!o.settings.abilityMethods[d.abilities.method]) d.abilities = { method: firstMethod, base: {}, bonus: {} };
    d.abilities.bonus = d.abilities.bonus || {};
    d.spells = d.spells || { cantrips: [], prepared: [] };
    d.skills = d.skills || [];
  }
})();
