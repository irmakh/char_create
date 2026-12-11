// Written by Irmak Hakman — 2026-12-11 16:50
// Choices a feat (or a background) asks for beyond ability scores: tools (Crafter, Musician, a background's
// "one Gaming Set"), "skills or tools" (Skilled) and spells (Magic Initiate: spell list, spellcasting ability, two
// cantrips and a level 1 spell). Used by the creation wizard and by level up; the server checks the same picks.
//
// CCFeatPicks({ title, grants, picks, tools: { artisan, instrument, gaming, other }, allSkills, owned: () => ({ skills, tools }),
//   onChange }) → { el(): Element }   (picks is changed in place: { tools, skills, option, ability, spells: { key: [...] } })

(function () {
  const { api, el } = window.CC;
  const ABN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const spellCache = {};   // filter text → spell cards

  window.CCFeatPicks = function create({ title, grants, picks, tools, allSkills, owned, onChange }) {
    let picker = null;     // { option, ui }
    const allTools = () => [...tools.artisan, ...tools.instrument, ...tools.gaming, ...tools.other];
    const lower = (l) => l.map((x) => String(x).toLowerCase());

    function chips(all, chosen, max, disabledFor, onToggle) {
      return el('div', { class: 'wz-chips' }, all.map((s) => {
        const why = disabledFor(s);
        const on = chosen.includes(s);
        return el('button', {
          type: 'button', class: why ? 'given' : null, disabled: why && !on ? true : null, 'aria-pressed': String(on || !!why),
          onclick: () => { const i = chosen.indexOf(s); if (i >= 0) chosen.splice(i, 1); else if (chosen.length < max) chosen.push(s); onToggle(); },
        }, why && !on ? `${s} (${why})` : s);
      }));
    }

    function toolPart() {
      const out = [];
      const have = owned();
      const haveT = lower(have.tools || []);
      if (grants.tools && grants.tools.fixed.length) out.push(el('p', { style: 'margin:0' }, 'Tool proficiency: ', el('strong', null, grants.tools.fixed.join(', '))));
      if (grants.tools && grants.tools.choose) {
        const c = grants.tools.choose;
        picks.tools = (picks.tools || []).filter((t) => c.from.includes(t));
        out.push(el('p', { style: 'margin:0' }, `Choose ${c.count} ${c.label.toLowerCase()} (${picks.tools.length} of ${c.count}):`));
        out.push(chips(c.from, picks.tools, c.count, (t) => (haveT.includes(t.toLowerCase()) ? 'have it' : ''), onChange));
      } else if (grants.skillsOrTools) {
        const g = grants.skillsOrTools;
        picks.skills = picks.skills || [];
        picks.tools = picks.tools || [];
        const used = () => picks.skills.length + picks.tools.length;
        out.push(el('p', { style: 'margin:0' }, `Choose ${g.count} ${g.skills && g.tools ? 'skills or tools, in any mix' : g.tools ? 'tools' : 'skills'} (${used()} of ${g.count}):`));
        const left = () => g.count - used() + 0;
        if (g.skills) {
          out.push(el('strong', { class: 'cc-small' }, 'Skills'));
          out.push(chips(allSkills, picks.skills, picks.skills.length + Math.max(0, left()), (s) => ((have.skills || []).includes(s) ? 'have it' : ''), onChange));
        }
        if (g.tools) {
          out.push(el('strong', { class: 'cc-small' }, 'Tools'));
          out.push(chips(allTools(), picks.tools, picks.tools.length + Math.max(0, left()), (t) => (haveT.includes(t.toLowerCase()) ? 'have it' : ''), onChange));
        }
      }
      return out;
    }

    function spellPart() {
      const sp = grants.spells;
      if (!sp) return [];
      const out = [];
      const opts = sp.options;
      if (opts.length > 1) {
        const pick = el('div', { class: 'wz-chips', role: 'group', 'aria-label': 'Spell list' }, opts.map((o, i) => el('button', {
          type: 'button', 'aria-pressed': String(Number(picks.option) === i && picks.option !== undefined && picks.option !== null),
          onclick: () => { if (Number(picks.option) !== i) { picks.option = i; picks.spells = {}; picker = null; } onChange(); },
        }, o.label || `List ${i + 1}`)));
        out.push(el('p', { style: 'margin:0' }, 'Spell list:'), pick);
      } else picks.option = 0;
      const o = opts[Number(picks.option)];
      if (!o || picks.option === undefined || picks.option === null) return out;
      if (Array.isArray(o.ability)) {
        out.push(el('p', { style: 'margin:0' }, 'Spellcasting ability for these spells:'));
        out.push(el('div', { class: 'wz-chips', role: 'group', 'aria-label': 'Spellcasting ability' }, o.ability.map((a) => el('button', {
          type: 'button', 'aria-pressed': String(picks.ability === a), onclick: () => { picks.ability = a; onChange(); },
        }, ABN[a] || a))));
      }
      if (o.fixed.length) out.push(el('p', { style: 'margin:0' }, 'You also get: ', el('strong', null, o.fixed.map((f) => f.ref.split('|')[0].replace(/\b\w/g, (c) => c.toUpperCase())).join(', '))));
      if (!o.choose.length) return out;
      const missing = o.choose.filter((c) => !spellCache[c.filter.text]);
      if (missing.length) {
        Promise.all(missing.map((c) => api('GET', `/api/build/feat-spells?filter=${encodeURIComponent(c.filter.text)}`).then((l) => { spellCache[c.filter.text] = l; })))
          .then(onChange).catch(() => {});
        out.push(el('p', { class: 'cc-muted' }, 'Loading spells…'));
        return out;
      }
      picks.spells = picks.spells && typeof picks.spells === 'object' ? picks.spells : {};
      if (!picker || picker.option !== picks.option || picker.ref !== picks.spells) {
        const sets = o.choose.map((c) => new Set(spellCache[c.filter.text].map((s) => `${s.name}|${s.source}`)));
        const all = [];
        const seen = new Set();
        for (const c of o.choose) {
          picks.spells[c.key] = picks.spells[c.key] || [];
          for (const s of spellCache[c.filter.text]) { const k = `${s.name}|${s.source}`; if (!seen.has(k)) { seen.add(k); all.push(s); } }
        }
        const groups = o.choose.map((c, i) => ({ key: c.key, label: c.label, max: c.count, test: (s) => sets[i].has(`${s.name}|${s.source}`) }));
        picker = { option: picks.option, ref: picks.spells, ui: window.CCSpellPicker({ spells: all, groups, chosen: picks.spells, onChange }) };
      }
      out.push(picker.ui.el);
      return out;
    }

    return {
      el() {
        return el('div', { class: 'cc-bar', style: 'display:grid;gap:var(--s2)' },
          el('strong', null, title), ...toolPart(), ...spellPart());
      },
    };
  };

  // Does this grant ask the player for anything?
  // A feat's rules text (book entries, or a homemade feat's Benefits), shown under the feat list while choosing.
  window.CCFeatPicks.describe = (f, note) => {
    if (!f) return null;
    return el('div', { class: 'cc-feat-desc', style: 'border-left:3px solid var(--arc);background:var(--sunken);border-radius:var(--r-sm);padding:6px 10px;margin:4px 0;max-width:720px' },
      el('strong', null, f.name.replace(/;\s*(.+)$/, ' ($1)')), ' ', el('span', { class: 'cc-chip' + (f.homemade ? ' ok' : '') }, f.homemade ? 'Homemade' : f.source),
      note ? el('span', { class: 'cc-muted cc-small' }, ' ' + note) : null,
      f.prerequisite ? el('div', { class: 'cc-muted cc-small' }, 'Prerequisite: ' + f.prerequisite) : null,
      el('div', { class: 'cc-small', style: 'white-space:pre-line;margin-top:4px' }, f.text || 'No description.'));
  };
  // Every feat on offer with its text, folded away: open a feat to read it, "Choose" picks it.
  window.CCFeatPicks.browse = (feats, chosen, onPick, label) => {
    const isChosen = (f) => chosen && f.name === chosen.name && f.source === chosen.source;
    return el('details', { class: 'cc-feat-browse', style: 'max-width:720px' },
      el('summary', { style: 'cursor:pointer' }, `Read all ${feats.length} ${label || 'feats'}`),
      el('div', { style: 'display:flex;flex-direction:column;gap:4px;margin-top:6px' }, feats.map((f) => el('details', { style: 'border:1px solid var(--rule);border-radius:var(--r-sm);padding:4px 8px' },
        el('summary', { style: 'cursor:pointer' }, el('strong', null, f.name), ' ', el('span', { class: 'cc-muted cc-small' }, [f.homemade ? 'Homemade' : f.source, f.prerequisite].filter(Boolean).join(' · ')),
          isChosen(f) ? el('span', { class: 'cc-chip ok', style: 'margin-left:6px' }, 'Chosen') : null),
        el('div', { class: 'cc-small', style: 'white-space:pre-line;margin:4px 0' }, f.text || 'No description.'),
        isChosen(f) ? null : el('button', { type: 'button', class: 'lt-btn', onclick: () => onPick(f) }, 'Choose ' + f.name)))));
  };
  // How many choices of a grant are still open (the wizard's step states and issues). Spells count only once their
  // list is chosen; an unchosen list counts as one.
  window.CCFeatPicks.missing = (g, picks) => {
    if (!g) return 0;
    picks = picks || {};
    let n = 0;
    if (g.tools && g.tools.choose) n += Math.max(0, g.tools.choose.count - (picks.tools || []).filter((t) => g.tools.choose.from.includes(t)).length);
    else if (g.skillsOrTools) n += Math.max(0, g.skillsOrTools.count - (picks.skills || []).length - (picks.tools || []).length);
    if (g.spells) {
      const opts = g.spells.options;
      const o = opts.length === 1 ? opts[0] : (picks.option === undefined || picks.option === null ? null : opts[Number(picks.option)]);
      if (!o) n += 1;
      else {
        if (Array.isArray(o.ability) && !picks.ability) n += 1;
        for (const c of o.choose) n += Math.max(0, c.count - (((picks.spells || {})[c.key]) || []).length);
      }
    }
    return n;
  };
  window.CCFeatPicks.asks = (g) => !!(g && ((g.tools && g.tools.choose) || g.skillsOrTools || (g.spells && g.spells.options.some((o) => o.choose.length || Array.isArray(o.ability))) || (g.spells && g.spells.options.length > 1)));
})();
