// Written by Irmak Hakman — 2026-11-21 18:20
// Level up page: which class gains the level, hit points by the campaign rule, subclass, Ability Score Improvement
// or a feat (book or homemade), and new spells. The server checks and applies it.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const ABN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const id = new URLSearchParams(location.search).get('id');
  let data = null;
  let choice = { class: null, hpMethod: 'average', subclass: null, asi: { mode: 'asi', increases: {} }, spells: { cantrips: [], prepared: [] }, mcSkills: [], featSkills: [], expertise: [] };
  const spellCache = {};
  const spellLoading = {};   // requests in flight, so a redraw does not ask again
  const spellError = {};     // why a list could not be loaded
  const pickers = {};  // one spell picker per class (reused across redraws)
  let featUi = null;   // the chosen feat's tool / spell choices (featpicks.js)
  const same = (a, b) => a && b && a.name === b.name && a.source === b.source;
  const panel = (title, ...kids) => el('section', { class: 'lt-panel cc-card' }, el('h2', null, title), ...kids);
  const opt = (pressed, onclick, ...kids) => el('button', { type: 'button', class: 'cc-opt', 'aria-pressed': String(!!pressed), onclick }, ...kids);

  function current() { return data.options.find((o) => same(o, choice.class)); }

  // A class's spell list up to a level, loaded once; null while it loads (render() runs again when it arrives).
  function spellList(listClass, maxLevel) {
    const key = `${listClass}|${maxLevel}`;
    if (spellCache[key]) return spellCache[key];
    if (!spellLoading[key] && !spellError[key]) {
      spellLoading[key] = api('GET', `/api/build/spells?class=${encodeURIComponent(listClass)}&maxLevel=${maxLevel}`)
        .then((l) => { spellCache[key] = l; }).catch((err) => { spellError[key] = err.message; })
        .finally(() => { delete spellLoading[key]; render(); });
    }
    return null;
  }

  function render() {
    const ch = data.character;
    const o = current();
    $('lvl').textContent = String(data.newTotal);
    $('title').textContent = `Level up ${ch.name}`;
    $('sub').textContent = `Level ${data.total} → ${data.newTotal} · ${ch.classes.map((c) => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ''}`).join(' / ')}`;
    const parts = [];

    parts.push(panel('1. Which class gains the level?',
      el('div', { class: 'cc-pick', style: 'grid-template-columns:repeat(auto-fill,minmax(min(100%, calc(240px*var(--fs,1))), 1fr))' }, data.paths.map((p) => {
        const b = opt(same(p, choice.class), () => { if (!p.ok) return; choice = { ...choice, class: { name: p.name, source: p.source }, subclass: null, asi: { mode: 'asi', increases: {} }, spells: { cantrips: [], prepared: [] }, mcSkills: [], featSkills: [], expertise: [], fightingStyle: null, mastery: [], swap: {}, languages: {}, featMastery: [] }; for (const k in pickers) delete pickers[k]; render(); },
          el('strong', null, p.multiclass ? `${p.name} 1 (multiclass)` : `${p.name} ${p.newClassLevel}`),
          el('small', null, p.ok ? (p.multiclass ? 'Take level 1 of a new class.' : 'Keep going in your class.') : p.why));
        if (!p.ok) b.disabled = true;
        return b;
      })),
      data.settings.multiclass ? null : el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, 'Multiclassing is off in this campaign.')));

    if (o) {
      const method = data.settings.hpMethod === 'choose' ? choice.hpMethod : data.settings.hpMethod;
      const avgGain = Math.max(1, o.hp.average + o.hp.conMod);
      parts.push(panel('2. Hit points',
        data.settings.hpMethod === 'choose' ? el('div', { class: 'lu-chips' },
          el('button', { type: 'button', 'aria-pressed': String(choice.hpMethod === 'average'), onclick: () => { choice.hpMethod = 'average'; render(); } }, `Average (+${avgGain})`),
          el('button', { type: 'button', 'aria-pressed': String(choice.hpMethod === 'roll'), onclick: () => { choice.hpMethod = 'roll'; render(); } }, `Roll d${o.hp.faces}`)) : null,
        el('div', { class: 'lu-stats' },
          el('div', null, el('span', { class: 'cc-small cc-muted' }, 'Gain'), el('span', { class: 'lu-big' }, method === 'roll' ? `d${o.hp.faces}${o.hp.conMod ? (o.hp.conMod > 0 ? ' + ' : ' − ') + Math.abs(o.hp.conMod) : ''}` : `+${avgGain}`)),
          el('p', { class: 'cc-muted', style: 'margin:0;flex:1 1 280px' }, method === 'roll'
            ? `The server rolls the d${o.hp.faces} when you apply, then adds your Constitution modifier (${o.hp.conMod >= 0 ? '+' : ''}${o.hp.conMod}). Minimum 1.`
            : `Hit die d${o.hp.faces}: average ${o.hp.average}, plus Constitution modifier ${o.hp.conMod >= 0 ? '+' : ''}${o.hp.conMod}.`)),
        el('span', { class: 'cc-chip' }, `Campaign rule: ${({ average: 'average HP', roll: 'roll HP', choose: 'player chooses' })[data.settings.hpMethod]}. The DM can change it in campaign settings.`)));

      if (o.features.length) {
        parts.push(panel('New features', ...o.features.map((f) => el('div', { class: 'lu-feature' }, el('strong', null, f.name), f.text ? el('div', { class: 'cc-muted cc-small' }, f.text) : null))));
      }

      if (o.subclassChoice) {
        parts.push(panel(`Choose your ${o.subclassChoice.title}`, o.subclassChoice.options.length
          ? el('div', { class: 'cc-pick' }, o.subclassChoice.options.map((s) => opt(same(s, choice.subclass), () => {
            // A subclass can bring its own spells and expertise: those choices start fresh.
            choice.subclass = { name: s.name, source: s.source };
            choice.spells = { cantrips: [], prepared: [] };
            choice.expertise = [];
            for (const k in pickers) delete pickers[k];
            render();
          }, el('strong', null, s.name), el('small', null, s.source))))
          : el('p', { class: 'cc-muted' }, 'No subclasses in the allowed books.')));
        const picked = choice.subclass && o.bySubclass[`${choice.subclass.name}|${choice.subclass.source}`];
        if (picked && picked.features.length) {
          parts.push(panel(`${choice.subclass.name} features`, ...picked.features.map((f) => el('div', { class: 'lu-feature' }, el('strong', null, f.name), f.text ? el('div', { class: 'cc-muted cc-small' }, f.text) : null))));
        }
      }

      // Spells this level grants outright (domain, oath, patron… spells): always prepared, nothing to choose.
      const pickedSub = choice.subclass && o.bySubclass[`${choice.subclass.name}|${choice.subclass.source}`];
      const granted = [...(o.granted || []), ...((pickedSub && pickedSub.granted) || [])];
      if (granted.length) {
        parts.push(panel('Spells you gain (always prepared)', el('ul', { style: 'margin:0' }, granted.map((s) => el('li', null, `${s.name}${s.level !== null && s.level !== undefined ? ` (${s.level === 0 ? 'cantrip' : `level ${s.level}`})` : ''} · ${s.from}`)))));
      }

      // Skills: a multiclass skill, skills from the chosen feat, and expertise.
      const featPick = choice.asi && choice.asi.mode === 'feat' && choice.asi.feat ? o.featOptions.find((f) => same(f, choice.asi.feat)) : null;
      const featGrants = featPick && featPick.skills;
      const expRule = {
        count: ((o.expertise && o.expertise.count) || 0) + ((pickedSub && pickedSub.expertise && pickedSub.expertise.count) || 0) + ((featGrants && featGrants.expertise && featGrants.expertise.count) || 0),
        from: (pickedSub && pickedSub.expertise && pickedSub.expertise.from) || (o.expertise && o.expertise.from) || null,
      };
      const skillRows = [];
      const ALL = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'];
      const owned = new Set(o.proficientSkills || []);
      // Fewer skills left than the count: only those are chosen; none left: nothing to choose (never blocks).
      const chips = (key, rule, label, pool, tag) => {
        choice[key] = (choice[key] || []).filter((s) => pool.includes(s));
        const need = Math.min(rule.count, pool.length);
        if (!need) return el('div', { class: 'cc-field' }, label, el('span', { class: 'cc-muted cc-small' }, 'You already have every skill it could give; nothing to choose.'));
        choice[key] = choice[key].slice(0, need);
        return el('div', { class: 'cc-field' }, `${label}: ${choice[key].length} of ${need}`,
          el('div', { class: 'lu-chips' }, pool.map((s) => {
            const on = choice[key].includes(s);
            return el('button', { type: 'button', 'aria-pressed': String(on), disabled: !on && choice[key].length >= need ? true : null,
              onclick: () => { if (on) choice[key] = choice[key].filter((x) => x !== s); else choice[key].push(s); render(); } }, tag ? tag(s) : s);
          })));
      };
      if (!o.skillChoice) choice.mcSkills = [];
      if (!(featGrants && featGrants.skills)) choice.featSkills = [];
      const taken = () => new Set([...(choice.mcSkills || []), ...(choice.featSkills || [])]);
      if (o.skillChoice) skillRows.push(chips('mcSkills', o.skillChoice, `${o.skillChoice.label} skill`, (o.skillChoice.from || ALL).filter((s) => !owned.has(s) && !(choice.featSkills || []).includes(s))));
      if (featGrants && featGrants.skills) {
        const fs = featGrants.skills;
        const experts = new Set(o.expertSkills || []);
        const pool = (fs.from || ALL).filter((s) => !(choice.mcSkills || []).includes(s) && (!owned.has(s) || (fs.orExpertise && !experts.has(s))));
        skillRows.push(chips('featSkills', fs, `${featPick.name} skills${fs.orTools ? ' (tools: add them in char-sheet)' : ''}${fs.orExpertise ? ' (a skill you have already gives Expertise)' : ''}`, pool, (s) => (owned.has(s) ? `${s} (have it → Expertise)` : s)));
      }
      if (featGrants && featGrants.fixed && featGrants.fixed.length) {
        const gets = featGrants.fixed.filter((s) => !owned.has(s));
        skillRows.push(el('p', { style: 'margin:0' }, `${featPick.name} gives proficiency in ${gets.length ? gets.join(', ') : 'skills you already have (nothing new)'}.`));
      }
      if (!expRule.count) choice.expertise = [];
      if (expRule.count) {
        choice.expertise = (choice.expertise || []).slice(0, expRule.count);
        const viaFeat = new Set((choice.featSkills || []).filter((s) => owned.has(s)));   // owned skill picked through Keen Mind / Observant: already Expertise
        const fixedNew = (featGrants && featGrants.fixed) || [];
        const pool = [...owned, ...taken(), ...fixedNew].filter((s) => !(o.expertSkills || []).includes(s) && !viaFeat.has(s) && (!expRule.from || (featGrants && featGrants.expertise) || expRule.from.includes(s)));
        skillRows.push(chips('expertise', expRule, `Expertise (double proficiency)${expRule.from ? ` — one of ${expRule.from.join(', ')}` : ''}`, [...new Set(pool)].sort()));
      }
      if (skillRows.length) parts.push(panel('Skills', ...skillRows));
      else { choice.mcSkills = []; choice.featSkills = []; choice.expertise = []; }

      // Languages: a class feature of this level (Rogue 1, Druid 1, Ranger 2) and the chosen feat (Harper Agent…).
      const langGrants = [o.languages, featPick && featPick.grants && featPick.grants.languages].filter(Boolean);
      if (!choice.languages || typeof choice.languages !== 'object') choice.languages = {};
      for (const k of Object.keys(choice.languages)) if (!langGrants.some((g) => g.key === k)) delete choice.languages[k];
      if (langGrants.length) {
        const lp = window.CCLangPicks({ grants: langGrants, picks: choice.languages, list: data.languages || [], known: () => data.knownLanguages || [], onChange: render });
        const node = lp.el();
        if (node) parts.push(panel('Languages', node, el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, `You know: ${(data.knownLanguages || []).join(', ') || 'no languages from the books yet'}.`)));
      }

      // Fighting Style feat (Fighter 1, Paladin and Ranger 2).
      if (o.fightingStyle) {
        const picked = o.fightingStyle.options.find((f) => same(f, choice.fightingStyle));
        parts.push(panel('Fighting Style (choose one)',
          el('div', { class: 'lu-chips' }, o.fightingStyle.options.map((f) => el('button', {
            type: 'button', 'aria-pressed': String(same(f, choice.fightingStyle)),
            onclick: () => { choice.fightingStyle = { name: f.name, source: f.source }; render(); },
          }, f.name))),
          picked && picked.text ? el('p', { class: 'cc-muted cc-small', style: 'margin:0;white-space:pre-line' }, picked.text) : null));
      } else choice.fightingStyle = null;

      // Weapon Mastery: the new kinds of weapons this level gives.
      if (o.mastery) {
        choice.mastery = (choice.mastery || []).filter((m) => o.mastery.options.some((w) => same(w, m)));
        const names = choice.mastery.map((m) => m.name);
        parts.push(panel(`Weapon Mastery: choose ${o.mastery.count} more kind${o.mastery.count === 1 ? '' : 's'} of weapon (${names.length} of ${o.mastery.count})`,
          el('div', { class: 'lu-chips' }, o.mastery.options.map((w) => el('button', {
            type: 'button', 'aria-pressed': String(names.includes(w.name)),
            onclick: () => {
              const i = names.indexOf(w.name);
              if (i >= 0) choice.mastery.splice(i, 1); else if (choice.mastery.length < o.mastery.count) choice.mastery.push({ name: w.name, source: w.source });
              render();
            },
          }, `${w.name} (${w.mastery})`)))));
      } else choice.mastery = [];

      // Replacing one cantrip and one spell (optional, 2024: when you gain a level in the class).
      if (o.swap) {
        choice.swap = choice.swap || {};
        const list = spellList(o.swap.listClass, o.swap.maxLevel);
        const own = new Set([...(ch.spells.cantrips || []), ...(ch.spells.prepared || []), ...(ch.spells.known || []), ...(ch.spells.granted || [])].map((x) => x.name));
        const row = (kind, label, mine, test) => {
          const cur = choice.swap[kind] || {};
          const outSel = el('select', { 'aria-label': `${label} to give up` }, el('option', { value: '' }, `Keep all my ${label}s`),
            ...mine.map((x) => el('option', { value: x.name, selected: cur.out === x.name ? true : null }, x.name)));
          outSel.addEventListener('change', () => { choice.swap[kind] = outSel.value ? { out: outSel.value, in: null } : null; render(); });
          const candidates = (list || []).filter((x) => test(x.level) && !own.has(x.name));
          const inSel = el('select', { 'aria-label': `New ${label}`, disabled: cur.out ? null : true }, el('option', { value: '' }, list ? `Choose the new ${label}` : 'Loading…'),
            ...candidates.map((x) => el('option', { value: `${x.name}|${x.source}`, selected: cur.in && cur.in.name === x.name && cur.in.source === x.source ? true : null }, `${x.name}${x.level ? ` (level ${x.level})` : ''}`)));
          inSel.addEventListener('change', () => { const [name, source] = inSel.value.split('|'); choice.swap[kind] = { out: cur.out, in: inSel.value ? { name, source } : null }; checkSoon(); });
          return mine.length ? el('div', { class: 'cc-form-grid' }, el('label', { class: 'cc-field' }, `Replace a ${label}`, outSel), el('label', { class: 'cc-field' }, 'with', inSel)) : null;
        };
        parts.push(panel('Replace a spell (optional)',
          el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, `When you gain a level you can swap one cantrip and one spell for others from the ${o.swap.listClass} list.`),
          row('cantrip', 'cantrip', o.swap.cantrips, (l) => l === 0),
          row('spell', 'spell', o.swap.spells, (l) => l >= 1 && l <= o.swap.maxLevel)));
      } else choice.swap = {};

      if (o.asi || o.boon) {
        const featMode = o.boon || choice.asi.mode === 'feat';
        const items = [];
        if (o.asi) {
          items.push(el('div', { class: 'cc-pick', style: 'grid-template-columns:repeat(auto-fill,minmax(min(100%, calc(240px*var(--fs,1))), 1fr))' },
            opt(!featMode, () => { choice.asi = { mode: 'asi', increases: {} }; render(); }, el('strong', null, 'Ability Score Improvement'), el('small', null, '+2 to one score, or +1 to two. Max 20.')),
            data.settings.feats ? opt(featMode, () => { choice.asi = { mode: 'feat', feat: null }; render(); }, el('strong', null, 'Another feat'), el('small', null, 'A general feat you qualify for, from the books or your DM.'))
              : el('p', { class: 'cc-muted cc-small' }, 'Feats instead of the improvement are off in this campaign.')));
        }
        if (!featMode) {
          const inc = choice.asi.increases;
          const used = AB.reduce((n, a) => n + (inc[a] || 0), 0);
          items.push(el('div', { class: 'lu-chips' }, AB.map((a) => {
            const score = data.character.abilities.scores[a];
            return el('button', { type: 'button', 'aria-pressed': String(!!inc[a]), disabled: score >= 20 && !inc[a] ? true : null,
              onclick: () => {
                const v = inc[a] || 0;
                if (v === 0 && used < 2 && score + 1 <= 20) inc[a] = 1;
                else if (v === 1 && used === 1 && score + 2 <= 20) inc[a] = 2;
                else delete inc[a];
                render();
              } }, `${ABN[a]} ${score}${inc[a] ? ` → ${score + inc[a]}` : ''}`);
          })), el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, `Click a score for +1, again for +2. Points used: ${used} of 2.`));
        } else {
          const sel = el('select', null, el('option', { value: '' }, 'Choose a feat'),
            el('optgroup', { label: 'From allowed books' }, ...o.featOptions.filter((f) => !f.homemade).map((f) => el('option', { value: `${f.name}|${f.source}`, selected: choice.asi.feat && same(f, choice.asi.feat) ? true : null }, `${f.name}${f.prerequisite ? ` (${f.prerequisite})` : ''}`))),
            el('optgroup', { label: 'Homemade by your DM' }, ...o.featOptions.filter((f) => f.homemade).map((f) => el('option', { value: `${f.name}|${f.source}`, selected: choice.asi.feat && same(f, choice.asi.feat) ? true : null }, `${f.name}${f.prerequisite ? ` (${f.prerequisite})` : ''}`))));
          sel.addEventListener('change', () => { const [name, source] = sel.value.split('|'); choice.asi = { mode: 'feat', feat: sel.value ? { name, source } : null, featAbility: null }; choice.languages = {}; choice.featMastery = []; render(); });
          items.push(el('label', { class: 'cc-field', style: 'max-width:480px' }, o.boon ? 'Epic Boon' : 'Feat', sel));
          // The feat's own ability increase (most 2024 feats give +1): fixed, or chosen here.
          const picked = choice.asi.feat && o.featOptions.find((f) => same(f, choice.asi.feat));
          if (picked) items.push(window.CCFeatPicks.describe(picked));
          items.push(window.CCFeatPicks.browse(o.featOptions, choice.asi.feat, (f) => { choice.asi = { mode: 'feat', feat: { name: f.name, source: f.source }, featAbility: null }; choice.languages = {}; choice.featMastery = []; render(); }, o.boon ? 'Epic Boons' : 'feats'));
          const ab = picked && picked.ability;
          if (ab && ab.fixed) {
            items.push(el('p', { style: 'margin:0' }, `${picked.name} raises ${Object.entries(ab.fixed).map(([k, v]) => `${ABN[k]} by ${v} (${data.character.abilities.scores[k]} → ${data.character.abilities.scores[k] + v})`).join(', ')}.`));
          } else if (ab && ab.choose) {
            items.push(el('div', { class: 'cc-field' }, `${picked.name}: choose the ability that goes up by ${ab.amount} (max ${ab.max})`,
              el('div', { class: 'lu-chips' }, ab.choose.map((k) => {
                const score = data.character.abilities.scores[k];
                return el('button', { type: 'button', 'aria-pressed': String(choice.asi.featAbility === k), disabled: score + ab.amount > ab.max ? true : null,
                  onclick: () => { choice.asi.featAbility = k; render(); } }, `${ABN[k]} ${score}${choice.asi.featAbility === k ? ` → ${score + ab.amount}` : ''}`);
              }))));
          } else if (picked) {
            items.push(el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, `${picked.name} does not raise an ability score.`));
          }
          // Armor and weapon training, fixed Expertise (Boon of Terror) and Weapon Master's weapon.
          if (picked && picked.training) {
            const t = picked.training;
            items.push(el('p', { style: 'margin:0' }, `${picked.name} gives ${[...t.armor.map((a) => (a === 'shield' ? 'Shield training' : `${a} armor training`)), ...t.weapons.map((w) => `${w} weapon proficiency`)].join(', ')}.`));
          }
          if (picked && picked.skills && picked.skills.expertiseFixed && picked.skills.expertiseFixed.length) {
            items.push(el('p', { style: 'margin:0' }, `${picked.name} gives proficiency and Expertise in ${picked.skills.expertiseFixed.join(', ')}.`));
          }
          if (picked && picked.grants && picked.grants.mastery) {
            const pool = (o.featMastery || []).filter((w) => !(choice.mastery || []).some((m) => m.name === w.name));
            choice.featMastery = (choice.featMastery || []).filter((m) => pool.some((w) => w.name === m.name)).slice(0, 1);
            items.push(el('div', { class: 'cc-field' }, `${picked.name}: choose a kind of weapon you are proficient with for its mastery (${choice.featMastery.length} of 1)`,
              pool.length ? el('div', { class: 'lu-chips' }, pool.map((w) => el('button', {
                type: 'button', 'aria-pressed': String(choice.featMastery.some((m) => m.name === w.name)),
                onclick: () => { choice.featMastery = choice.featMastery.some((m) => m.name === w.name) ? [] : [{ name: w.name, source: w.source }]; render(); },
              }, `${w.name} (${w.mastery})`))) : el('span', { class: 'cc-muted cc-small' }, 'You have the mastery of every weapon you are proficient with; nothing to choose.')));
          } else choice.featMastery = [];
          // Tools and spells the feat gives (Chef: Cook's Utensils; Fey-Touched: Misty Step plus a chosen spell…).
          const g0 = picked && picked.grants;
          if (g0 && (g0.tools.fixed.length || g0.tools.choose || g0.skillsOrTools || g0.spells)) {
            const key = `${picked.name}|${picked.source}`;
            if (!featUi || featUi.key !== key || featUi.picks !== choice.featPicks) {
              choice.featPicks = {};
              featUi = { key, picks: choice.featPicks, ui: window.CCFeatPicks({
                title: `${picked.name} also gives`, grants: picked.grants, picks: choice.featPicks, tools: data.tools,
                allSkills: ALL, onChange: render,
                owned: () => ({ skills: [...(current() || o).proficientSkills || []], tools: data.ownedTools || [] }),
              }) };
            }
            items.push(featUi.ui.el());
          } else { featUi = null; choice.featPicks = {}; }
        }
        parts.push(panel(o.boon ? 'Epic Boon' : 'Ability Score Improvement or a feat', ...items));
      }

      // Spells: the class's own casting, or the chosen/owned subclass's (Eldritch Knight, Arcane Trickster: Wizard list).
      const sp = !o.spells.caster && pickedSub ? pickedSub.spells : o.spells;
      if (sp.caster && (sp.cantrips || sp.prepared)) {
        const cacheKey = `${sp.listClass}|${sp.maxLevel}`;
        const list = spellCache[cacheKey];
        const title = sp.fromSubclass ? `New spells (${sp.fromSubclass}: ${sp.listClass} list)` : 'New spells';
        if (!list) {
          // Loaded once (not again on every redraw); a failure shows its reason and a Try again button.
          if (spellError[cacheKey]) {
            parts.push(panel(title, el('p', { class: 'cc-msg err', style: 'margin:0' }, `The spell list could not be loaded: ${spellError[cacheKey]}`),
              el('button', { type: 'button', class: 'lt-btn', onclick: () => { delete spellError[cacheKey]; render(); } }, 'Try again')));
          } else {
            if (!spellLoading[cacheKey]) {
              spellLoading[cacheKey] = api('GET', `/api/build/spells?class=${encodeURIComponent(sp.listClass)}&maxLevel=${sp.maxLevel}`)
                .then((l) => { spellCache[cacheKey] = l; })
                .catch((err) => { spellError[cacheKey] = err.message; })
                .finally(() => { delete spellLoading[cacheKey]; render(); });
            }
            parts.push(panel(title, el('p', { class: 'cc-muted' }, 'Loading spells…')));
          }
        } else {
          // The picker keeps its own DOM (search focus, open details), so it is made once per spell setup and reused.
          const pkKey = `${o.name}|${cacheKey}|${sp.cantrips}|${sp.prepared}`;
          if (!pickers[pkKey]) {
            const have = new Set([...(data.character.spells.cantrips || []), ...(data.character.spells.prepared || []), ...(data.character.spells.known || []), ...(data.character.spells.granted || []), ...granted].map((s) => `${s.name}|${s.source}`));
            const groups = [
              sp.cantrips ? { key: 'cantrips', label: 'New cantrips', max: sp.cantrips, test: (s) => s.level === 0 } : null,
              sp.prepared ? { key: 'prepared', label: `New spells (up to level ${sp.maxLevel})`, max: sp.prepared, test: (s) => s.level >= 1 } : null,
            ].filter(Boolean);
            pickers[pkKey] = window.CCSpellPicker({
              spells: list.filter((s) => !have.has(`${s.name}|${s.source}`) && groups.some((g) => g.test(s))),
              groups, chosen: choice.spells, onChange: () => checkSoon(),
            });
          }
          parts.push(panel(title, pickers[pkKey].el));
        }
      }
    }

    // The bar at the bottom of the screen: the result so far, what is still to choose, and Apply.
    const hpText = !o ? '' : (data.settings.hpMethod === 'choose' ? choice.hpMethod : data.settings.hpMethod) === 'roll'
      ? `HP rolled (d${o.hp.faces})` : `+${Math.max(1, o.hp.average + o.hp.conMod)} HP`;
    parts.push(el('div', { class: 'cc-sticky', id: 'lu-bar' },
      el('div', { class: 'cc-sum' },
        el('strong', null, o ? `Level ${data.newTotal} · ${o.name} ${o.newClassLevel || ''} · ${hpText}`.replace(/ {2}/g, ' ') : `Level ${data.newTotal}`),
        el('span', { id: 'lu-left', 'aria-live': 'polite' }, o ? 'Checking your choices…' : 'Choose the class that gains the level.')),
      el('button', { type: 'button', id: 'lu-apply', class: 'lt-btn lt-btn-primary', disabled: true, onclick: apply }, 'Apply level up'),
      el('span', { class: 'cc-small cc-muted', style: 'flex-basis:100%' }, 'Changes Character Creator only; Send puts it in char-sheet.')));
    $('body').replaceChildren(...parts.filter(Boolean));
    if (o) checkSoon();
  }

  // Asks the server (preview: nothing is saved) whether the choices are complete, and shows what is missing.
  let checkTimer = null;
  let checkSeq = 0;
  function checkSoon() {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(async () => {
      const seq = ++checkSeq;
      const left = $('lu-left');
      const btn = $('lu-apply');
      if (!left || !btn) return;
      try {
        await api('POST', `/api/characters/${encodeURIComponent(id)}/levelup`, { ...choice, preview: true, from: data.character.derived.level });
        if (seq !== checkSeq || !left.isConnected) return;
        left.replaceChildren('Ready to apply.');
        btn.disabled = applying;
      } catch (err) {
        if (seq !== checkSeq || !left.isConnected) return;
        const errors = Array.isArray(err.errors) && err.errors.length ? err.errors : null;
        if (!errors) { left.replaceChildren(''); btn.disabled = applying; return; }   // not a choice problem: Apply says why
        left.replaceChildren(el('button', { type: 'button', onclick: () => showMsg($('msg'), errors.join(' '), 'err') },
          `${errors.length} to choose: ${errors[0]}`));
        btn.disabled = true;
      }
    }, 250);
  }

  let applying = false;
  async function apply(e) {
    // One level up per tap: the button is off while it works, and the server refuses a level it no longer sees.
    if (applying) return;
    applying = true;
    const btn = e && e.currentTarget;
    if (btn) btn.disabled = true;
    const from = data.character.derived.level;
    showMsg($('msg'), 'Working out the changes…');
    try {
      // First the preview (nothing saved), shown in a separate window; only "Confirm" applies it.
      const pv = await api('POST', `/api/characters/${encodeURIComponent(id)}/levelup`, { ...choice, preview: true, from });
      showMsg($('msg'), '');
      const ok = await window.CC.confirmChanges({
        title: `Level up ${data.character.name}?`,
        intro: 'Nothing has been changed yet. Check the changes, then confirm.',
        sections: [{ heading: 'In Character Creator', rows: pv.changes },
          { heading: 'char-sheet', note: 'Not changed. Send to char-sheet on the character’s View screen adds the level up there when you want it.' }],
        confirmText: 'Confirm level up',
      });
      if (!ok) { showMsg($('msg'), 'Level up cancelled. Nothing was changed.', ''); applying = false; if (btn && btn.isConnected) btn.disabled = false; return; }
      showMsg($('msg'), 'Applying…');
      const out = await api('POST', `/api/characters/${encodeURIComponent(id)}/levelup`, { ...choice, from });
      applying = false;
      location.href = `/?saved=${encodeURIComponent(`${out.character.name} is now level ${out.character.derived.level}${out.rolled ? ` (rolled ${out.rolled}, +${out.gain} HP)` : ''} in Character Creator. Not sent to char-sheet yet: open View to send it.`)}${out.undo ? `&undo=${encodeURIComponent(id)}` : ''}`;
      return;
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
    applying = false;
    if (btn && btn.isConnected) btn.disabled = false;
  }

  // ── A character downloaded from char-sheet: confirm what was matched, once ──
  async function adopt() {
    const out = await api('GET', `/api/characters/${encodeURIComponent(id)}/adopt`);
    const p = out.proposal;
    $('title').textContent = `Confirm ${out.name}`;
    $('sub').textContent = `Level ${out.level} · from char-sheet. Check what was matched to the imported books, then level up as usual.`;
    $('lvl').textContent = String(out.level);
    const pick = p.classes.map((c) => ({ ...(c.match || { name: '', source: '' }), level: c.level, subclass: c.subclass }));
    const scores = { ...p.scores };
    let hpMax = p.hpMax;
    let speciesVersion = p.species.version || '';
    let speed = p.species.speed;
    // Languages: the sheet's, matched to the books (what no book has stays as written unless removed).
    const langs = p.languages ? [...p.languages.known, ...p.languages.unknown] : null;
    const key = (x) => (x && x.name ? `${x.name}|${x.source}` : '');

    function draw() {
      const rows = p.classes.map((c, i) => {
        const cls = el('select', null, el('option', { value: '' }, `Choose (sheet says "${c.sheetName}")`),
          ...c.options.map((o) => el('option', { value: key(o), selected: key(o) === key(pick[i]) ? true : null }, `${o.name} (${o.source})`)));
        cls.addEventListener('change', () => {
          const [name, source] = cls.value.split('|');
          pick[i] = { name, source, level: pick[i].level, subclass: null };
          p.classes[i].subclassOptions = p.subclassesByClass[cls.value] || [];
          draw();
        });
        const lvl = el('input', { type: 'number', min: '1', max: '20', value: String(pick[i].level) });
        lvl.addEventListener('change', () => { pick[i].level = Number(lvl.value) || 1; });
        const sub = el('select', null, el('option', { value: '' }, c.subclassSheet ? `None matched (sheet says "${c.subclassSheet}")` : 'No subclass yet'),
          ...c.subclassOptions.map((o) => el('option', { value: key(o), selected: key(o) === key(pick[i].subclass) ? true : null }, `${o.name} (${o.source})`)));
        sub.addEventListener('change', () => { const o = c.subclassOptions.find((x) => key(x) === sub.value); pick[i].subclass = o || null; });
        return el('div', { class: 'cc-form-grid' },
          el('label', { class: 'cc-field' }, 'Class', cls), el('label', { class: 'cc-field' }, 'Class level', lvl), el('label', { class: 'cc-field' }, 'Subclass', sub));
      });
      const abil = el('div', { class: 'cc-form-grid', style: 'grid-template-columns:repeat(auto-fill,minmax(min(100%, calc(120px*var(--fs,1))), 1fr))' }, AB.map((a) => {
        const i = el('input', { type: 'number', min: '1', max: '30', value: String(scores[a]) });
        i.addEventListener('change', () => { scores[a] = Number(i.value) || 10; });
        return el('label', { class: 'cc-field' }, ABN[a], i);
      }));
      const hp = el('input', { type: 'number', min: '1', value: String(hpMax) });
      hp.addEventListener('change', () => { hpMax = Number(hp.value) || 1; });

      // Species: the lineage (the sheet's preselected) and the walking speed. Choosing another lineage moves a speed
      // that was the old lineage's (or the species' base) to the new one's.
      const sp = p.species;
      const speedOf = (v) => (v && sp.speeds[v]) || sp.baseSpeed;
      const spd = el('input', { type: 'number', min: '0', max: '200', step: '5', value: String(speed) });
      spd.addEventListener('change', () => { speed = Number(spd.value); });
      const lin = sp.versions.length ? el('select', null,
        el('option', { value: '' }, 'Choose the lineage'),
        ...sp.versions.map((v) => el('option', { value: v, selected: v === speciesVersion ? true : null }, `${v}${sp.speeds[v] && sp.speeds[v] !== sp.baseSpeed ? ` (speed ${sp.speeds[v]} ft)` : ''}`))) : null;
      if (lin) lin.addEventListener('change', () => {
        if (Number(speed) === speedOf(speciesVersion)) speed = speedOf(lin.value);
        speciesVersion = lin.value;
        draw();
      });
      const speciesPanel = sp.match ? panel('Species',
        el('p', { class: 'cc-muted', style: 'margin:0' }, `The sheet says "${sp.sheet}".`),
        el('div', { class: 'cc-form-grid' },
          lin ? el('label', { class: 'cc-field' }, `${sp.match.name} lineage`, lin) : null,
          el('label', { class: 'cc-field' }, 'Speed (ft)', spd))) : null;

      const langPanel = langs ? panel('Languages',
        el('p', { class: 'cc-muted', style: 'margin:0' }, p.languages.sheet ? `The sheet says "${p.languages.sheet}".` : 'The sheet lists no languages.'),
        p.languages.unknown.length ? el('p', { class: 'cc-small', style: 'margin:0' }, `Not in the imported books: ${p.languages.unknown.join(', ')}. They stay as written unless you remove them.`) : null,
        window.CCLangPicks.edit({ list: p.languages.options, chosen: langs, unknown: p.languages.unknown, onChange: draw })) : null;

      // Sheet value → what it matched, one row each.
      const status = (ok, text) => el('span', { class: 'cc-chip ' + (ok === true ? 'ok' : ok === false ? 'gold' : '') }, text);
      const row = (label, sheetVal, matchNode) => el('tr', null,
        el('td', { style: 'font-weight:600;white-space:nowrap' }, label),
        el('td', { class: 'cc-muted' }, sheetVal || '–'),
        el('td', null, matchNode));
      const table = (headRows) => el('div', { style: 'overflow-x:auto;border:1px solid var(--rule);border-radius:var(--r-md)' },
        el('table', { class: 'wz-table', style: 'width:100%;border-collapse:collapse;min-width:560px' },
          el('thead', null, el('tr', null, ...['', 'On the sheet', 'In Character Creator'].map((h) => el('th', { style: 'text-align:left;padding:var(--s2) var(--s3);color:var(--ash);font-size:var(--t-sm)' }, h)))),
          el('tbody', null, headRows)));
      const m = (x) => (x ? status(true, `${x.name} (${x.source})`) : status(false, 'not found'));

      const sheetRows = [
        row('Name', p.sheet.name, el('span', null, p.sheet.name)),
        row('Class', p.sheet.classText, el('span', null, p.classes.map((c) => (c.match ? `${c.match.name} (${c.match.source})` : 'choose above')).join(' / '))),
        row('Level', String(p.sheet.level), el('span', null, String(p.classes.reduce((n, c) => n + c.level, 0)))),
        row('Subclass', p.sheet.subclass, el('span', null, p.classes.map((c) => (c.subclass ? `${c.subclass.name} (${c.subclass.source})` : '–')).join(' / '))),
        row('Species', p.species.sheet, p.species.match ? status(!!(speciesVersion || !p.species.versions.length), `${p.species.match.name}${speciesVersion ? ` (${speciesVersion})` : p.species.versions.length ? ': choose the lineage above' : ''} (${p.species.match.source})`) : m(null)),
        row('Background', p.background.sheet, p.background.sheet ? m(p.background.match) : el('span', null, '–')),
        row('Max HP', String(p.hpMax), el('span', null, 'as entered above')),
        row('Skills', p.sheet.skills.join(', '), el('span', null, p.sheet.expertise.length ? `Expertise: ${p.sheet.expertise.join(', ')}` : 'kept as on the sheet')),
        row('Saves', p.sheet.saves.map((s) => s.toUpperCase()).join(', '), el('span', null, 'kept as on the sheet')),
      ];
      const featRows = p.feats.map((f) => row('Feat', f.description ? el('span', null, el('strong', { style: 'color:var(--bone)' }, f.line), el('div', { class: 'cc-small', style: 'white-space:pre-line' }, f.description.length > 300 ? f.description.slice(0, 300) + '…' : f.description)) : f.line,
        f.notAName ? status(null, 'looks like description: kept on the sheet as text')
          : f.match ? el('span', null, status(true, `${f.match.name} (${f.match.source})`), f.match.text ? el('div', { class: 'cc-muted cc-small' }, f.match.text) : null)
            : status(false, `"${f.name}" not found`)));
      const spellRows = p.spells.list.map((s) => row('Spell', `${s.name} (${s.state})`, s.match ? status(true, `${s.match.name} (${s.match.source}, level ${s.match.level})`) : status(false, 'not found: stays on the sheet as it is')));

      // Not-found feats and background: added to Homemade only when ticked, under a name that can be corrected.
      const missing = [
        ...p.feats.filter((f) => !f.notAName && !f.match).map((f) => ({ kind: 'feat', line: f.line, name: f.name, description: f.description || '' })),
        ...(p.background.sheet && !p.background.match ? [{ kind: 'background', line: p.background.sheet, name: p.background.sheet }] : []),
      ];
      const missingRows = missing.map((x) => {
        const k = `${x.kind}|${x.line}`;
        if (!(k in addChoice)) addChoice[k] = { on: false, name: x.name };
        const c = addChoice[k];
        const cb = el('input', { type: 'checkbox', checked: c.on ? true : null, style: 'width:20px;height:20px;accent-color:var(--arc)' });
        cb.addEventListener('change', () => { c.on = cb.checked; });
        const nm = el('input', { type: 'text', value: c.name, maxlength: '100', style: 'flex:1 1 220px', 'aria-label': 'Name to add' });
        nm.addEventListener('input', () => { c.name = nm.value; });
        return el('label', { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:var(--s2);padding:var(--s2) 0;border-top:1px solid var(--rule)' },
          cb, el('span', { style: 'min-width:110px;font-weight:600' }, x.kind === 'feat' ? 'Homemade feat' : 'Homemade background'), nm,
          el('span', { class: 'cc-muted cc-small', style: 'flex:1 1 100%;white-space:pre-line' }, x.description ? `From the sheet: "${x.line}". Its explanation goes into the draft's Benefits: ${x.description.length > 200 ? x.description.slice(0, 200) + '…' : x.description}` : `From the sheet: "${x.line}"`));
      });

      $('body').replaceChildren(
        panel('Classes', ...rows),
        speciesPanel,
        langPanel,
        panel('Ability scores and hit points', abil, el('label', { class: 'cc-field', style: 'max-width:200px' }, 'Max HP', hp)),
        panel('What the sheet says, and what it matched', table([...sheetRows, ...featRows, ...spellRows]),
          el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, 'Nothing on the char-sheet sheet changes here. Send to char-sheet (on the character’s View screen) later makes the sheet the same as Character Creator; char-sheet’s own things (current HP, items, coins, notes, pictures) stay.')),
        missing.length ? panel('Not in the imported books',
          el('p', { style: 'margin:0' }, 'Tick the ones to add to Homemade as hidden drafts (you fill in their details on the Homemade page). Unticked ones are not added; they stay on the sheet as they are.'),
          ...missingRows) : null,
        el('div', { class: 'cc-actions', style: 'justify-content:flex-end' },
          el('a', { class: 'lt-btn', href: '/' }, 'Cancel'),
          el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: confirmIt }, 'Confirm and continue to level up')));
    }
    const addChoice = {};

    async function confirmIt() {
      showMsg($('msg'), 'Saving…');
      const ticked = Object.entries(addChoice).filter(([, c]) => c.on && c.name.trim());
      const addHomebrew = {
        feats: ticked.filter(([k]) => k.startsWith('feat|')).map(([k, c]) => ({ line: k.slice(5), name: c.name.trim() })),
        background: (ticked.find(([k]) => k.startsWith('background|')) || [null, null])[1] ? { name: ticked.find(([k]) => k.startsWith('background|'))[1].name.trim() } : null,
      };
      if (ticked.length && !confirm(`Add to Homemade as hidden drafts: ${ticked.map(([, c]) => c.name.trim()).join(', ')}?`)) { showMsg($('msg'), ''); return; }
      try {
        const res = await api('POST', `/api/characters/${encodeURIComponent(id)}/adopt`, { classes: pick, scores, hpMax, addHomebrew, speciesVersion, speed, ...(langs ? { languages: langs } : {}) });
        const made = [...res.created.feats, ...res.created.backgrounds];
        showMsg($('msg'), made.length ? `Confirmed. Added to Homemade as drafts: ${made.join(', ')}.` : 'Confirmed.', 'ok');
        await load();
      } catch (err) {
        showMsg($('msg'), err.message, 'err');
      }
    }
    draw();
  }

  async function load() {
    try {
      data = await api('GET', `/api/characters/${encodeURIComponent(id)}/levelup`);
    } catch (err) {
      if (err.code === 'NEEDS_ADOPT') { showMsg($('msg'), /char-sheet shows/.test(err.message) ? `Synced from char-sheet first: ${err.message}` : ''); return adopt().catch((e) => showMsg($('msg'), e.message, 'err')); }
      throw err;
    }
    if (data.maxed) { showMsg($('msg'), 'This character is level 20.', ''); return; }
    if (data.sync && data.sync.pulled.length) showMsg($('msg'), `Synced from char-sheet first: ${data.sync.pulled.join(', ')}.`, 'ok');
    else if (data.sync && data.sync.conflict) showMsg($('msg'), 'char-sheet changed since the last sync and this character has changes not sent yet: nothing was overwritten. Send to char-sheet writes Character Creator’s values (you see every change first).', '');
    const own = data.paths.find((p) => !p.multiclass && p.ok);
    if (own) choice.class = { name: own.name, source: own.source };
    render();
  }

  page({ active: 'characters' }).then(async (user) => {
    if (!user) return;
    if (!id) { showMsg($('msg'), 'No character chosen.', 'err'); return; }
    try { await load(); } catch (err) { showMsg($('msg'), err.message, 'err'); }
  });
})();
