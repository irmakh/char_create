// Written by Irmak Hakman — 2026-11-20 15:58
// Homemade page (DM): list and editor for homemade backgrounds and feats of this campaign.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const AB = [['str', 'Strength'], ['dex', 'Dexterity'], ['con', 'Constitution'], ['int', 'Intelligence'], ['wis', 'Wisdom'], ['cha', 'Charisma']];
  const CATS = [['G', 'General (level 4+)'], ['O', 'Origin'], ['FS', 'Fighting Style'], ['EB', 'Epic Boon (level 19+)']];
  let kind = 'background';
  let items = [];
  let current = null;   // the item being edited (a copy), or a new one
  let originFeats = [];
  let skills = [];

  const blank = () => (kind === 'background'
    ? { kind, name: '', abilities: [], skills: [], feat: null, tool: '', equipment: '', description: '', shown: false }
    : { kind, name: '', category: 'G', prerequisite: '', abilityIncrease: [], repeatable: false, benefits: '', shown: false });

  function field(label, input) { return el('label', { class: 'cc-field' }, label, input); }
  function input(key, attrs) {
    const n = el('input', { type: 'text', value: current[key] || '', ...attrs });
    n.addEventListener('input', () => { current[key] = n.value; });
    return n;
  }
  function area(key, rows) {
    const n = el('textarea', { rows: String(rows) });
    n.value = current[key] || '';
    n.addEventListener('input', () => { current[key] = n.value; });
    return n;
  }
  function chips(list, chosen, max, onChange) {
    return el('div', { class: 'hb-chips' }, list.map(([id, label]) => el('button', {
      type: 'button', 'aria-pressed': String(chosen.includes(id)),
      onclick: () => {
        const i = chosen.indexOf(id);
        if (i >= 0) chosen.splice(i, 1); else if (chosen.length < max) chosen.push(id);
        onChange();
      },
    }, label)));
  }

  const selected = new Set();

  function renderList() {
    const mine = items.filter((x) => x.kind === kind);
    for (const sid of [...selected]) if (!mine.some((x) => x.id === sid)) selected.delete(sid);
    const all = el('input', { type: 'checkbox', 'aria-label': 'Select all', checked: mine.length && selected.size === mine.length ? true : null, style: 'width:20px;height:20px;accent-color:var(--arc)' });
    all.addEventListener('change', () => { selected.clear(); if (all.checked) mine.forEach((x) => selected.add(x.id)); renderList(); });
    const bar = el('div', { style: 'display:flex;align-items:center;gap:var(--s2);padding:var(--s2) var(--s3);border-bottom:1px solid var(--rule)' },
      all, el('span', { class: 'cc-small cc-muted', style: 'flex:1' }, selected.size ? `${selected.size} selected` : 'Select all'),
      el('button', { type: 'button', class: 'lt-btn lt-btn-danger', disabled: selected.size ? null : true, onclick: removeSelected, style: 'width:auto;border:1px solid var(--blood);border-radius:var(--r-sm)' }, 'Delete selected'));
    const rows = mine.map((x) => {
      const cb = el('input', { type: 'checkbox', 'aria-label': `Select ${x.name}`, checked: selected.has(x.id) ? true : null, style: 'width:20px;height:20px;margin-left:var(--s3);flex:none;accent-color:var(--arc)' });
      cb.addEventListener('change', () => { if (cb.checked) selected.add(x.id); else selected.delete(x.id); renderList(); });
      return el('div', { style: 'display:flex;align-items:center;border-bottom:1px solid var(--rule)' }, cb, el('button', {
        type: 'button', 'aria-current': String(!!current && current.id === x.id), style: 'border-bottom:0',
        onclick: () => { current = JSON.parse(JSON.stringify(x)); renderAll(); },
      }, el('span', { class: 'nm' }, el('strong', null, x.name), el('small', { class: 'cc-muted' }, x.kind === 'feat' ? (CATS.find((c) => c[0] === x.category) || [, ''])[1] : `${(x.abilities || []).join(', ').toUpperCase()} · ${x.feat ? x.feat.name : ''}`)),
      el('span', { class: 'cc-chip ' + (x.needsDetails ? 'gold' : x.shown ? 'ok' : '') }, x.needsDetails ? 'Needs details' : x.shown ? 'Shown' : 'Draft')));
    });
    $('list').replaceChildren(...(mine.length ? [bar, ...rows] : [el('p', { class: 'cc-muted', style: 'padding:var(--s3);margin:0' }, `No homemade ${kind === 'feat' ? 'feats' : 'backgrounds'} yet.`)]));
  }

  async function removeSelected() {
    const names = items.filter((x) => selected.has(x.id)).map((x) => x.name);
    if (!names.length || !confirm(`Delete ${names.length} homemade item(s)?\n\n${names.join('\n')}`)) return;
    let done = 0;
    for (const sid of [...selected]) {
      try { await api('DELETE', `/api/homebrew/${sid}`); done++; selected.delete(sid); } catch (err) { showMsg($('msg'), err.message, 'err'); }
    }
    if (current && !items.some((x) => x.id === current.id && !names.includes(x.name))) current = null;
    await load();
    renderAll();
    showMsg($('msg'), `Deleted ${done} item(s).`, 'ok');
  }

  function renderForm() {
    const f = $('form');
    if (!current) { f.replaceChildren(el('p', { class: 'cc-muted' }, 'Choose an item, or press New.')); return; }
    const parts = [el('h2', null, current.id ? current.name || 'Untitled' : `New ${kind}`)];
    if (current.needsDetails) {
      parts.push(el('p', { class: 'cc-msg' }, 'Added from a char-sheet character: the sheet only had its name. Fill in the details and save; it stays hidden from players until you show it.'));
    }
    if (kind === 'background') {
      const featSel = el('select', null, el('option', { value: '' }, 'Choose an origin feat'),
        ...originFeats.map((x, i) => el('option', { value: String(i), selected: current.feat && current.feat.name === x.name && current.feat.source === x.source ? true : null }, `${x.name} (${x.homemade ? 'homemade' : x.source})`)));
      featSel.addEventListener('change', () => { const x = originFeats[Number(featSel.value)]; current.feat = x ? { name: x.name, source: x.source } : null; });
      const skillSel = (i) => {
        const s = el('select', null, el('option', { value: '' }, 'Choose a skill'), ...skills.map((n) => el('option', { value: n, selected: current.skills[i] === n ? true : null }, n)));
        s.addEventListener('change', () => { current.skills[i] = s.value; current.skills = current.skills.filter(Boolean); });
        return s;
      };
      parts.push(
        el('div', { class: 'cc-form-grid' }, field('Name', input('name', { maxlength: '100' })), field('Origin feat', featSel), field('Tool proficiency', input('tool'))),
        el('div', { class: 'cc-field' }, `Ability scores: pick 3 (${current.abilities.length} picked)`, chips(AB, current.abilities, 3, renderForm)),
        el('div', { class: 'cc-field' }, 'Skill proficiencies: pick 2', el('div', { class: 'cc-form-grid' }, skillSel(0), skillSel(1))),
        field('Starting equipment (or 50 GP)', area('equipment', 2)),
        field('Description', area('description', 3)));
    } else {
      const cat = el('select', null, ...CATS.map(([id, l]) => el('option', { value: id, selected: current.category === id ? true : null }, l)));
      cat.addEventListener('change', () => { current.category = cat.value; });
      const rep = el('input', { type: 'checkbox', checked: current.repeatable ? true : null, style: 'width:20px;height:20px;accent-color:var(--arc)' });
      rep.addEventListener('change', () => { current.repeatable = rep.checked; });
      parts.push(
        el('div', { class: 'cc-form-grid' }, field('Name', input('name', { maxlength: '100' })), field('Category', cat), field('Prerequisite', input('prerequisite', { placeholder: 'e.g. Strength or Dexterity 13' }))),
        el('div', { class: 'cc-field' }, 'Ability score increase: +1 to one of (optional)', chips(AB, current.abilityIncrease, 6, renderForm)),
        el('label', { style: 'display:flex;align-items:center;gap:10px' }, rep, 'Repeatable (can be taken more than once)'),
        field('Benefits', area('benefits', 5)));
    }
    const shown = el('input', { type: 'checkbox', checked: current.shown ? true : null, style: 'width:20px;height:20px;accent-color:var(--arc)' });
    shown.addEventListener('change', () => { current.shown = shown.checked; });
    parts.push(
      el('div', { class: 'cc-bar' }, el('label', { style: 'display:flex;align-items:center;gap:10px' }, shown, 'Show to players in this campaign'),
        el('span', { class: 'cc-muted cc-small' }, kind === 'background'
          ? 'Players see it in character creation, Background step, marked "Homemade".'
          : 'Origin feats: through backgrounds. Other feats: offered at level up when the level and prerequisite fit.')),
      el('div', { class: 'cc-actions', style: 'justify-content:space-between' },
        current.id ? el('button', { type: 'button', class: 'lt-btn lt-btn-danger', onclick: remove }, 'Delete') : el('span'),
        el('button', { type: 'submit', class: 'lt-btn lt-btn-primary' }, 'Save')));
    f.replaceChildren(...parts);
  }

  function renderAll() {
    for (const t of document.querySelectorAll('[role="tab"]')) t.setAttribute('aria-selected', String(t.dataset.kind === kind));
    renderList();
    renderForm();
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
      try {
        const saved = current.id ? await api('PUT', `/api/homebrew/${current.id}`, current) : await api('POST', '/api/homebrew', current);
        await load();
        current = JSON.parse(JSON.stringify(saved));
        renderAll();
        showMsg($('msg'), 'Saved.', 'ok');
      } catch (err) { showMsg($('msg'), err.message, 'err'); }
    });
  }

  async function remove() {
    if (!confirm(`Delete ${current.name}?`)) return;
    try { await api('DELETE', `/api/homebrew/${current.id}`); await load(); current = null; renderAll(); showMsg($('msg'), 'Deleted.', 'ok'); }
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
