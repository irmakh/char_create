// Written by Irmak Hakman — 2026-11-20 13:53
// Campaign logins (admin only): every char-sheet campaign, open or closed, how many people are signed in to it, and
// buttons to close or open logins and to work in a campaign.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const when = (iso) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  async function setClosed(c, closed) {
    const text = closed
      ? `Close logins to ${c.name}?\n\n${c.signedIn ? `${c.signedIn} ${c.signedIn === 1 ? 'person is' : 'people are'} signed in to it now and will be signed out at once.\n\n` : ''}Until you open it again, its DM and players cannot sign in to Character Creator. Only you (the admin) can. char-sheet itself is not affected.`
      : `Open logins to ${c.name} again?\n\nIts DM and players can sign in to Character Creator again.`;
    if (!confirm(text)) return;
    try {
      const out = await api('PUT', `/api/auth/admin/campaigns/${encodeURIComponent(c.id)}`, { closed });
      showMsg($('msg'), closed ? `Logins to ${c.name} are closed.${out.signedOut ? ` ${out.signedOut} signed out.` : ''}` : `Logins to ${c.name} are open again.`, 'ok');
      load();
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  async function workIn(c) {
    try {
      await api('POST', '/api/auth/admin/switch', { campaignId: c.id });
      location.href = '/';
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  async function load() {
    try {
      const list = await api('GET', '/api/auth/admin/campaigns');
      if (!list.length) { $('list').replaceChildren(el('div', { class: 'ad-row cc-muted' }, 'No campaigns in char-sheet.')); return; }
      $('list').replaceChildren(...list.map((c) => el('div', { class: 'ad-row' + (c.closed ? ' closed' : '') },
        el('div', { class: 'ad-what' },
          el('strong', null, c.name),
          el('div', { class: 'cc-actions', style: 'gap:var(--s2);align-items:center' },
            c.closed ? el('span', { class: 'cc-chip', style: 'color:var(--blood)' }, 'Logins closed') : el('span', { class: 'cc-chip ok' }, 'Logins open'),
            c.current ? el('span', { class: 'cc-chip gold' }, 'You are working here') : null),
          el('span', { class: 'cc-small cc-muted' }, [
            `${c.signedIn} signed in now`,
            c.changedAt ? `${c.closed ? 'closed' : 'opened'} ${when(c.changedAt)}` : '',
          ].filter(Boolean).join(' · '))),
        el('div', { class: 'cc-actions' },
          c.current ? null : el('button', { type: 'button', class: 'lt-btn', onclick: () => workIn(c) }, 'Work in this campaign'),
          c.closed
            ? el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => setClosed(c, false) }, 'Open logins')
            : el('button', { type: 'button', class: 'lt-btn lt-btn-danger', onclick: () => setClosed(c, true) }, 'Close logins')))));
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  page({ active: 'admin' }).then((user) => {
    if (!user) return;
    if (!user.admin) {
      document.querySelector('main').replaceChildren(el('h1', null, 'Campaign logins'), el('p', { class: 'cc-msg' }, 'Only the admin can open or close campaign logins.'), el('a', { href: '/', class: 'lt-btn' }, 'Back to characters'));
      return;
    }
    load();
  });
})();
