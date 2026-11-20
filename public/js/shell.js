// Written by Irmak Hakman — 2026-11-20 15:58
// Shared page code: the API helper, the signed-in user, and the header (brand, menu by role, theme button slot,
// who is signed in). Each page calls CC.page({ active }) and gets the user back, or is sent to the sign-in page.

(function () {
  const ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M12 2 21 7v10l-9 5-9-5V7z"/><path d="M12 2v6M3 7l9 1 9-1M12 8l-6 9h12z"/></svg>';

  async function api(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      const err = new Error((data && data.error) || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data && data.code;
      if (res.status === 401 && ['SIGNED_OUT', 'CAMPAIGN_CLOSED', 'SESSION_ENDED'].includes(err.code) && !location.pathname.startsWith('/login')) {
        location.href = err.code === 'CAMPAIGN_CLOSED' ? '/login?closed=1' : err.code === 'SESSION_ENDED' ? '/login?ended=1' : '/login';
      }
      throw err;
    }
    return data;
  }

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid.nodeType ? kid : String(kid));
    return n;
  }

  function header(user, active) {
    // Players see only their characters; books, homemade content and settings are the DM's.
    const links = [['characters', '/', 'Characters']];
    if (user.role === 'dm') links.push(['books', '/books', 'Books'], ['homemade', '/homemade', 'Homemade'], ['settings', '/settings', 'Campaign settings']);
    if (user.admin) links.push(['admin', '/admin', 'Campaign logins']);
    const nav = el('nav', { class: 'cc-nav', 'aria-label': 'Main' },
      links.map(([id, href, label]) => el('a', { href, 'aria-current': id === active ? 'page' : null }, label)));
    const who = user.admin ? 'Admin' : user.role === 'dm' ? 'DM' : (user.characterName || 'Player');
    const signOut = el('button', { type: 'button', class: 'lt-btn-quiet', onclick: async () => { await api('POST', '/api/auth/logout'); location.href = '/login'; } }, 'Sign out');
    const brand = el('a', { class: 'cc-brand', href: '/' });
    brand.innerHTML = ICON;
    brand.append(el('span', null, 'Character Creator'));
    return el('header', { class: 'cc-hdr' }, brand, nav,
      el('span', { 'data-tpl-slot': true }),
      el('span', { class: 'cc-who' },
        el('span', { class: 'cc-ring', 'aria-hidden': 'true' }, who.slice(0, 1).toUpperCase()),
        el('span', null, who, el('small', null, `${user.admin ? 'Admin' : user.role === 'dm' ? 'DM' : 'Player'} · ${user.campaignName || 'campaign'}${user.campaignClosed ? ' · logins closed' : ''}`))),
      signOut);
  }

  async function page({ active }) {
    let me;
    try { me = await api('GET', '/api/auth/me'); } catch (err) { location.href = err.code === 'CAMPAIGN_CLOSED' ? '/login?closed=1' : '/login'; return null; }
    document.body.prepend(header(me.user, active));
    if (window.RpgTemplate) window.RpgTemplate.remount();
    listen();
    return me.user;
  }

  // Live changes from char-sheet (the cc server listens to char-sheet's websocket and passes them on here). A page
  // can set CC.onLive(event) to react itself (the characters list reloads); otherwise a page about the changed
  // character shows a notice with a Reload button, so choices being made are never thrown away by surprise.
  // event: { type: 'character', id, pulled: ['…'], needsConfirm, conflict } | { type: 'list' }
  function listen() {
    if (typeof EventSource !== 'function') return;
    const es = new EventSource('/api/live');
    es.addEventListener('cc', (e) => {
      let ev;
      try { ev = JSON.parse(e.data); } catch { return; }
      // The admin closed logins to this campaign: this session has ended.
      if (ev.type === 'closed') { es.close(); location.href = '/login?closed=1'; return; }
      if (typeof window.CC.onLive === 'function') { window.CC.onLive(ev); return; }
      const here = new URLSearchParams(location.search).get('id');
      if (ev.type === 'character' && here && String(ev.id) === here) liveNotice(ev);
    });
  }
  function liveNotice(ev) {
    document.getElementById('cc-live-notice')?.remove();
    const what = ev.conflict ? 'This character was changed in char-sheet while Character Creator has unsent changes: nothing was overwritten.'
      : ev.pulled && ev.pulled.length ? `This character was just changed in char-sheet, and Character Creator updated its copy (${ev.pulled.join(', ')}).`
        : 'This character was just changed in char-sheet.';
    const box = el('div', { id: 'cc-live-notice', class: 'cc-msg ok', role: 'status', style: 'position:sticky;top:0;z-index:5;display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:8px auto;max-width:1100px' },
      el('span', { style: 'flex:1' }, what + ' Reload to see it.'),
      el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => location.reload() }, 'Reload'),
      el('button', { type: 'button', class: 'lt-btn-quiet', onclick: () => box.remove() }, 'Later'));
    (document.querySelector('main') || document.body).prepend(box);
  }

  function showMsg(node, text, kind) {
    node.textContent = text || '';
    node.className = 'cc-msg' + (kind ? ' ' + kind : '');
  }

  // A separate confirmation window listing changes before anything is saved or sent. Resolves true only when the
  // user presses the confirm button; Escape, Cancel and the backdrop resolve false.
  // sections: [{ heading, rows: [{ label, before, after }] } | { heading, lines: ['…'] } | { heading, note: '…', warn }]
  function confirmChanges({ title, intro, sections, confirmText = 'Confirm' }) {
    return new Promise((resolve) => {
      const dlg = el('dialog', { class: 'cc-dialog', 'aria-labelledby': 'cc-dlg-title' });
      const body = sections.filter(Boolean).map((s) => el('section', { class: 'cc-dlg-sec' },
        el('h3', null, s.heading),
        s.rows ? (s.rows.filter(Boolean).length
          ? el('table', { class: 'cc-dlg-table' }, el('tbody', null, s.rows.filter(Boolean).map((r) => el('tr', null,
            el('th', { scope: 'row' }, r.label),
            el('td', { class: 'cc-muted' }, r.before || ''),
            el('td', { 'aria-hidden': 'true' }, r.before ? '→' : '+'),
            el('td', null, el('strong', null, r.after))))))
          : el('p', { class: 'cc-muted' }, 'No changes.')) : null,
        s.lines ? (s.lines.length ? el('ul', null, s.lines.map((l) => el('li', null, l))) : el('p', { class: 'cc-muted' }, 'Nothing.')) : null,
        s.note ? el('p', { class: s.warn ? 'cc-msg err' : 'cc-muted' }, s.note) : null));
      // Focus goes back where it was when the window closes.
      const back = document.activeElement;
      const done = (v) => { dlg.close(); dlg.remove(); if (back && back.isConnected && back.focus) back.focus(); resolve(v); };
      const ok = el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => done(true) }, confirmText);
      const cancel = el('button', { type: 'button', class: 'lt-btn', onclick: () => done(false) }, 'Cancel');
      dlg.append(
        el('h2', { id: 'cc-dlg-title' }, title),
        intro ? el('p', { class: 'cc-muted', style: 'margin:0' }, intro) : null,
        ...body,
        el('div', { class: 'cc-actions', style: 'justify-content:flex-end' }, cancel, ok));
      dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
      dlg.addEventListener('click', (e) => { if (e.target === dlg) done(false); });
      document.body.append(dlg);
      dlg.showModal();
      // Cancel has the focus: Enter or a stray tap never sends, restores or uploads by accident.
      cancel.focus();
    });
  }

  // Runs one request for a button: the button is off until the answer comes, so a double tap does it once.
  // busy(button, async () => …) → the function's result (undefined when the button was already busy).
  async function busy(button, fn) {
    if (button && (button.disabled || button.dataset.busy)) return undefined;
    if (button) { button.disabled = true; button.dataset.busy = '1'; }
    try { return await fn(); } finally {
      if (button) { delete button.dataset.busy; if (button.isConnected) button.disabled = false; }
    }
  }

  window.CC = { api, el, page, showMsg, ICON, confirmChanges, busy };
})();
