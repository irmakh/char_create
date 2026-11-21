// Written by Irmak Hakman — 2026-11-21 16:00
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
      err.errors = data && Array.isArray(data.errors) ? data.errors : null;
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

  // Small line icons for the phone's bottom tab bar (stroke = currentColor, so every template recolours them).
  const svg = (d) => `<svg class="lt-icon" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const TAB_ICONS = {
    characters: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>'),
    books: svg('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/>'),
    homemade: svg('<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>'),
    settings: svg('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
    admin: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  };

  // The header. Wide screens: logo, menu, theme button, who is signed in, Sign out (as before). Phones (CSS, under
  // 640px): one line with the logo, the page's name, the theme button and a round button that opens a menu (who,
  // campaign, Sign out); the DM's menu becomes a tab bar at the bottom of the screen.
  function header(user, active) {
    // Players see only their characters; books, homemade content and settings are the DM's.
    const links = [['characters', '/', 'Characters', 'Characters']];
    if (user.role === 'dm') links.push(['books', '/books', 'Books', 'Books'], ['homemade', '/homemade', 'Homemade', 'Homemade'], ['settings', '/settings', 'Campaign settings', 'Settings']);
    if (user.admin) links.push(['admin', '/admin', 'Campaign logins', 'Logins']);
    const tabs = links.length > 1;
    const nav = el('nav', { class: 'cc-nav' + (tabs ? ' cc-tabs-phone' : ''), 'aria-label': 'Main' },
      links.map(([id, href, label, short]) => {
        const a = el('a', { href, 'aria-current': id === active ? 'page' : null });
        a.innerHTML = TAB_ICONS[id] || '';
        a.append(el('span', { class: 'cc-nav-long' }, label), el('span', { class: 'cc-nav-short' }, short));
        return a;
      }));
    document.documentElement.classList.toggle('cc-has-tabs', tabs);
    const who = user.admin ? 'Admin' : user.role === 'dm' ? 'DM' : (user.characterName || 'Player');
    const roleLine = `${user.admin ? 'Admin' : user.role === 'dm' ? 'DM' : 'Player'} · ${user.campaignName || 'campaign'}${user.campaignClosed ? ' · logins closed' : ''}`;
    const doSignOut = async () => { await api('POST', '/api/auth/logout'); location.href = '/login'; };
    const signOut = el('button', { type: 'button', class: 'lt-btn-quiet cc-wide-only', onclick: doSignOut }, 'Sign out');
    const brand = el('a', { class: 'cc-brand', href: '/', 'aria-label': 'Character Creator: characters' });
    brand.innerHTML = ICON;
    brand.append(el('span', null, 'Character Creator'));
    const initial = who.slice(0, 1).toUpperCase();

    // Phone: the avatar button and its menu.
    const menu = el('div', { class: 'cc-menu', id: 'cc-menu', hidden: true, role: 'menu', 'aria-label': 'Account' },
      el('div', { class: 'cc-menu-who' }, el('strong', null, who), el('small', null, roleLine)),
      el('button', { type: 'button', role: 'menuitem', class: 'lt-btn', onclick: doSignOut }, 'Sign out'));
    const avatar = el('button', { type: 'button', class: 'cc-avatar', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': 'cc-menu', 'aria-label': `${who}: account menu` }, initial);
    const closeMenu = () => { menu.hidden = true; avatar.setAttribute('aria-expanded', 'false'); };
    avatar.addEventListener('click', () => {
      const open = menu.hidden;
      menu.hidden = !open;
      avatar.setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector('button').focus();
    });
    document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== avatar) closeMenu(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); avatar.focus(); } });

    return el('header', { class: 'cc-hdr' }, brand,
      el('span', { class: 'cc-hdr-title', 'aria-hidden': 'true' }, document.title.split(' · ')[0]),
      nav,
      el('span', { 'data-tpl-slot': true }),
      el('span', { class: 'cc-who cc-wide-only' },
        el('span', { class: 'cc-ring', 'aria-hidden': 'true' }, initial),
        el('span', null, who, el('small', null, roleLine))),
      signOut,
      el('span', { class: 'cc-account cc-phone-only' }, avatar, menu));
  }

  // A short message at the bottom of the screen that goes away by itself ("Saved", "Sent to char-sheet"). Screen
  // readers announce it. kind: 'ok' (default) | 'err'.
  let toastTimer = null;
  function toast(text, kind = 'ok') {
    let t = document.getElementById('cc-toast');
    if (!t) { t = el('div', { id: 'cc-toast', class: 'cc-toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
    t.textContent = text;
    t.className = `cc-toast show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = `cc-toast ${kind}`; }, kind === 'err' ? 7000 : 4000);
  }
  const offScreen = (node) => { const r = node.getBoundingClientRect(); return r.bottom < 0 || r.top > window.innerHeight; };

  async function page({ active }) {
    let me;
    try { me = await api('GET', '/api/auth/me'); } catch (err) { location.href = err.code === 'CAMPAIGN_CLOSED' ? '/login?closed=1' : '/login'; return null; }
    const hdr = header(me.user, active);
    document.body.prepend(hdr);
    // Sticky parts of a page (the character tabs) sit under the header when it is sticky (phones).
    const keepTop = () => document.documentElement.style.setProperty('--cc-sticky-top',
      getComputedStyle(hdr).position === 'sticky' ? `${hdr.offsetHeight}px` : '0px');
    keepTop();
    if (typeof ResizeObserver === 'function') new ResizeObserver(keepTop).observe(hdr);
    window.addEventListener('resize', keepTop);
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

  // A page's message box. When the box is off screen (a long page on a phone), a result also shows as a toast and
  // an error scrolls into view, so a tap never seems to do nothing.
  function showMsg(node, text, kind) {
    node.textContent = text || '';
    node.className = 'cc-msg' + (kind ? ' ' + kind : '');
    if (!text || !kind) return;
    requestAnimationFrame(() => {
      if (!node.isConnected || !offScreen(node)) return;
      if (kind === 'err') node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      else toast(text, kind);
    });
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

  // Undo the last level up (cc's copy only), after a confirmation. undo: { level, toLevel, className, at } from the
  // server. Resolves the server's answer, or null when cancelled.
  async function undoLevelUp(csId, name, undo) {
    const ok = await confirmChanges({
      title: `Undo the level up of ${name}?`,
      intro: `${name} goes back from level ${undo.level} to level ${undo.toLevel}, exactly as before that level up (${undo.className || 'the class'} level, hit points, choices and spells).`,
      sections: [{ heading: 'In Character Creator', note: `Back to level ${undo.toLevel}.` },
        { heading: 'char-sheet', note: 'Not changed: the level up was not sent there.' }],
      confirmText: 'Undo level up',
    });
    if (!ok) return null;
    return api('POST', `/api/characters/${encodeURIComponent(csId)}/levelup/undo`, { level: undo.level });
  }

  window.CC = { api, el, page, showMsg, ICON, confirmChanges, busy, toast, undoLevelUp };
})();
