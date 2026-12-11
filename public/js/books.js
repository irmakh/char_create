// Written by Irmak Hakman — 2026-12-11 21:55
// Books: what is imported (every DM sees it), and, for the admin only, the 2024 books 5etools has now and import / remove.
// Layout: the imported books as a table with coloured spines; the admin's aside checks 5etools, picks books and imports
// them one by one (after the confirmation window) with a progress card.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const TYPE_LABEL = {
    class: 'Classes', subclass: 'Subclasses', classFeature: 'Class features', subclassFeature: 'Subclass features',
    species: 'Species', subspecies: 'Lineages', background: 'Backgrounds', feat: 'Feats', spell: 'Spells',
    item: 'Items', baseItem: 'Base items', optionalFeature: 'Optional features', language: 'Languages', skill: 'Skills',
  };
  let isAdmin = false;
  let imported = [];
  let avail = null;          // the last 5etools check
  const picked = new Set();  // codes chosen to import
  let progress = null;       // { done, total, now, results: [] } while importing (and after, until the next pick)

  // Spine colour: core 2024 books amber, adventures grey, Unearthed Arcana dashed.
  const spine = (b) => el('span', { class: `bk-spine${b.kind === 'ua' || /^UA/.test(b.code) ? ' ua' : b.kind === 'adventure' ? ' b2' : ''}`, 'aria-hidden': 'true' });

  function drawImported() {
    $('imported').replaceChildren(...(imported.length
      ? imported.map((b) => el('tr', null,
        el('td', null, el('div', { class: 'bk-name' }, spine(b),
          el('span', null, el('strong', null, b.name), el('small', null, b.code),
            b.types && b.types.length ? el('span', { class: 'bk-types', title: b.types.map((t) => TYPE_LABEL[t] || t).join(', ') }, b.types.map((t) => TYPE_LABEL[t] || t).join(' · ')) : null))),
        el('td', null, String(b.entityCount), el('span', { class: 'bk-unit' }, b.entityCount === 1 ? ' entry' : ' entries')),
        el('td', null, b.published || '?'),
        el('td', null, (b.importedAt || '').slice(0, 10)),
        el('td', null, isAdmin ? el('div', { class: 'cc-actions', style: 'justify-content:flex-end;flex-wrap:nowrap' },
          el('button', { type: 'button', class: 'lt-btn cc-btn-sm', onclick: () => runImports([b]) }, 'Re-import'),
          el('button', { type: 'button', class: 'lt-btn cc-btn-sm lt-btn-danger', onclick: () => removeBook(b) }, 'Remove')) : null)))
      : [el('tr', null, el('td', { colspan: '5', class: 'cc-muted' }, isAdmin ? 'No books yet. Check 5etools and import the 2024 Player’s Handbook first.' : 'No books imported yet. The admin imports them.'))]));
  }

  // The aside: the admin's import card (and the progress card while importing); a DM sees who imports books.
  function drawSide() {
    if (!isAdmin) {
      $('side').replaceChildren(el('div', { class: 'cc-card' },
        el('h2', null, 'Importing books'),
        el('p', { class: 'cc-muted', style: 'margin:0' }, 'Only the admin imports and removes books. Choose which ones your campaign allows in Campaign settings.'),
        el('a', { class: 'lt-btn', href: '/settings' }, 'Campaign settings')));
      return;
    }
    const cards = [];
    if (progress) {
      const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
      cards.push(el('div', { class: 'cc-card', 'aria-live': 'polite' },
        el('h2', null, progress.now ? `Importing ${progress.now}…` : 'Import finished'),
        el('div', { class: `cc-progress${progress.now ? ' busy' : ''}`, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(progress.total), 'aria-valuenow': String(progress.done) },
          el('div', { style: `width:${progress.now ? 40 : pct}%` })),
        el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, `${progress.done} of ${progress.total} done`),
        progress.results.length ? el('ul', { class: 'cc-diff' }, progress.results.map((r) => el('li', null,
          el('span', { class: 'k' }, r.code), el('span', { class: r.ok ? 'now' : 'was', style: r.ok ? null : 'color:var(--blood);text-decoration:none' }, r.text)))) : null));
    }
    if (!avail) {
      cards.push(el('div', { class: 'cc-card' },
        el('h2', null, 'Import from 5etools'),
        el('p', { class: 'cc-muted', style: 'margin:0' }, 'See which 2024 books and Unearthed Arcana playtests 5etools has now, then pick the ones to import.'),
        el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: (e) => window.CC.busy(e.currentTarget, check) }, 'Check 5etools for books')));
    } else {
      const books = avail.books;
      const fresh = books.filter((b) => !b.imported);
      const n = picked.size;
      cards.push(el('div', { class: 'cc-card' },
        el('h2', null, 'Import from 5etools'),
        el('p', { class: 'cc-muted cc-small', style: 'margin:0' }, `Checked ${new Date(avail.checkedAt).toLocaleString()}. ${fresh.length} not imported yet.`),
        el('div', { class: 'bk-picks', role: 'group', 'aria-label': 'Books to import' }, books.map((b) => el('button', {
          type: 'button', class: 'bk-pick', role: 'checkbox', 'aria-checked': String(picked.has(b.code)),
          onclick: () => { if (picked.has(b.code)) picked.delete(b.code); else picked.add(b.code); drawSide(); },
        }, el('span', { class: 'cc-box', 'aria-hidden': 'true' }),
        el('span', null, el('strong', null, `${b.name}`),
          el('small', null, `${b.code} · ${b.kind === 'adventure' ? 'Adventure' : b.kind === 'ua' ? 'Unearthed Arcana (playtest)' : 'Book'} · ${b.published}${b.imported ? ' · imported (re-import)' : ''}`))))),
        el('button', { type: 'button', class: 'lt-btn lt-btn-primary', disabled: n && !(progress && progress.now) ? null : true,
          onclick: () => runImports(books.filter((b) => picked.has(b.code))) }, n ? `Import ${n} book${n === 1 ? '' : 's'}` : 'Pick books to import'),
        el('details', { class: 'cc-how' }, el('summary', null, 'Which books are listed'),
          el('p', null, `2024 = published on or after ${avail.threshold} (the 2024 Player’s Handbook). `
            + (avail.universesBeyondKnown ? `Left out as Universes Beyond: ${avail.excluded.join(', ') || 'none'}.` : 'Could not read 5etools’ Universes Beyond list.')),
          el('p', null, avail.uaKnown ? 'Unearthed Arcana documents are playtest material: they may change or never be printed.' : 'Could not read 5etools’ Unearthed Arcana list.'))));
    }
    $('side').replaceChildren(...cards);
  }

  async function loadImported() {
    imported = await api('GET', '/api/books');
    window.CC.setCount('books', imported.length);
    drawImported();
  }

  async function check() {
    showMsg($('msg'), '');
    try {
      avail = await api('GET', '/api/books/available');
      // Nothing preselected: the admin picks.
      for (const c of [...picked]) if (!avail.books.some((b) => b.code === c)) picked.delete(c);
      drawSide();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  // Import (or re-import) books one at a time, after the confirmation window.
  async function runImports(books) {
    if (!books.length || (progress && progress.now)) return;
    const ok = await window.CC.confirmChanges({
      title: books.length === 1 ? `${books[0].imported || imported.some((x) => x.code === books[0].code) ? 'Re-import' : 'Import'} ${books[0].name}?` : `Import ${books.length} books?`,
      intro: 'The data is read from 5etools now and stored in Character Creator’s database. It can take a little while for each book.',
      sections: [{ heading: 'Books', rows: books.map((b) => ({ label: b.code, before: imported.some((x) => x.code === b.code) ? 'imported' : 'not imported', after: `${b.name}${imported.some((x) => x.code === b.code) ? ' (replaced with the current data)' : ''}` })), cols: ['Code', 'Now', 'After'] },
        { heading: 'Characters', note: 'Characters do not change. Each campaign still chooses which books it allows in Campaign settings.' }],
      confirmText: books.length === 1 ? 'Import' : `Import ${books.length} books`,
    });
    if (!ok) return;
    progress = { done: 0, total: books.length, now: null, results: [] };
    for (const b of books) {
      progress.now = b.code;
      drawSide();
      try {
        const out = await api('POST', `/api/books/${encodeURIComponent(b.code)}/import`);
        progress.results.push({ code: b.code, ok: true, text: out.count
          ? `${out.count} entries${out.unresolvedCopies ? ` · ${out.unresolvedCopies} copies pointed at books not found` : ''}`
          : 'no character-building data' });
        picked.delete(b.code);
      } catch (err) {
        progress.results.push({ code: b.code, ok: false, text: err.message });
      }
      progress.done += 1;
    }
    progress.now = null;
    const failed = progress.results.filter((r) => !r.ok).length;
    window.CC.toast(failed ? `${failed} of ${books.length} could not be imported.` : `Imported ${books.length} book${books.length === 1 ? '' : 's'}.`, failed ? 'err' : 'ok');
    try { await loadImported(); } catch (err) { showMsg($('msg'), err.message, 'err'); }
    if (avail) await check(); else drawSide();
  }

  async function removeBook(b) {
    const ok = await window.CC.confirmChanges({
      title: `Remove ${b.name}?`,
      intro: `${b.code}: ${b.entityCount} entries.`,
      sections: [{ heading: 'In Character Creator', note: 'The book’s data is removed. Campaigns can no longer allow it until it is imported again.', warn: true },
        { heading: 'Characters', note: 'Characters that already use it do not change.' }],
      confirmText: 'Remove book',
      danger: true,
    });
    if (!ok) return;
    try {
      await api('DELETE', `/api/books/${encodeURIComponent(b.code)}`);
      window.CC.toast(`${b.code} removed.`);
      await loadImported();
      if (avail) await check();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  page({ active: 'books' }).then(async (user) => {
    if (!user) return;
    if (user.role !== 'dm') {
      document.querySelector('main').replaceChildren(el('h1', null, 'Books'), el('p', { class: 'cc-msg' }, 'Only the DM can see and manage books.'), el('a', { href: '/', class: 'lt-btn' }, 'Back to characters'));
      return;
    }
    // A book is shared by every campaign: only the admin imports or removes one. A DM sees the list and chooses in
    // Campaign settings which of them their campaign allows.
    isAdmin = !!user.admin;
    drawSide();
    try { await loadImported(); } catch (err) { showMsg($('msg'), err.message, 'err'); }
  });
})();
