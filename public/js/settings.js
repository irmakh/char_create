// Written by Irmak Hakman — 2026-12-11 18:50
// Campaign settings page (DM): HP method, ability score methods, multiclassing, feats, allowed books. HP is a segmented
// control, methods and books are check chips, options are switches. A save bar shows what changed; "Review and save"
// shows every change in the confirmation window before anything is saved.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  let s = null;        // what is on screen
  let saved = null;    // what the server has
  let books = [];
  let isDm = false;

  const copy = (x) => JSON.parse(JSON.stringify(x));
  const HP = [
    ['average', 'Average', 'The hit die’s average plus Constitution, every level. The default.'],
    ['roll', 'Roll', 'Roll the hit die each level, plus Constitution (minimum 1).'],
    ['choose', 'Player chooses', 'Average or roll, chosen at each level up.'],
  ];
  const METHODS = [
    ['standardArray', 'Standard array', '15, 14, 13, 12, 10, 8'],
    ['pointBuy', 'Point buy', '27 points, scores 8 to 15'],
    ['rolled', 'Rolled', '4d6, drop the lowest, six times'],
  ];
  const OPTIONS = [
    ['multiclass', 'Multiclassing', 'A level in a second class, when the ability requirements are met.'],
    ['feats', 'Feats at level up', 'A feat instead of an Ability Score Improvement. Origin feats always apply.'],
    ['rareLanguages', 'Rare languages at creation', 'The rules give Common and two standard languages. On: rare ones (Abyssal, Celestial, Sylvan…) may be chosen too.'],
    ['playerRestart', 'Players may start over from level 1', 'A player can build their own character again from level 1 (a full backup is kept first). The DM always can.'],
  ];
  const onOff = (v) => (v ? 'On' : 'Off');

  // A check chip (ability methods, books): the whole chip is the tap target.
  const check = (on, label, title, onclick) => el('button', { type: 'button', class: 'cc-check', role: 'checkbox', 'aria-checked': String(on), title, onclick },
    el('span', { class: 'cc-box', 'aria-hidden': 'true' }), label);
  // An on/off setting: a switch at the end of the row.
  const toggle = (on, label, sub, onclick) => el('button', { type: 'button', class: 'cc-switch', role: 'switch', 'aria-checked': String(on), onclick },
    el('span', { class: 'cc-switch-text' }, el('strong', null, label), sub ? el('small', null, sub) : null), el('span', { class: 'cc-knob', 'aria-hidden': 'true' }));

  const allowedOf = (x) => x.allowedBooks || books.map((b) => b.code);
  // Every setting that differs from what is saved: { label, before, after } (each book counts once).
  function changes() {
    if (!s || !saved) return [];
    const out = [];
    const name = (list, id) => (list.find((x) => x[0] === id) || [null, id])[1];
    if (s.hpMethod !== saved.hpMethod) out.push({ label: 'Hit points on level up', before: name(HP, saved.hpMethod), after: name(HP, s.hpMethod) });
    for (const [k, l] of METHODS) if (!!s.abilityMethods[k] !== !!saved.abilityMethods[k]) out.push({ label: l, before: onOff(saved.abilityMethods[k]), after: onOff(s.abilityMethods[k]) });
    for (const [k, l] of OPTIONS) if (!!s[k] !== !!saved[k]) out.push({ label: l, before: onOff(saved[k]), after: onOff(s[k]) });
    const a = new Set(allowedOf(s)), b = new Set(allowedOf(saved));
    for (const x of books) if (a.has(x.code) !== b.has(x.code)) out.push({ label: `${x.name} (${x.code})`, before: b.has(x.code) ? 'Allowed' : 'Not allowed', after: a.has(x.code) ? 'Allowed' : 'Not allowed' });
    return out;
  }

  function render() {
    $('hp').replaceChildren(...HP.map(([id, l]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(s.hpMethod === id), disabled: isDm ? null : true,
      onclick: () => { s.hpMethod = id; render(); } }, l)));
    $('hp-why').textContent = (HP.find((x) => x[0] === s.hpMethod) || HP[0])[2];

    $('methods').replaceChildren(...METHODS.map(([id, l, t]) => check(!!s.abilityMethods[id], l, t, () => {
      if (!isDm) return;
      const next = { ...s.abilityMethods, [id]: !s.abilityMethods[id] };
      if (next.standardArray || next.pointBuy || next.rolled) { s.abilityMethods = next; render(); } else window.CC.toast('Keep at least one method on.', 'err');
    })));
    const on = METHODS.filter(([id]) => s.abilityMethods[id]);
    $('ab-why').textContent = `Players choose among: ${on.map(([, l, t]) => `${l} (${t})`).join('; ')}. Keep at least one.`;

    $('toggles').replaceChildren(...OPTIONS.map(([k, l, t]) => toggle(!!s[k], l, t, () => { if (!isDm) return; s[k] = !s[k]; render(); })));

    const allowed = allowedOf(s);
    $('books').replaceChildren(...(books.length ? books.map((b) => check(allowed.includes(b.code), b.name, b.code, () => {
      if (!isDm) return;
      const set = new Set(allowed);
      if (set.has(b.code)) set.delete(b.code); else set.add(b.code);
      s.allowedBooks = books.map((x) => x.code).filter((c) => set.has(c));
      render();
    })) : [el('p', { class: 'cc-muted', style: 'margin:0' }, 'No books imported yet.')]));

    // The save bar: only while something is changed, naming what.
    const list = changes();
    const n = list.length;
    $('savebar').hidden = !isDm || !n;
    $('changed').textContent = `${n} change${n === 1 ? '' : 's'} not saved:`;
    $('changed-what').textContent = list.map((c) => c.label).join(', ');
  }

  // Leaving with unsaved changes asks first.
  window.addEventListener('beforeunload', (e) => { if (changes().length) { e.preventDefault(); e.returnValue = ''; } });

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
      const rows = changes();
      if (!rows.length) return;
      const ok = await window.CC.confirmChanges({
        title: 'Save campaign settings?',
        intro: 'Nothing has been saved yet. New characters and the next level ups use these rules.',
        sections: [{ heading: 'Campaign settings', rows, cols: ['Setting', 'Now', 'After saving'] },
          { heading: 'Characters', note: 'Characters already built do not change.' }],
        confirmText: 'Save settings',
      });
      if (!ok) return;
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
