// Written by Irmak Hakman — 2026-12-11 21:23
// Homemade page (DM): homemade backgrounds and feats of this campaign in three panes: the list (with the ones that
// need details marked), the editor, and "How players see it". Saving and deleting show the confirmation window first.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const AB = [['str', 'Strength'], ['dex', 'Dexterity'], ['con', 'Constitution'], ['int', 'Intelligence'], ['wis', 'Wisdom'], ['cha', 'Charisma']];
  const ABS = Object.fromEntries(AB);
  const CATS = [['G', 'General (level 4+)'], ['O', 'Origin'], ['FS', 'Fighting Style'], ['EB', 'Epic Boon (level 19+)']];
  const catName = (c) => (CATS.find((x) => x[0] === c) || [null, c || ''])[1];
  let kind = 'background';
  let items = [];
  let current = null;   // the item being edited (a copy), or a new one
  let originFeats = [];
  let skills = [];
  const selected = new Set();

  const blank = () => (kind === 'background'
    ? { kind, name: '', abilities: [], skills: [], feat: null, tool: '', equipment: '', description: '', shown: false }
    : { kind, name: '', category: 'G', prerequisite: '', abilityIncrease: [], repeatable: false, benefits: '', shown: false });
  const savedOf = (x) => (x && x.id ? items.find((i) => i.id === x.id) : null);

  // Every field a save changes: { label, before, after } (a new item: every filled field).
  function diff(cur) {
    const old = savedOf(cur) || {};
    const show = {
      name: ['Name', (x) => x.name || ''],
      shown: ['Shown to players', (x) => (x.shown ? 'Yes' : 'No')],
      ...(cur.kind === 'background' ? {
        abilities: ['Ability scores', (x) => (x.abilities || []).map((a) => ABS[a] || a).join(', ')],
        skills: ['Skills', (x) => (x.skills || []).join(', ')],
        feat: ['Origin feat', (x) => (x.feat ? x.feat.name : '')],
        tool: ['Tool proficiency', (x) => x.tool || ''],
        equipment: ['Starting equipment', (x) => x.equipment || ''],
        description: ['Description', (x) => x.description || ''],
      } : {
        category: ['Category', (x) => catName(x.category)],
        prerequisite: ['Prerequisite', (x) => x.prerequisite || ''],
        abilityIncrease: ['Ability increase (+1 to one of)', (x) => (x.abilityIncrease || []).map((a) => ABS[a] || a).join(', ')],
        repeatable: ['Repeatable', (x) => (x.repeatable ? 'Yes' : 'No')],
        benefits: ['Benefits', (x) => x.benefits || ''],
      }),
    };
    const cut = (t) => (t.length > 120 ? `${t.slice(0, 120)}…` : t);
    const rows = [];
    for (const [, [label, f]] of Object.entries(show)) {
      const a = old.id ? f(old) : '';
      const b = f(cur);
      if (a !== b && (old.id || b)) rows.push({ label, before: cut(a), after: cut(b) || '(empty)' });
    }
    return rows;
  }

  // What a background / feat still lacks before players can use it well (also marks the list).
  function lacks(x) {
    const out = [];
    if (!x.name || !x.name.trim()) out.push('a name');
    if (x.kind === 'background') {
      if ((x.abilities || []).length !== 3) out.push('3 ability scores');
      if (new Set((x.skills || []).filter(Boolean)).size !== 2) out.push('2 different skills');
      if (!x.feat) out.push('an origin feat');
    } else if (!(x.benefits || '').trim()) out.push('benefits');
    return out;
  }

  function field(label, input, hint) { return el('label', { class: 'cc-field' }, label, input, hint ? el('small', null, hint) : null); }
  function input(key, attrs) {
    const n = el('input', { type: 'text', value: current[key] || '', ...attrs });
    n.addEventListener('input', () => { current[key] = n.value; renderPreview(); renderHeadName(); });
    return n;
  }
  function area(key, rows) {
    const n = el('textarea', { rows: String(rows) });
    n.value = current[key] || '';
    n.addEventListener('input', () => { current[key] = n.value; renderPreview(); });
    return n;
  }
  function chips(list, chosen, max, onChange) {
    return el('div', { class: 'wz-chips' }, list.map(([id, label]) => el('button', {
      type: 'button', 'aria-pressed': String(chosen.includes(id)), disabled: !chosen.includes(id) && chosen.length >= max ? true : null,
      onclick: () => {
        const i = chosen.indexOf(id);
        if (i >= 0) chosen.splice(i, 1); else if (chosen.length < max) chosen.push(id);
        onChange();
      },
    }, label)));
  }

  function renderList() {
    const mine = items.filter((x) => x.kind === kind);
    for (const sid of [...selected]) if (!mine.some((x) => x.id === sid)) selected.delete(sid);
    const all = el('input', { type: 'checkbox', 'aria-label': 'Select all', checked: mine.length && selected.size === mine.length ? true : null, style: 'width:18px;height:18px;accent-color:var(--arc)' });
    all.addEventListener('change', () => { selected.clear(); if (all.checked) mine.forEach((x) => selected.add(x.id)); renderList(); });
    const bar = el('div', { style: 'display:flex;align-items:center;gap:8px;padding:0 6px' },
      all, el('span', { class: 'cc-small cc-muted', style: 'flex:1' }, selected.size ? `${selected.size} selected` : 'Select all'),
      selected.size ? el('button', { type: 'button', class: 'lt-btn lt-btn-danger cc-btn-sm', onclick: removeSelected }, 'Delete selected') : null);
    const rows = mine.map((x) => {
      const need = x.needsDetails || lacks(x).length;
      const cb = el('input', { type: 'checkbox', 'aria-label': `Select ${x.name}`, checked: selected.has(x.id) ? true : null, style: 'width:18px;height:18px;margin-top:14px;flex:none;accent-color:var(--arc)' });
      cb.addEventListener('change', () => { if (cb.checked) selected.add(x.id); else selected.delete(x.id); renderList(); });
      const sub = x.kind === 'feat' ? catName(x.category) : [(x.abilities || []).map((a) => a.toUpperCase()).join(' '), x.feat ? x.feat.name : ''].filter(Boolean).join(' · ');
      return el('div', { style: 'display:flex;gap:8px;align-items:flex-start' }, cb, el('button', {
        type: 'button', class: `hm-item${need ? ' needs' : ''}`, 'aria-current': String(!!current && current.id === x.id),
        onclick: () => { current = JSON.parse(JSON.stringify(x)); renderAll(); },
      }, el('span', null, el('strong', null, x.name || 'Untitled'),
        need ? el('small', { class: 'bad' }, x.needsDetails ? 'Needs details (from char-sheet)' : `Needs ${lacks(x).join(', ')}`) : el('small', null, sub || '–')),
      el('span', { class: `cc-pill ${x.shown ? 'ok' : ''}`, style: 'flex:none' }, x.shown ? 'Shown' : 'Hidden')));
    });
    $('list').replaceChildren(...(mine.length ? [bar, ...rows] : [el('p', { class: 'cc-muted', style: 'padding:0 6px;margin:0' }, `No homemade ${kind === 'feat' ? 'feats' : 'backgrounds'} yet. Press + to add one.`)]));
    window.CC.setCount('homemade', items.length);
  }

  function renderHeadName() {
    const h = document.getElementById('hm-name');
    if (h && current) h.textContent = current.name || (current.id ? 'Untitled' : `New ${kind}`);
  }

  function renderForm() {
    const f = $('form');
    if (!current) {
      f.replaceChildren(el('div', { class: 'cc-card', style: 'margin:auto 0;align-items:flex-start' },
        el('h2', null, `Homemade ${kind === 'feat' ? 'feats' : 'backgrounds'}`),
        el('p', { class: 'cc-muted', style: 'margin:0' }, 'Choose one on the left, or press + to make a new one. Shown ones appear next to the book options for players in this campaign.'),
        el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => { current = blank(); renderAll(); } }, `New ${kind}`)));
      return;
    }
    const shown = el('button', { type: 'button', class: 'cc-switch', role: 'switch', 'aria-checked': String(!!current.shown), style: 'width:auto;border:0;padding:0;min-height:0',
      onclick: () => { current.shown = !current.shown; shown.setAttribute('aria-checked', String(current.shown)); renderPreview(); } },
    el('span', { class: 'cc-switch-text' }, el('strong', null, 'Show to players')), el('span', { class: 'cc-knob', 'aria-hidden': 'true' }));
    const parts = [el('div', { class: 'hm-edit-head' },
      el('div', null, el('p', { class: 'cc-eyebrow', style: 'margin:0' }, current.id ? `Homemade ${kind}` : `New homemade ${kind}`), el('h2', { id: 'hm-name' }, '')),
      shown)];
    if (current.needsDetails) {
      parts.push(el('p', { class: 'cc-note bad', style: 'margin:0' }, 'Added from a char-sheet character: the sheet only had its name. Fill in the details and save; it stays hidden from players until you show it.'));
    }
    if (kind === 'background') {
      const featSel = el('select', null, el('option', { value: '' }, 'Choose an origin feat'),
        ...originFeats.map((x, i) => el('option', { value: String(i), selected: current.feat && current.feat.name === x.name && current.feat.source === x.source ? true : null }, `${x.name} (${x.homemade ? 'homemade' : x.source})`)));
      featSel.addEventListener('change', () => { const x = originFeats[Number(featSel.value)]; current.feat = x ? { name: x.name, source: x.source } : null; renderPreview(); });
      const skillSel = (i) => {
        const s = el('select', { 'aria-label': `Skill ${i + 1}` }, el('option', { value: '' }, 'Choose a skill'), ...skills.map((n) => el('option', { value: n, selected: current.skills[i] === n ? true : null }, n)));
        s.addEventListener('change', () => { current.skills[i] = s.value; current.skills = current.skills.filter(Boolean); renderPreview(); });
        return s;
      };
      parts.push(
        el('div', { class: 'cc-form-grid' }, field('Name', input('name', { maxlength: '100' })), field('Origin feat', featSel), field('Tool proficiency', input('tool'))),
        el('div', { class: 'cc-field' }, `Ability scores: pick 3 (${current.abilities.length} of 3)`, chips(AB, current.abilities, 3, () => { renderForm(); renderPreview(); })),
        el('div', { class: 'cc-field' }, 'Skill proficiencies: pick 2', el('div', { class: 'cc-form-grid' }, skillSel(0), skillSel(1))),
        field('Starting equipment (or 50 GP)', area('equipment', 2)),
        field('Description', area('description', 3)));
    } else {
      const cat = el('select', null, ...CATS.map(([id, l]) => el('option', { value: id, selected: current.category === id ? true : null }, l)));
      cat.addEventListener('change', () => { current.category = cat.value; renderPreview(); });
      const rep = el('button', { type: 'button', class: 'cc-check', role: 'checkbox', 'aria-checked': String(!!current.repeatable),
        onclick: () => { current.repeatable = !current.repeatable; rep.setAttribute('aria-checked', String(current.repeatable)); } },
      el('span', { class: 'cc-box', 'aria-hidden': 'true' }), 'Repeatable (can be taken more than once)');
      parts.push(
        el('div', { class: 'cc-form-grid' }, field('Name', input('name', { maxlength: '100' })), field('Category', cat), field('Prerequisite', input('prerequisite', { placeholder: 'e.g. Strength or Dexterity 13' }))),
        el('div', { class: 'cc-field' }, 'Ability score increase: +1 to one of (optional)', chips(AB, current.abilityIncrease, 6, () => { renderForm(); renderPreview(); })),
        el('div', null, rep),
        field('Benefits', area('benefits', 6)));
    }
    parts.push(el('div', { class: 'hm-foot' },
      current.id ? el('button', { type: 'button', class: 'lt-btn lt-btn-danger', onclick: (e) => window.CC.busy(e.currentTarget, remove), style: 'margin-right:auto' }, 'Delete') : null,
      el('button', { type: 'button', class: 'lt-btn cc-btn-ghost', onclick: () => { current = savedOf(current) ? JSON.parse(JSON.stringify(savedOf(current))) : null; renderAll(); } }, current.id ? 'Undo' : 'Cancel'),
      el('button', { type: 'submit', class: 'lt-btn lt-btn-primary' }, current.id ? 'Review and save' : 'Review and add')));
    f.replaceChildren(...parts);
    renderHeadName();
  }

  // "How players see it": the option card as the creation wizard / level up shows it.
  function renderPreview() {
    const p = $('preview');
    if (!current) { p.replaceChildren(el('h2', { class: 'cc-h-small' }, 'How players see it'), el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, 'Choose an item to see its card.')); return; }
    const x = current;
    const need = lacks(x);
    const facts = x.kind === 'background'
      ? [['Ability scores', (x.abilities || []).map((a) => ABS[a]).join(', ') || '–'], ['Skills', (x.skills || []).filter(Boolean).join(', ') || '–'], ['Origin feat', x.feat ? x.feat.name : '–'], x.tool ? ['Tool', x.tool] : null]
      : [['Category', catName(x.category)], x.prerequisite ? ['Prerequisite', x.prerequisite] : null, (x.abilityIncrease || []).length ? ['Ability +1', (x.abilityIncrease || []).map((a) => ABS[a]).join(' or ')] : null, x.repeatable ? ['Repeatable', 'Yes'] : null];
    p.replaceChildren(
      el('h2', { class: 'cc-h-small' }, 'How players see it'),
      el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, x.kind === 'background' ? 'Character creation, Background step.' : (x.category === 'O' ? 'Through backgrounds (origin feat).' : 'At level up, when the level and prerequisite fit.')),
      el('div', { class: 'hm-card' },
        el('div', { class: 'hm-card-head' }, el('span', { class: 'cc-tile' }, window.CC.initial(x.name || '?')),
          el('span', null, el('strong', null, x.name || 'Untitled'), el('small', { class: 'cc-muted' }, 'Homemade'))),
        el('dl', { class: 'cc-kv' }, facts.filter(Boolean).flatMap(([k, v]) => [el('dt', null, k), el('dd', null, v)])),
        (x.kind === 'background' ? x.description : x.benefits) ? el('p', null, x.kind === 'background' ? x.description : x.benefits) : null),
      x.shown ? el('p', { class: 'cc-note ok', style: 'margin:0' }, 'Shown: players in this campaign can pick it.')
        : el('p', { class: 'cc-note', style: 'margin:0' }, 'Hidden: only you see it until you turn on “Show to players”.'),
      need.length ? el('p', { class: 'cc-note bad', style: 'margin:0' }, `Still needs ${need.join(', ')}.`) : '');
  }

  function renderAll() {
    for (const t of document.querySelectorAll('[role="tab"]')) t.setAttribute('aria-selected', String(t.dataset.kind === kind));
    renderList();
    renderForm();
    renderPreview();
  }

  async function load() {
    const [list, feats, sk] = await Promise.all([api('GET', '/api/homebrew'), api('GET', '/api/rules/feats?category=O'), api('GET', '/api/rules/skills')]);
    items = list; originFeats = feats; skills = sk.length ? sk : ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'];
  }

  async function save(e) {
    e.preventDefault();
    // One save per tap: a double tap on a new item would make it twice.
    const btn = e.target && e.target.querySelector ? e.target.querySelector('[type=submit]') : null;
    await window.CC.busy(btn, async () => {
      const need = lacks(current);
      if (need.length) { showMsg($('msg'), `Still needs ${need.join(', ')}.`, 'err'); return; }   // the server would refuse it
      showMsg($('msg'), '');
      const rows = diff(current);
      if (current.id && !rows.length) { window.CC.toast('Nothing changed.'); return; }
      const ok = await window.CC.confirmChanges({
        title: current.id ? `Save ${current.name || 'this item'}?` : `Add ${current.name || `a new ${kind}`}?`,
        intro: 'Nothing has been saved yet.',
        sections: [{ heading: `Homemade ${kind}`, rows, cols: ['Field', 'Now', 'After saving'] },
          { heading: 'Players', note: current.shown ? 'Shown: players in this campaign can pick it in creation and level up.' : 'Hidden: players do not see it until you show it.' }],
        confirmText: current.id ? 'Save' : 'Add',
      });
      if (!ok) return;
      try {
        const saved = current.id ? await api('PUT', `/api/homebrew/${current.id}`, current) : await api('POST', '/api/homebrew', current);
        await load();
        current = JSON.parse(JSON.stringify(saved));
        renderAll();
        window.CC.toast('Saved.');
      } catch (err) { showMsg($('msg'), err.message, 'err'); }
    });
  }

  async function confirmDelete(names) {
    return window.CC.confirmChanges({
      title: names.length === 1 ? `Delete ${names[0]}?` : `Delete ${names.length} homemade items?`,
      sections: [{ heading: 'Deleted from this campaign', lines: names },
        { heading: 'Characters', note: 'Characters that already have it keep it. Players can no longer pick it.' }],
      confirmText: names.length === 1 ? 'Delete' : `Delete ${names.length}`,
      danger: true,
    });
  }

  async function removeSelected() {
    const names = items.filter((x) => selected.has(x.id)).map((x) => x.name);
    if (!names.length || !(await confirmDelete(names))) return;
    let done = 0;
    for (const sid of [...selected]) {
      try { await api('DELETE', `/api/homebrew/${sid}`); done++; selected.delete(sid); } catch (err) { showMsg($('msg'), err.message, 'err'); }
    }
    await load();
    if (current && !items.some((x) => x.id === current.id)) current = null;
    renderAll();
    window.CC.toast(`Deleted ${done} item${done === 1 ? '' : 's'}.`);
  }

  async function remove() {
    if (!(await confirmDelete([current.name || 'Untitled']))) return;
    try { await api('DELETE', `/api/homebrew/${current.id}`); await load(); current = null; renderAll(); window.CC.toast('Deleted.'); }
    catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  page({ active: 'homemade' }).then(async (user) => {
    if (!user) return;
    if (user.role !== 'dm') { showMsg($('msg'), 'Only the DM manages homemade content.', 'err'); return; }
    for (const t of document.querySelectorAll('[role="tab"]')) t.addEventListener('click', () => { kind = t.dataset.kind; current = null; renderAll(); });
    $('new').addEventListener('click', () => { current = blank(); renderAll(); });
    $('form').addEventListener('submit', save);
    try { await load(); } catch (err) { showMsg($('msg'), err.message, 'err'); }
    renderAll();
  });
})();
