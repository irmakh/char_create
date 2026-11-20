// Written by Irmak Hakman — 2026-11-20 09:57
// History page: a character's versions (newest first), what each holds, and restore (here, or here and in
// char-sheet). The DM can delete versions.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('id');
  const open = new Set();
  const cache = {};
  let user = null;

  const when = (iso) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  function detail(full) {
    const items = [];
    const c = full.character;
    if (c) {
      items.push(['Character Creator copy', `${(c.classes || []).map((k) => `${k.name} ${k.level}${k.subclass ? ` (${k.subclass.name})` : ''}`).join(' / ') || '–'}`]);
      items.push(['Max HP', String((c.derived && c.derived.hpMax) || '–')]);
      if (c.abilities && c.abilities.scores) items.push(['Scores', Object.entries(c.abilities.scores).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(' · ')]);
      if ((c.feats || []).length) items.push(['Feats', c.feats.map((f) => f.name).join(', ')]);
    } else items.push(['Character Creator copy', 'none (not in Character Creator yet)']);
    const s = full.sheet;
    if (s) {
      items.push(['char-sheet sheet', [s.class, s.level ? `level ${s.level}` : '', s.species].filter(Boolean).join(' · ') || '(no class or level on it)']);
      items.push(['Sheet HP', `${s.hpcur ?? '–'} / ${s.hpmax ?? '–'}`]);
      const coins = ['pp2', 'gp', 'sp', 'cp'].filter((k) => s[k]).map((k) => `${s[k]} ${k === 'pp2' ? 'pp' : k}`).join(', ');
      if (coins) items.push(['Coins', coins]);
      let n = 0; try { n = JSON.parse(s._items || '[]').length; } catch { n = 0; }
      items.push(['Items on the sheet', String(n)]);
    } else items.push(['char-sheet sheet', 'not saved in this version']);
    if (full.pictures) items.push(['Pictures', full.pictures.length ? full.pictures.map((p) => `${p.name}${p.isPortrait ? ' (portrait)' : ''}${p.missing ? ' (already missing in char-sheet)' : ''}`).join(', ') : 'none']);
    if (!full.complete) items.push(['Incomplete', 'Saved before complete backups: the char-sheet sheet or its pictures are missing, so this version cannot restore char-sheet.']);
    return el('div', { class: 'hv-detail' }, items.map(([k, v]) => el('div', null, el('span', null, k), el('strong', null, v))));
  }

  async function toggle(v) {
    if (open.has(v.id)) open.delete(v.id);
    else {
      open.add(v.id);
      if (!cache[v.id]) cache[v.id] = await api('GET', `/api/characters/${encodeURIComponent(id)}/versions/${v.id}`);
    }
    load();
  }

  async function restore(v, toCharsheet) {
    const text = toCharsheet
      ? `Restore everything to ${when(v.at)}?\n\nBoth the Character Creator copy and the char-sheet sheet go back to that moment: current and max HP, items, coins, notes, stats and pictures. Changes made since are undone. The current state is saved as a version first, so this can be undone.`
      : `Restore only the Character Creator copy to ${when(v.at)}?\n\nThe char-sheet sheet does NOT change: current HP, items, coins and notes stay as they are now. Sending to char-sheet later writes stats and max HP, but not current HP. To put everything back, use "Restore everything" instead.`;
    if (!confirm(text)) return;
    try {
      const out = await api('POST', `/api/characters/${encodeURIComponent(id)}/versions/${v.id}/restore`, { charsheet: toCharsheet });
      if (toCharsheet && out.mismatches && out.mismatches.length) {
        showMsg($('msg'), `Restored, but char-sheet now shows something different for: ${out.mismatches.map((m) => `${m.key} (backup ${m.backup || '–'}, now ${m.now || '–'})`).join(', ')}. An open sheet or the DM table may have saved over it; restore again once they are closed.`, 'err');
      } else {
        showMsg($('msg'), toCharsheet ? 'Everything restored: Character Creator and char-sheet match the backup (checked).' : 'Character Creator copy restored. char-sheet was not changed.', 'ok');
      }
      load();
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  const picked = new Set();
  async function removeMany(list) {
    const chosen = list.filter((v) => picked.has(v.id));
    if (!chosen.length || !confirm(`Delete ${chosen.length} version(s)? This cannot be undone.\n\n${chosen.map((v) => `${when(v.at)} · ${v.reason}`).join('\n')}`)) return;
    let done = 0;
    for (const v of chosen) {
      try { await api('DELETE', `/api/characters/${encodeURIComponent(id)}/versions/${v.id}`); done++; picked.delete(v.id); } catch (err) { showMsg($('msg'), err.message, 'err'); }
    }
    showMsg($('msg'), `Deleted ${done} version(s).`, 'ok');
    load();
  }

  async function remove(v) {
    if (!confirm(`Delete the version of ${when(v.at)}? This cannot be undone.`)) return;
    try { await api('DELETE', `/api/characters/${encodeURIComponent(id)}/versions/${v.id}`); load(); }
    catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  async function load() {
    try {
      const list = await api('GET', `/api/characters/${encodeURIComponent(id)}/versions`);
      if (!list.length) {
        $('list').replaceChildren(el('div', { class: 'hv-row cc-muted' }, 'No versions yet. One is saved before the next change to this character.'));
        return;
      }
      const isDm = user.role === 'dm';
      for (const sid of [...picked]) if (!list.some((v) => v.id === sid)) picked.delete(sid);
      const all = el('input', { type: 'checkbox', 'aria-label': 'Select all versions', checked: list.length && picked.size === list.length ? true : null, style: 'width:20px;height:20px;accent-color:var(--arc)' });
      all.addEventListener('change', () => { picked.clear(); if (all.checked) list.forEach((v) => picked.add(v.id)); load(); });
      const bar = isDm ? el('div', { class: 'hv-row', style: 'flex-direction:row;align-items:center;gap:var(--s3)' },
        all, el('span', { class: 'cc-small cc-muted', style: 'flex:1' }, picked.size ? `${picked.size} selected` : 'Select all'),
        el('button', { type: 'button', class: 'lt-btn lt-btn-danger', disabled: picked.size ? null : true, onclick: () => removeMany(list) }, 'Delete selected')) : null;
      const box = (v) => {
        if (!isDm) return null;
        const cb = el('input', { type: 'checkbox', 'aria-label': `Select version of ${when(v.at)}`, checked: picked.has(v.id) ? true : null, style: 'width:20px;height:20px;accent-color:var(--arc)' });
        cb.addEventListener('change', () => { if (cb.checked) picked.add(v.id); else picked.delete(v.id); load(); });
        return cb;
      };
      $('list').replaceChildren(...(bar ? [bar] : []), ...list.map((v) => el('div', { class: 'hv-row' },
        el('div', { class: 'hv-top' },
          box(v),
          el('span', { class: 'hv-when' }, when(v.at)),
          el('span', { class: 'hv-what' }, el('strong', null, v.reason),
            el('span', { class: 'cc-muted cc-small' }, [v.level ? `Level ${v.level}` : '', v.summary, v.actor ? `by ${v.actor}` : ''].filter(Boolean).join(' · '))),
          el('span', { class: 'cc-actions' },
            v.complete ? el('span', { class: 'cc-chip ok', title: 'Character Creator copy, the whole char-sheet sheet and its pictures' }, `Complete${v.pictures ? ` · ${v.pictures} picture${v.pictures === 1 ? '' : 's'}` : ''}`)
              : el('span', { class: 'cc-chip', style: 'border-color:var(--blood);color:var(--blood)', title: 'Saved before complete backups: the char-sheet sheet or its pictures are missing' }, 'Incomplete'))),
        el('div', { class: 'cc-actions' },
          el('button', { type: 'button', class: 'lt-btn-quiet', 'aria-expanded': String(open.has(v.id)), onclick: () => toggle(v) }, open.has(v.id) ? 'Hide' : 'Show'),
          v.complete && v.hasSheet ? el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => restore(v, true) }, 'Restore everything') : null,
          v.hasCc ? el('button', { type: 'button', class: 'lt-btn', onclick: () => restore(v, false) }, 'Restore only the Character Creator copy') : null,
          user.role === 'dm' ? el('button', { type: 'button', class: 'lt-btn lt-btn-danger', onclick: () => remove(v) }, 'Delete') : null),
        open.has(v.id) && cache[v.id] ? detail(cache[v.id]) : null)));
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  page({ active: 'characters' }).then(async (u) => {
    user = u;
    if (!user) return;
    if (!id) { showMsg($('msg'), 'No character chosen.', 'err'); return; }
    if (user.role !== 'dm') {
      document.querySelector('main').replaceChildren(el('h1', null, 'History'), el('p', { class: 'cc-msg' }, 'Only the DM can see a character’s history.'), el('a', { href: '/', class: 'lt-btn' }, 'Back to characters'));
      return;
    }
    try {
      const cur = await api('GET', `/api/characters/${encodeURIComponent(id)}`);
      if (cur.character) $('title').textContent = `History of ${cur.character.name}`;
    } catch { /* title stays */ }
    $('save-now').addEventListener('click', async () => {
      try {
        const before = (await api('GET', `/api/characters/${encodeURIComponent(id)}/versions`)).length;
        await api('POST', `/api/characters/${encodeURIComponent(id)}/versions`);
        const after = (await api('GET', `/api/characters/${encodeURIComponent(id)}/versions`)).length;
        showMsg($('msg'), after > before ? 'Version saved.' : 'Nothing changed since the last version, so no new one was needed.', 'ok');
        load();
      } catch (err) { showMsg($('msg'), err.message, 'err'); }
    });
    load();
  });
})();
