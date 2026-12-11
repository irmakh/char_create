// Written by Irmak Hakman — 2026-12-11 19:30
// Campaign logins (admin only): every char-sheet campaign, open or closed, how many people are signed in to it, and
// buttons to close or open logins (after the confirmation window) and to work in a campaign.

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const when = (iso) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  async function setClosed(c, closed) {
    const ok = await window.CC.confirmChanges({
      title: closed ? `Close logins to ${c.name}?` : `Open logins to ${c.name} again?`,
      sections: [
        { heading: 'Campaign logins', rows: [{ label: c.name, before: c.closed ? 'Closed' : 'Open', after: closed ? 'Closed' : 'Open' }], cols: ['Campaign', 'Now', 'After'] },
        closed
          ? { heading: 'Who is affected', note: `${c.signedIn ? `${c.signedIn} ${c.signedIn === 1 ? 'person is' : 'people are'} signed in now and will be signed out at once. ` : ''}Until you open it again, its DM and players cannot sign in to Character Creator. Only you (the admin) can.`, warn: true }
          : { heading: 'Who is affected', note: 'Its DM and players can sign in to Character Creator again.' },
        { heading: 'char-sheet', note: 'Not affected.' },
      ],
      confirmText: closed ? 'Close logins' : 'Open logins',
      danger: closed,
    });
    if (!ok) return;
    try {
      const out = await api('PUT', `/api/auth/admin/campaigns/${encodeURIComponent(c.id)}`, { closed });
      window.CC.toast(closed ? `Logins to ${c.name} are closed.${out.signedOut ? ` ${out.signedOut} signed out.` : ''}` : `Logins to ${c.name} are open again.`);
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
      if (!list.length) { $('list').replaceChildren(el('tr', null, el('td', { colspan: '5', class: 'cc-muted' }, 'No campaigns in char-sheet.'))); return; }
      $('list').replaceChildren(...list.map((c) => el('tr', { class: c.closed ? 'closed' : null },
        el('td', null, el('strong', null, c.name), c.current ? el('div', null, el('span', { class: 'cc-pill ac', style: 'margin-top:6px' }, 'You are working here')) : null),
        el('td', null, el('span', { class: `cc-pill ${c.closed ? 'bad' : 'ok'}` }, c.closed ? 'Closed' : 'Open')),
        el('td', null, String(c.signedIn)),
        el('td', { class: 'cc-muted' }, c.changedAt ? `${c.closed ? 'Closed' : 'Opened'} ${when(c.changedAt)}` : '–'),
        el('td', null, el('div', { class: 'cc-actions', style: 'justify-content:flex-end;flex-wrap:nowrap' },
          c.current ? null : el('button', { type: 'button', class: 'lt-btn cc-btn-sm', onclick: (e) => window.CC.busy(e.currentTarget, () => workIn(c)) }, 'Work in this campaign'),
          c.closed
            ? el('button', { type: 'button', class: 'lt-btn cc-btn-sm lt-btn-primary', onclick: (e) => window.CC.busy(e.currentTarget, () => setClosed(c, false)) }, 'Open logins')
            : el('button', { type: 'button', class: 'lt-btn cc-btn-sm lt-btn-danger', onclick: (e) => window.CC.busy(e.currentTarget, () => setClosed(c, true)) }, 'Close logins'))))));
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
