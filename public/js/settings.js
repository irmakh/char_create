// Written by Irmak Hakman — 2026-11-20 15:58
// Campaign settings page (DM): HP method, ability score methods, multiclassing, feats, allowed books.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  let s = null;
  let books = [];

  const opt = (pressed, label, sub, onclick, role) => el('button', {
    type: 'button', class: 'cc-opt', role: role || null,
    [role === 'radio' || role === 'checkbox' ? 'aria-checked' : 'aria-pressed']: String(pressed), onclick,
  }, el('strong', null, label), el('small', null, sub));

  function render() {
    $('hp').replaceChildren(...[
      ['average', 'Average (default)', 'Fixed average of the hit die plus Constitution.'],
      ['roll', 'Roll', 'Roll the hit die each level, plus Constitution.'],
      ['choose', 'Player chooses', 'Average or roll, picked at each level up.'],
    ].map(([id, l, t]) => opt(s.hpMethod === id, l, t, () => { s.hpMethod = id; render(); }, 'radio')));

    $('methods').replaceChildren(...[
      ['standardArray', 'Standard array', '15, 14, 13, 12, 10, 8'],
      ['pointBuy', 'Point buy', '27 points, scores 8 to 15'],
      ['rolled', 'Rolled', '4d6, drop the lowest, six times'],
    ].map(([id, l, t]) => opt(s.abilityMethods[id], l, t, () => {
      const next = { ...s.abilityMethods, [id]: !s.abilityMethods[id] };
      if (next.standardArray || next.pointBuy || next.rolled) { s.abilityMethods = next; render(); }
    }, 'checkbox')));

    $('toggles').replaceChildren(
      opt(s.multiclass, 'Multiclassing', 'Characters can take levels in a second class when they meet the ability requirements.', () => { s.multiclass = !s.multiclass; render(); }, 'checkbox'),
      opt(s.feats, 'Feats at level up', 'At Ability Score Improvement levels, another feat can be taken instead. Origin feats always apply.', () => { s.feats = !s.feats; render(); }, 'checkbox'));

    const allowed = s.allowedBooks || books.map((b) => b.code);
    $('books').replaceChildren(...(books.length ? books.map((b) => opt(allowed.includes(b.code), b.code, b.name, () => {
      const set = new Set(allowed);
      if (set.has(b.code)) set.delete(b.code); else set.add(b.code);
      s.allowedBooks = books.map((x) => x.code).filter((c) => set.has(c));
      render();
    }, 'checkbox')) : [el('p', { class: 'cc-muted' }, 'No books imported yet.')]));
  }

  page({ active: 'settings' }).then(async (user) => {
    if (!user) return;
    if (user.role !== 'dm') { showMsg($('msg'), 'Only the DM can change campaign settings.', 'err'); $('save').disabled = true; }
    try {
      const [cur, list] = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/books')]);
      s = cur.settings;
      books = list;
      // A book removed since these settings were saved is dropped, so Save works without touching the book list.
      if (Array.isArray(s.allowedBooks)) s.allowedBooks = s.allowedBooks.filter((c) => books.some((b) => b.code === c));
      render();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
    $('save').addEventListener('click', () => window.CC.busy($('save'), async () => {
      try {
        const out = await api('PUT', '/api/settings', s);
        s = out.settings;
        render();
        showMsg($('msg'), 'Settings saved.', 'ok');
      } catch (err) {
        showMsg($('msg'), err.message, 'err');
      }
    }));
  });
})();
