// Written by Irmak Hakman — 2026-12-08 17:53
// Campaign settings page (DM): HP method, ability score methods, multiclassing, feats, allowed books. One-of-many
// settings are radios, on/off settings are switches; a Save bar appears at the bottom only when something changed.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  let s = null;        // what is on screen
  let saved = null;    // what the server has
  let books = [];
  let isDm = false;

  const copy = (x) => JSON.parse(JSON.stringify(x));
  // A one-of-many choice: the whole row is the tap target, the dot shows which one is chosen.
  const radio = (checked, label, sub, onclick) => el('button', { type: 'button', class: 'cc-choice cc-radio', role: 'radio', 'aria-checked': String(checked), onclick },
    el('span', { class: 'cc-dot', 'aria-hidden': 'true' }), el('span', { class: 'cc-choice-text' }, el('strong', null, label), sub ? el('small', null, sub) : null));
  // An on/off setting: a switch at the end of the row.
  const toggle = (on, label, sub, onclick) => el('button', { type: 'button', class: 'cc-choice cc-switch', role: 'switch', 'aria-checked': String(on), onclick },
    el('span', { class: 'cc-choice-text' }, el('strong', null, label), sub ? el('small', null, sub) : null), el('span', { class: 'cc-knob', 'aria-hidden': 'true' }));

  const allowedOf = (x) => x.allowedBooks || books.map((b) => b.code);
  // How many settings differ from what is saved (each book counts once).
  function changes() {
    if (!s || !saved) return 0;
    let n = 0;
    if (s.hpMethod !== saved.hpMethod) n++;
    for (const k of ['standardArray', 'pointBuy', 'rolled']) if (!!s.abilityMethods[k] !== !!saved.abilityMethods[k]) n++;
    if (!!s.multiclass !== !!saved.multiclass) n++;
    if (!!s.feats !== !!saved.feats) n++;
    if (!!s.rareLanguages !== !!saved.rareLanguages) n++;
    if (!!s.playerRestart !== !!saved.playerRestart) n++;
    const a = new Set(allowedOf(s)), b = new Set(allowedOf(saved));
    for (const x of books) if (a.has(x.code) !== b.has(x.code)) n++;
    return n;
  }

  function render() {
    $('hp').replaceChildren(...[
      ['average', 'Average (default)', 'The hit die’s average plus Constitution.'],
      ['roll', 'Roll', 'Roll the hit die each level, plus Constitution.'],
      ['choose', 'Player chooses', 'Average or roll, at each level up.'],
    ].map(([id, l, t]) => radio(s.hpMethod === id, l, t, () => { s.hpMethod = id; render(); })));

    $('methods').replaceChildren(...[
      ['standardArray', 'Standard array', '15, 14, 13, 12, 10, 8'],
      ['pointBuy', 'Point buy', '27 points, scores 8 to 15'],
      ['rolled', 'Rolled', '4d6, drop the lowest, six times'],
    ].map(([id, l, t]) => toggle(!!s.abilityMethods[id], l, t, () => {
      const next = { ...s.abilityMethods, [id]: !s.abilityMethods[id] };
      if (next.standardArray || next.pointBuy || next.rolled) { s.abilityMethods = next; render(); } else window.CC.toast('Keep at least one method on.', 'err');
    })));

    $('toggles').replaceChildren(
      toggle(!!s.multiclass, 'Multiclassing', 'A level in a second class, when the ability requirements are met.', () => { s.multiclass = !s.multiclass; render(); }),
      toggle(!!s.feats, 'Feats at level up', 'A feat instead of an Ability Score Improvement. Origin feats always apply.', () => { s.feats = !s.feats; render(); }),
      toggle(!!s.rareLanguages, 'Rare languages at creation', 'The rules give Common and two standard languages. On: rare ones (Abyssal, Celestial, Sylvan…) may be chosen too.', () => { s.rareLanguages = !s.rareLanguages; render(); }),
      toggle(!!s.playerRestart, 'Players may start over from level 1', 'A player can build their own character again from level 1 (a full backup is kept first). The DM always can.', () => { s.playerRestart = !s.playerRestart; render(); }));

    const allowed = allowedOf(s);
    $('books').replaceChildren(...(books.length ? books.map((b) => toggle(allowed.includes(b.code), b.name, b.code, () => {
      const set = new Set(allowed);
      if (set.has(b.code)) set.delete(b.code); else set.add(b.code);
      s.allowedBooks = books.map((x) => x.code).filter((c) => set.has(c));
      render();
    })) : [el('p', { class: 'cc-muted' }, 'No books imported yet.')]));

    // The Save bar: only while something is changed.
    const n = changes();
    $('savebar').hidden = !isDm || !n;
    $('changed').textContent = `${n} change${n === 1 ? '' : 's'} not saved`;
  }

  // Leaving with unsaved changes asks first.
  window.addEventListener('beforeunload', (e) => { if (changes()) { e.preventDefault(); e.returnValue = ''; } });

  page({ active: 'settings' }).then(async (user) => {
    if (!user) return;
    isDm = user.role === 'dm';
    if (!isDm) showMsg($('msg'), 'Only the DM can change campaign settings.', 'err');
    try {
      const [cur, list] = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/books')]);
      books = list;
      // A book removed since these settings were saved is dropped, so Save works without touching the book list.
      if (Array.isArray(cur.settings.allowedBooks)) cur.settings.allowedBooks = cur.settings.allowedBooks.filter((c) => books.some((b) => b.code === c));
      saved = copy(cur.settings);
      s = copy(cur.settings);
      render();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
    $('undo').addEventListener('click', () => { s = copy(saved); render(); });
    $('save').addEventListener('click', () => window.CC.busy($('save'), async () => {
      try {
        const out = await api('PUT', '/api/settings', s);
        saved = copy(out.settings);
        s = copy(out.settings);
        render();
        window.CC.toast('Settings saved.');
      } catch (err) {
        showMsg($('msg'), err.message, 'err');
      }
    }));
  });
})();
