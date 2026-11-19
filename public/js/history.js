// Written by Irmak Hakman — 2026-11-19 22:30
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
      ? `Restore the version of ${when(v.at)} here AND in char-sheet?\n\nThe char-sheet sheet goes back to how it was then: changes made in char-sheet since (HP, items, coins, notes) are undone too. The current state is saved as a version first.`
      : `Restore Character Creator's copy to the version of ${when(v.at)}? char-sheet is not changed. The current state is saved as a version first.`;
    if (!confirm(text)) return;
    try {
      await api('POST', `/api/characters/${encodeURIComponent(id)}/versions/${v.id}/restore`, { charsheet: toCharsheet });
      showMsg($('msg'), toCharsheet ? 'Restored here and in char-sheet.' : 'Restored in Character Creator. Send it to char-sheet when you are ready.', 'ok');
      load();
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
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
      $('list').replaceChildren(...list.map((v) => el('div', { class: 'hv-row' },
        el('div', { class: 'hv-top' },
          el('span', { class: 'hv-when' }, when(v.at)),
          el('span', { class: 'hv-what' }, el('strong', null, v.reason),
            el('span', { class: 'cc-muted cc-small' }, [v.level ? `Level ${v.level}` : '', v.summary, v.actor ? `by ${v.actor}` : ''].filter(Boolean).join(' · '))),
          el('span', { class: 'cc-actions' },
            v.hasCc ? el('span', { class: 'cc-chip' }, 'Copy here') : null,
            v.hasSheet ? el('span', { class: 'cc-chip ok' }, 'char-sheet sheet') : null)),
        el('div', { class: 'cc-actions' },
          el('button', { type: 'button', class: 'lt-btn-quiet', 'aria-expanded': String(open.has(v.id)), onclick: () => toggle(v) }, open.has(v.id) ? 'Hide' : 'Show'),
          el('button', { type: 'button', class: 'lt-btn', onclick: () => restore(v, false) }, 'Restore here'),
          v.hasSheet ? el('button', { type: 'button', class: 'lt-btn', onclick: () => restore(v, true) }, 'Restore here and in char-sheet') : null,
          user.role === 'dm' ? el('button', { type: 'button', class: 'lt-btn lt-btn-danger', onclick: () => remove(v) }, 'Delete') : null),
        open.has(v.id) && cache[v.id] ? detail(cache[v.id]) : null)));
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  page({ active: 'characters' }).then(async (u) => {
    user = u;
    if (!user) return;
    if (!id) { showMsg($('msg'), 'No character chosen.', 'err'); return; }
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
