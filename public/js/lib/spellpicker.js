// Written by Irmak Hakman — 2026-11-21 16:08
// Spell picker for level up and the creation wizard: search, level / school / ritual / concentration filters, a
// "chosen only" view, chips for the chosen spells, and a Details panel per spell. It keeps its own DOM, so typing in
// the search box never loses focus when the page around it redraws.
//
// CCSpellPicker({ spells, groups: [{ key, label, max, test(spell) }], chosen: { key: [{name, source}] }, onChange })
//   → { el }   (chosen arrays are changed in place; onChange() after each change)

(function () {
  const { el } = window.CC;
  const same = (a, b) => a.name === b.name && a.source === b.source;

  window.CCSpellPicker = function create({ spells, groups, chosen, onChange }) {
    const state = { q: '', level: 'all', school: '', ritual: false, conc: false, onlyChosen: false, open: new Set() };
    const root = el('div', { class: 'sp-picker' });
    const groupOf = (s) => groups.find((g) => g.test(s));
    const isChosen = (s) => { const g = groupOf(s); return !!g && chosen[g.key].some((x) => same(x, s)); };
    const levels = [...new Set(spells.map((s) => s.level))].sort((a, b) => a - b);
    const schools = [...new Set(spells.map((s) => s.school).filter(Boolean))].sort();

    // Toolbar (built once: its inputs keep focus).
    const search = el('input', { type: 'search', placeholder: 'Search name or description', 'aria-label': 'Search spells' });
    search.addEventListener('input', () => { state.q = search.value.trim().toLowerCase(); drawList(); });
    const levelBar = el('div', { class: 'sp-chips', role: 'group', 'aria-label': 'Spell level' });
    const school = el('select', { 'aria-label': 'School' }, el('option', { value: '' }, 'All schools'), ...schools.map((s) => el('option', { value: s }, s)));
    school.addEventListener('change', () => { state.school = school.value; drawList(); });
    const toggle = (label, key) => {
      const b = el('button', { type: 'button', 'aria-pressed': 'false' }, label);
      b.addEventListener('click', () => { state[key] = !state[key]; b.setAttribute('aria-pressed', String(state[key])); drawList(); });
      return b;
    };
    const summary = el('div', { class: 'sp-summary' });
    const list = el('div', { class: 'sp-list' });
    root.append(
      summary,
      el('div', { class: 'sp-tools' }, search, school),
      el('div', { class: 'sp-tools' }, levelBar, toggle('Ritual', 'ritual'), toggle('Concentration', 'conc'), toggle('Show chosen only', 'onlyChosen')),
      list);

    function drawLevels() {
      levelBar.replaceChildren(...['all', ...levels].map((lv) => {
        const b = el('button', { type: 'button', 'aria-pressed': String(state.level === lv) }, lv === 'all' ? 'All levels' : lv === 0 ? 'Cantrips' : `Level ${lv}`);
        b.addEventListener('click', () => { state.level = lv; drawLevels(); drawList(); });
        return b;
      }));
    }

    function drawSummary() {
      summary.replaceChildren(...groups.map((g) => el('div', { class: 'sp-group' },
        el('strong', null, `${g.label}: ${chosen[g.key].length} of ${g.max}`),
        el('span', { class: 'sp-chosen' }, chosen[g.key].length ? chosen[g.key].map((x) => {
          const chip = el('button', { type: 'button', class: 'sp-chip', 'aria-label': `Remove ${x.name}` }, `${x.name} ✕`);
          chip.addEventListener('click', () => { chosen[g.key].splice(chosen[g.key].findIndex((y) => same(y, x)), 1); changed(); });
          return chip;
        }) : el('span', { class: 'cc-muted cc-small' }, 'none chosen yet')))));
    }

    function pick(s, on) {
      const g = groupOf(s);
      if (!g) return;
      const i = chosen[g.key].findIndex((x) => same(x, s));
      if (on && i < 0 && chosen[g.key].length < g.max) chosen[g.key].push({ name: s.name, source: s.source });
      if (!on && i >= 0) chosen[g.key].splice(i, 1);
      changed();
    }

    function details(s) {
      return el('div', { class: 'sp-details' },
        el('div', { class: 'sp-facts' },
          ...[['Casting time', s.time], ['Range', s.range], ['Components', s.components], ['Duration', s.duration], ['Book', s.source]]
            .filter(([, v]) => v).map(([k, v]) => el('div', null, el('span', null, k), el('strong', null, v)))),
        el('div', { class: 'sp-text' }, s.text || 'No description in the imported book.'),
        s.higher ? el('div', { class: 'sp-text' }, s.higher) : null);
    }

    function drawList() {
      const shown = spells.filter((s) => {
        if (state.level !== 'all' && s.level !== state.level) return false;
        if (state.school && s.school !== state.school) return false;
        if (state.ritual && !s.ritual) return false;
        if (state.conc && !s.concentration) return false;
        if (state.onlyChosen && !isChosen(s)) return false;
        if (state.q && !(`${s.name}\n${s.text}`.toLowerCase().includes(state.q))) return false;
        return true;
      // Highest level first (the newest spells you can choose), then down to cantrips; by name within a level.
      }).sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
      if (!shown.length) { list.replaceChildren(el('p', { class: 'cc-muted', style: 'padding:var(--s3);margin:0' }, 'No spells match these filters.')); return; }
      const rows = shown.map((s) => {
        const g = groupOf(s);
        const on = isChosen(s);
        const full = g && !on && chosen[g.key].length >= g.max;
        const key = `${s.name}|${s.source}`;
        const cb = el('input', { type: 'checkbox', checked: on ? true : null, disabled: !g || full ? true : null, 'aria-label': `Choose ${s.name}` });
        cb.addEventListener('change', () => pick(s, cb.checked));
        const more = el('button', { type: 'button', class: 'sp-more', 'aria-expanded': String(state.open.has(key)) }, state.open.has(key) ? 'Hide details' : 'Details');
        more.addEventListener('click', () => { if (state.open.has(key)) state.open.delete(key); else state.open.add(key); drawList(); });
        return el('div', { class: 'sp-row' + (on ? ' on' : ''), role: 'listitem' },
          el('div', { class: 'sp-head' },
            cb,
            el('div', { class: 'sp-name' },
              el('strong', null, s.name),
              el('span', { class: 'cc-muted cc-small' }, [s.level === 0 ? 'Cantrip' : `Level ${s.level}`, s.school, s.time, s.range].filter(Boolean).join(' · ')),
              el('span', { class: 'sp-tags' }, s.concentration ? el('span', { class: 'cc-chip' }, 'Concentration') : null, s.ritual ? el('span', { class: 'cc-chip' }, 'Ritual') : null,
                full ? el('span', { class: 'cc-muted cc-small' }, `${g.label} full`) : null)),
            more),
          state.open.has(key) ? details(s) : null);
      });
      // One section per spell level, each under its heading.
      const byLevel = [];
      shown.forEach((s, i) => { const last = byLevel[byLevel.length - 1]; if (last && last.level === s.level) last.rows.push(rows[i]); else byLevel.push({ level: s.level, rows: [rows[i]] }); });
      list.replaceChildren(...byLevel.map((g) => el('section', { class: 'sp-level' },
        el('h3', { class: 'sp-level-head' }, `${g.level === 0 ? 'Cantrips' : `Level ${g.level}`} (${g.rows.length})`),
        el('div', { role: 'list' }, g.rows))));
    }

    function changed() { drawSummary(); drawList(); if (onChange) onChange(); }

    drawLevels(); drawSummary(); drawList();
    return { el: root };
  };
})();
