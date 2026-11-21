// Written by Irmak Hakman — 2026-11-21 18:10
// Language choices: creation (Common and two standard languages, the class's and the origin feats'), level up (a
// class feature's or a feat's) and the confirm screen of a downloaded character. The server checks the same picks
// (server/lib/rules/languages.js).
//
// CCLangPicks({ grants: [{ key, label, fixed, choose, rare, ifKnownChoose }], picks: { key: [names] },
//   list: [{ name, type }], known: () => [names], onChange }) → { el(), missing() }   (picks changed in place)
// CCLangPicks.edit({ list, chosen: [names], unknown: [raw], onChange }) → Element   (the confirm screen: the whole list)

(function () {
  const { el } = window.CC;
  const norm = (s) => String(s || '').trim().toLowerCase();

  window.CCLangPicks = function create({ grants, picks, list, known, onChange }) {
    // What each grant still lets the player choose, in order, as the server works it out.
    function plan() {
      const before = new Set((known() || []).map(norm));
      const have = new Set(before);
      for (const g of grants) for (const n of g.fixed) have.add(norm(n));
      return grants.map((g) => {
        const count = g.choose + (g.ifKnownChoose && g.fixed.length && g.fixed.every((n) => before.has(norm(n))) ? g.ifKnownChoose : 0);
        const others = new Set(grants.filter((x) => x.key !== g.key).flatMap((x) => (picks[x.key] || []).map(norm)));
        const pool = list.filter((l) => (g.rare || l.type === 'standard') && !have.has(norm(l.name)) && !others.has(norm(l.name)));
        picks[g.key] = (picks[g.key] || []).filter((n) => pool.some((l) => l.name === n));
        const need = Math.min(count, pool.length);
        picks[g.key] = picks[g.key].slice(0, need);
        return { g, need, pool, newFixed: g.fixed.filter((n) => !before.has(norm(n))), oldFixed: g.fixed.filter((n) => before.has(norm(n))) };
      });
    }
    return {
      missing() { return plan().reduce((n, p) => n + p.need - picks[p.g.key].length, 0); },
      el() {
        const rows = plan().filter((p) => p.g.fixed.length || p.need);
        if (!rows.length) return null;
        return el('div', { class: 'cc-langs', style: 'display:grid;gap:var(--s2)' }, rows.map((p) => {
          const chosen = picks[p.g.key];
          const std = p.pool.filter((l) => l.type === 'standard');
          const rare = p.pool.filter((l) => l.type !== 'standard');
          const chip = (l) => {
            const on = chosen.includes(l.name);
            return el('button', {
              type: 'button', 'aria-pressed': String(on), disabled: !on && chosen.length >= p.need ? true : null,
              onclick: () => { const i = chosen.indexOf(l.name); if (i >= 0) chosen.splice(i, 1); else if (chosen.length < p.need) chosen.push(l.name); onChange(); },
            }, l.name);
          };
          return el('div', { class: 'cc-field' },
            el('strong', null, p.g.label),
            p.newFixed.length ? el('span', null, 'You learn ', el('strong', null, p.newFixed.join(', ')), '.') : null,
            p.oldFixed.length ? el('span', { class: 'cc-muted cc-small' }, `You know ${p.oldFixed.join(', ')} already.`) : null,
            p.need ? el('span', null, `Choose ${p.need} language${p.need === 1 ? '' : 's'} (${chosen.length} of ${p.need})${p.g.rare ? '' : ', standard only'}:`) : null,
            p.need && std.length ? el('div', { class: 'wz-chips', role: 'group', 'aria-label': `${p.g.label}: standard languages` }, std.map(chip)) : null,
            p.need && rare.length ? el('span', { class: 'cc-small cc-muted' }, 'Rare languages') : null,
            p.need && rare.length ? el('div', { class: 'wz-chips', role: 'group', 'aria-label': `${p.g.label}: rare languages` }, rare.map(chip)) : null);
        }));
      },
    };
  };

  // The confirm screen: every language the character knows, from the books (chips to remove, a list to add) and the
  // sheet's own entries no book has (kept unless removed).
  window.CCLangPicks.edit = function edit({ list, chosen, unknown, onChange }) {
    const lower = () => chosen.map(norm);
    const chips = el('div', { class: 'wz-chips' }, chosen.length ? chosen.map((n) => el('button', {
      type: 'button', 'aria-pressed': 'true', 'aria-label': `Remove ${n}`,
      onclick: () => { chosen.splice(chosen.indexOf(n), 1); onChange(); },
    }, `${n}${unknown.includes(n) ? ' (as on the sheet)' : ''} ✕`)) : el('span', { class: 'cc-muted cc-small' }, 'No languages.'));
    const left = [...list.filter((l) => !lower().includes(norm(l.name))), ...unknown.filter((u) => !lower().includes(norm(u))).map((u) => ({ name: u, type: 'sheet' }))];
    const sel = el('select', { 'aria-label': 'Add a language' }, el('option', { value: '' }, 'Add a language…'),
      ...[['standard', 'Standard'], ['rare', 'Rare'], ['sheet', 'On the sheet, not in the books']].map(([t, label]) => {
        const items = left.filter((l) => l.type === t);
        return items.length ? el('optgroup', { label }, items.map((l) => el('option', { value: l.name }, l.name))) : null;
      }).filter(Boolean));
    sel.addEventListener('change', () => { if (sel.value) { chosen.push(sel.value); onChange(); } });
    return el('div', { style: 'display:grid;gap:var(--s2)' }, chips, el('label', { class: 'cc-field', style: 'max-width:320px' }, sel));
  };
})();
