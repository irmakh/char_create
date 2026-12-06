// Written by Irmak Hakman — 2026-12-06 17:20
// Books: what is imported (every DM sees it), and, for the admin only, the 2024 books 5etools has now and import / remove.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const TYPE_LABEL = {
    class: 'Classes', subclass: 'Subclasses', classFeature: 'Class features', subclassFeature: 'Subclass features',
    species: 'Species', subspecies: 'Lineages', background: 'Backgrounds', feat: 'Feats', spell: 'Spells',
    item: 'Items', baseItem: 'Base items', optionalFeature: 'Optional features', language: 'Languages', skill: 'Skills',
  };
  let isDm = false;
  let isAdmin = false;

  function row(b, buttons, note) {
    return el('div', { class: 'bk-row' },
      el('span', { class: 'cc-code' }, b.code),
      el('div', { class: 'bk-main' },
        el('strong', null, b.name),
        note ? el('span', { class: 'cc-muted cc-small' }, note) : null,
        b.types && b.types.length ? el('div', { class: 'bk-types' }, b.types.map((t) => el('span', null, TYPE_LABEL[t] || t))) : null),
      el('div', { class: 'cc-actions' }, buttons));
  }

  async function loadImported() {
    const list = await api('GET', '/api/books');
    $('imported').replaceChildren(...(list.length
      ? list.map((b) => row(b, isAdmin ? [
          el('button', { type: 'button', class: 'lt-btn', onclick: () => importBook(b.code) }, 'Re-import'),
          el('button', { type: 'button', class: 'lt-btn lt-btn-danger', onclick: () => removeBook(b) }, 'Remove'),
        ] : [], `${b.entityCount} entries · published ${b.published || '?'} · imported ${b.importedAt.slice(0, 10)}`))
      : [el('div', { class: 'bk-row cc-muted' }, isAdmin ? 'No books yet. Check 5etools and import the 2024 Player’s Handbook first.' : 'No books imported yet. The admin imports them.')]));
  }

  async function check() {
    showMsg($('msg'), 'Checking 5etools…');
    try {
      const out = await api('GET', '/api/books/available');
      showMsg($('msg'), '');
      $('avail-sec').hidden = false;
      $('avail-info').textContent = `Checked ${new Date(out.checkedAt).toLocaleString()}. 2024 = published on or after ${out.threshold} (the 2024 Player’s Handbook). `
        + (out.universesBeyondKnown ? `Left out as Universes Beyond: ${out.excluded.join(', ')}.` : 'Could not read 5etools’ Universes Beyond list.')
        + (out.uaKnown ? ' Unearthed Arcana documents are playtest material: they may change or never be printed.' : ' Could not read 5etools’ Unearthed Arcana list.');
      $('available').replaceChildren(...out.books.map((b) => row(b, [
        el('button', { type: 'button', class: b.imported ? 'lt-btn' : 'lt-btn lt-btn-primary', onclick: () => importBook(b.code) }, b.imported ? 'Re-import' : 'Import'),
      ], `${b.kind === 'adventure' ? 'Adventure' : b.kind === 'ua' ? 'Unearthed Arcana (playtest)' : 'Book'} · published ${b.published}${b.imported ? ' · imported' : ''}`)));
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  async function importBook(code) {
    for (const b of document.querySelectorAll('button')) b.disabled = true;
    showMsg($('msg'), `Importing ${code} from 5etools… this can take a little while.`);
    try {
      const out = await api('POST', `/api/books/${encodeURIComponent(code)}/import`);
      showMsg($('msg'), out.count
        ? `Imported ${out.name}: ${out.count} entries.${out.unresolvedCopies ? ` ${out.unresolvedCopies} copies pointed at books not found.` : ''}`
        : `${out.name} has no character-building data; nothing to use from it.`, out.count ? 'ok' : '');
      await loadImported();
      if (!$('avail-sec').hidden) await check();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    } finally {
      for (const b of document.querySelectorAll('button')) b.disabled = false;
    }
  }

  async function removeBook(b) {
    if (!confirm(`Remove ${b.code} (${b.name}) from Character Creator?`)) return;
    try {
      await api('DELETE', `/api/books/${encodeURIComponent(b.code)}`);
      showMsg($('msg'), `${b.code} removed.`, 'ok');
      await loadImported();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  page({ active: 'books' }).then(async (user) => {
    if (!user) return;
    isDm = user.role === 'dm';
    if (!isDm) {
      document.querySelector('main').replaceChildren(el('h1', null, 'Books'), el('p', { class: 'cc-msg' }, 'Only the DM can see and manage books.'), el('a', { href: '/', class: 'lt-btn' }, 'Back to characters'));
      return;
    }
    // A book is shared by every campaign: only the admin imports or removes one. A DM sees the list and chooses in
    // Campaign settings which of them their campaign allows.
    isAdmin = !!user.admin;
    if (isAdmin) { $('dm-actions').hidden = false; $('check').addEventListener('click', check); }
    else showMsg($('msg'), 'Only the admin imports and removes books. Choose which ones your campaign allows in Campaign settings.', '');
    try { await loadImported(); } catch (err) { showMsg($('msg'), err.message, 'err'); }
  });
})();
