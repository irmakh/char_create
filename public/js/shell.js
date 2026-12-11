// Written by Irmak Hakman — 2026-12-11 21:23
// Shared page code: the API helper, the signed-in user, and the frame around every page. Wide screens get a side
// menu (brand, campaign, Characters, the DM's pages, account); phones get a bottom tab bar whose Campaign and Account
// tabs open bottom sheets. The wizard and level up are "flow" pages: no menu at all, their own top bar instead.
// Each page calls CC.page({ active, flow }) and gets the user back, or is sent to the sign-in page.

(function () {
  const ICON = '<svg aria-hidden="true" viewBox="0 0 34 34" fill="none"><path d="M17 2l13 7.5v15L17 32 4 24.5v-15z" stroke="currentColor" stroke-width="1.8"/><path d="M17 9l6 3.5v7L17 23l-6-3.5v-7z" fill="currentColor" stroke="none"/></svg>';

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
      else if (k === 'html') n.innerHTML = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid.nodeType ? kid : String(kid));
    return n;
  }

  // Line icons (stroke = currentColor, so every template recolours them).
  const svg = (d, cls) => `<svg class="lt-icon${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const P = (d) => `<path d="${d}"/>`;
  const ICONS = {
    characters: P('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8'),
    books: P('M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM20 17v4H6.5A2.5 2.5 0 0 1 4 18.5'),
    homemade: P('M12 3l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.4 6.7 19.1l1-5.8L3.5 9.2l5.9-.9z'),
    settings: P('M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4'),
    admin: '<rect x="5" y="11" width="14" height="10" rx="2"/>' + P('M8 11V7a4 4 0 0 1 8 0v4'),
    campaign: P('M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM20 17v4H6.5A2.5 2.5 0 0 1 4 18.5'),
    account: '<circle cx="12" cy="8" r="4"/>' + P('M4 21a8 8 0 0 1 16 0'),
    more: '<circle cx="5" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.8" fill="currentColor" stroke="none"/>',
    chevron: P('M7 10l5 5 5-5'),
    shield: P('M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z') + P('M8.5 12l2.5 2.5 4.5-5'),
    alert: '<circle cx="12" cy="12" r="9"/>' + P('M12 7v6M12 16.5v.5'),
    back: P('M15 18l-6-6 6-6'),
    arrow: P('M5 12h14M13 6l6 6-6 6'),
    search: '<circle cx="11" cy="11" r="7"/>' + P('M20 20l-4-4'),
    check: P('M5 12.5l4.5 4.5L19 7.5'),
    palette: P('M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.9 1.4-1.8-.3-.9.3-2.2 1.6-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z') + '<circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
    signout: P('M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11'),
  };
  const icon = (id, cls) => svg(ICONS[id] || '', cls);

  // ── Pop-ups: the Popover API (top layer, light dismiss, Escape) placed next to their button with CSS anchor
  // positioning; browsers without anchor positioning get the same place from JS, and browsers without popovers a
  // plain shown/hidden box. pop(button, box, { place: 'below-end' | 'above-start' | 'sheet' }).
  const HAS_POPOVER = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;
  const HAS_ANCHOR = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('anchor-name: --a');
  let anchorN = 0;
  function pop(button, box, { place = 'below-end' } = {}) {
    box.classList.add('cc-pop', `cc-pop-${place}`);
    const name = `--cc-anchor-${++anchorN}`;
    if (place !== 'sheet') { button.style.setProperty('anchor-name', name); box.style.setProperty('position-anchor', name); }
    button.setAttribute('aria-expanded', 'false');
    const placeByJs = () => {
      if (place === 'sheet' || (HAS_ANCHOR && HAS_POPOVER)) return;
      const r = button.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
      const left = place.endsWith('end') ? Math.max(8, r.right - w) : Math.min(r.left, window.innerWidth - w - 8);
      let top = place.startsWith('above') ? r.top - h - 6 : r.bottom + 6;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
      if (top < 8) top = Math.min(r.bottom + 6, window.innerHeight - h - 8);
      Object.assign(box.style, { position: 'fixed', left: `${left}px`, top: `${top}px`, margin: '0', inset: 'auto', translate: 'none' });
      box.style.left = `${left}px`; box.style.top = `${top}px`;
    };
    if (HAS_POPOVER) {
      box.setAttribute('popover', 'auto');
      button.popoverTargetElement = box;
      button.popoverTargetAction = 'toggle';
      box.addEventListener('toggle', (e) => {
        const open = e.newState === 'open';
        button.setAttribute('aria-expanded', String(open));
        if (open) { placeByJs(); const f = box.querySelector('button, a, [tabindex]'); if (f) f.focus(); }
      });
    } else {
      box.hidden = true;
      const close = () => { box.hidden = true; button.setAttribute('aria-expanded', 'false'); };
      button.addEventListener('click', () => {
        const open = box.hidden;
        box.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
        if (open) { placeByJs(); const f = box.querySelector('button, a'); if (f) f.focus(); }
      });
      document.addEventListener('pointerdown', (e) => { if (!box.hidden && !box.contains(e.target) && !button.contains(e.target)) close(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { close(); button.focus(); } });
      box.ccClose = close;
    }
    box.addEventListener('click', (e) => { if (e.target.closest('a, [data-close]')) closePop(box); });
    return box;
  }
  function closePop(box) {
    if (!box) return;
    if (HAS_POPOVER && box.matches(':popover-open')) box.hidePopover();
    else if (box.ccClose) box.ccClose();
  }

  // ── The frame ───────────────────────────────────────────────────────────
  const roleOf = (u) => (u.admin ? 'Admin' : u.role === 'dm' ? 'DM' : 'Player');
  const whoOf = (u) => (u.admin ? 'Admin' : u.role === 'dm' ? 'Dungeon Master' : (u.characterName || 'Player'));
  const initialsOf = (u) => (u.admin ? 'A' : u.role === 'dm' ? 'DM' : (u.characterName || 'P').trim().slice(0, 1).toUpperCase());
  const signOut = async () => { await api('POST', '/api/auth/logout'); location.href = '/login'; };
  function themeLine() {
    const t = window.RpgTemplate && window.RpgTemplate.current ? window.RpgTemplate.current() : null;
    if (!t) return 'Theme';
    return `${window.RpgTemplate.labelOf(t.template) || 'Default'} · ${Math.round((t.size || 1) * 100)}%`;
  }

  function links(user) {
    const list = [{ id: 'characters', href: '/', label: 'Characters', short: 'Characters', group: 'top' }];
    if (user.role === 'dm') {
      list.push({ id: 'books', href: '/books', label: 'Books', short: 'Books', group: 'dm' },
        { id: 'homemade', href: '/homemade', label: 'Homemade', short: 'Homemade', group: 'dm' },
        { id: 'settings', href: '/settings', label: 'Campaign settings', short: 'Settings', group: 'dm' });
    }
    if (user.admin) list.push({ id: 'admin', href: '/admin', label: 'Campaign logins', short: 'Logins', group: 'dm' });
    return list;
  }

  const navLink = (l, active, counts) => el('a', { class: 'cc-side-link', href: l.href, 'aria-current': l.id === active ? 'page' : null, 'data-nav': l.id },
    el('span', { html: icon(l.id, 'cc-side-ico') }).firstChild,
    el('span', { class: 'cc-side-label' }, l.label),
    el('span', { class: 'cc-side-count', 'data-count': l.id }, counts && counts[l.id] != null ? String(counts[l.id]) : ''));

  function sideNav(user, active, counts) {
    const all = links(user);
    const brand = el('a', { class: 'cc-side-brand', href: '/', 'aria-label': 'Character Creator: characters' });
    brand.innerHTML = ICON;
    brand.append(el('span', null, 'Character', el('br'), 'Creator'));
    // The campaign: the admin can move to another one (Campaign logins); everyone else sees which one this is.
    const campKids = [el('span', { class: 'cc-camp-text' },
      el('span', { class: 'cc-eyebrow' }, `Campaign · ${roleOf(user)}`),
      el('strong', null, user.campaignName || 'Campaign'))];
    const camp = user.admin
      ? el('a', { class: 'cc-camp', href: '/admin', title: 'Work in another campaign' }, ...campKids, el('span', { html: icon('chevron') }).firstChild)
      : el('div', { class: 'cc-camp' }, ...campKids);
    const top = el('div', { class: 'cc-side-group' }, all.filter((l) => l.group === 'top').map((l) => navLink(l, active, counts)));
    const dmLinks = all.filter((l) => l.group === 'dm');
    const dm = dmLinks.length ? el('div', { class: 'cc-side-group' }, el('p', { class: 'cc-side-head' }, 'Dungeon Master'), dmLinks.map((l) => navLink(l, active, counts))) : null;

    // The account: who, the theme in use, the theme button (template.js puts it in [data-tpl-slot]) and a menu.
    const moreBtn = el('button', { type: 'button', class: 'cc-icon-btn', 'aria-label': 'Account menu', html: icon('more') });
    const menu = pop(moreBtn, el('div', { class: 'cc-menu', role: 'menu', 'aria-label': 'Account' },
      el('div', { class: 'cc-menu-who' }, el('strong', null, whoOf(user)), el('small', null, `${roleOf(user)} · ${user.campaignName || 'campaign'}${user.campaignClosed ? ' · logins closed' : ''}`)),
      el('button', { type: 'button', role: 'menuitem', class: 'cc-menu-item', html: icon('palette'), onclick: () => {
        // The theme button itself sits out of sight in the footer (template.js puts it in [data-tpl-slot]), so its
        // pop-up opens there, next to the menu.
        closePop(menu);
        const b = document.querySelector('.cc-side-foot .tpl-btn');
        if (b) setTimeout(() => b.click(), 0);
      } }, 'Theme and size'),
      el('button', { type: 'button', role: 'menuitem', class: 'cc-menu-item', onclick: signOut, html: icon('signout') }, 'Sign out')), { place: 'above-start' });
    const foot = el('div', { class: 'cc-side-foot' },
      el('span', { class: 'cc-avatar', 'aria-hidden': 'true' }, initialsOf(user)),
      el('span', { class: 'cc-side-who' }, el('strong', null, whoOf(user)), el('span', { class: 'cc-theme-line' }, themeLine())),
      el('span', { class: 'cc-tpl-slot', 'data-tpl-slot': true }),
      moreBtn, menu);
    return el('nav', { class: 'cc-side', 'aria-label': 'Main' }, brand, camp, top, dm, el('div', { class: 'cc-side-fill' }), foot);
  }

  // Phones: Characters, Campaign (the DM's pages, in a sheet) and Account (who, theme, sign out, in a sheet).
  function tabBar(user, active) {
    const all = links(user);
    const dmLinks = all.filter((l) => l.group === 'dm');
    const tab = (attrs, id, label) => el(attrs.href ? 'a' : 'button', { class: 'cc-tab', ...attrs }, el('span', { html: icon(id) }).firstChild, el('span', null, label));
    const tabs = [tab({ href: '/', 'aria-current': active === 'characters' ? 'page' : null }, 'characters', 'Characters')];
    const sheets = [];
    if (dmLinks.length) {
      const b = tab({ type: 'button', 'aria-current': dmLinks.some((l) => l.id === active) ? 'page' : null }, 'campaign', 'Campaign');
      const sheet = pop(b, el('div', { class: 'cc-sheet', role: 'menu', 'aria-label': 'Campaign' },
        el('span', { class: 'cc-sheet-handle', 'aria-hidden': 'true' }),
        el('p', { class: 'cc-eyebrow' }, `${user.campaignName || 'Campaign'} · ${roleOf(user)}`),
        dmLinks.map((l) => navLink(l, active))), { place: 'sheet' });
      tabs.push(b); sheets.push(sheet);
    }
    const acc = tab({ type: 'button' }, 'account', 'Account');
    const slot = el('span', { class: 'cc-tpl-slot' });
    const accSheet = pop(acc, el('div', { class: 'cc-sheet', role: 'menu', 'aria-label': 'Account' },
      el('span', { class: 'cc-sheet-handle', 'aria-hidden': 'true' }),
      el('div', { class: 'cc-sheet-who' }, el('span', { class: 'cc-avatar', 'aria-hidden': 'true' }, initialsOf(user)),
        el('span', { class: 'cc-side-who' }, el('strong', null, whoOf(user)), el('span', null, `${roleOf(user)} · ${user.campaignName || 'campaign'}`))),
      el('div', { class: 'cc-sheet-row' }, el('span', { class: 'cc-side-who' }, el('strong', null, 'Theme and size'), el('span', { class: 'cc-theme-line' }, themeLine())), slot),
      el('button', { type: 'button', class: 'cc-menu-item', onclick: signOut, html: icon('signout') }, 'Sign out')), { place: 'sheet' });
    // The one theme button moves into the open Account sheet and back to the side menu when it closes.
    accSheet.addEventListener('toggle', (e) => {
      const btn = document.querySelector('.tpl-btn');
      if (!btn) return;
      if (e.newState === 'open') slot.append(btn);
      else (document.querySelector('[data-tpl-slot]') || document.body).append(btn);
    });
    tabs.push(acc); sheets.push(accSheet);
    return el('div', { class: 'cc-tabbar-wrap' }, el('nav', { class: 'cc-tabbar', 'aria-label': 'Main' }, tabs), sheets);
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

  // Sets a count next to a side-menu link (the characters page knows how many characters there are).
  function setCount(id, n) {
    for (const c of document.querySelectorAll(`[data-count="${id}"]`)) c.textContent = n == null ? '' : String(n);
  }

  async function page({ active, flow = false } = {}) {
    let me;
    try { me = await api('GET', '/api/auth/me'); } catch (err) { location.href = err.code === 'CAMPAIGN_CLOSED' ? '/login?closed=1' : '/login'; return null; }
    const root = document.documentElement;
    root.classList.add('cc-app');
    root.classList.toggle('cc-flow', !!flow);
    root.dataset.role = me.user.admin ? 'admin' : me.user.role;
    if (!flow) {
      document.body.prepend(sideNav(me.user, active, me.counts));
      document.body.append(tabBar(me.user, active));
      root.classList.add('cc-has-tabs');
      // The phone header's eyebrow: which campaign, and as whom.
      const h1 = document.querySelector('.cc-title h1');
      if (h1 && !h1.parentNode.querySelector('.cc-phone-eyebrow')) h1.before(el('span', { class: 'cc-eyebrow cc-phone-eyebrow' }, `${me.user.campaignName || 'Campaign'} · ${roleOf(me.user)}`));
    }
    // The theme line follows a change of template or size.
    if (typeof MutationObserver === 'function') {
      new MutationObserver(() => { for (const n of document.querySelectorAll('.cc-theme-line')) n.textContent = themeLine(); })
        .observe(root, { attributes: true, attributeFilter: ['data-template', 'style', 'class'] });
    }
    if (window.RpgTemplate) window.RpgTemplate.remount();
    listen();
    window.CC.user = me.user;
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
    const box = el('div', { id: 'cc-live-notice', class: 'cc-banner', role: 'status' },
      el('span', { html: icon('alert') }).firstChild,
      el('p', null, what + ' Reload to see it.'),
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
  // user presses the confirm button; Escape, Cancel and the backdrop resolve false. On phones it rises from the
  // bottom as a sheet.
  // sections: [{ heading, rows: [{ label, before, after }], cols: ['Field', 'Now', 'After'] } | { heading, lines: ['…'] }
  //            | { heading, note: '…', warn }]
  // safe: a reassuring line shown with a shield (e.g. "A full backup of both copies is made first.").
  function confirmChanges({ title, intro, sections, confirmText = 'Confirm', safe, danger }) {
    return new Promise((resolve) => {
      const dlg = el('dialog', { class: 'cc-dialog', 'aria-labelledby': 'cc-dlg-title' });
      const body = sections.filter(Boolean).map((s) => {
        const rows = s.rows ? s.rows.filter(Boolean) : null;
        const cols = s.cols || ['Field', 'Now', 'After'];
        return el('section', { class: 'cc-dlg-sec' },
          s.heading ? el('h3', null, s.heading) : null,
          rows ? (rows.length
            ? el('table', { class: 'cc-table cc-dlg-table' },
              el('thead', null, el('tr', null, cols.map((c) => el('th', { scope: 'col' }, c)))),
              el('tbody', null, rows.map((r) => el('tr', null,
                el('th', { scope: 'row' }, r.label),
                el('td', { class: 'cc-was' }, r.before || el('span', { class: 'cc-none' }, '—')),
                el('td', { class: 'cc-now' }, el('span', { class: 'cc-arrow', 'aria-hidden': 'true' }, r.before ? '→ ' : '+ '), r.after)))))
            : el('p', { class: 'cc-muted' }, 'No changes.')) : null,
          s.lines ? (s.lines.length ? el('ul', { class: 'cc-dlg-lines' }, s.lines.map((l) => el('li', null, l))) : el('p', { class: 'cc-muted' }, 'Nothing.')) : null,
          s.note ? el('p', { class: s.warn ? 'cc-note bad' : 'cc-muted' }, s.note) : null);
      });
      // Focus goes back where it was when the window closes.
      const back = document.activeElement;
      const done = (v) => { dlg.close(); dlg.remove(); if (back && back.isConnected && back.focus) back.focus(); resolve(v); };
      const ok = el('button', { type: 'button', class: 'lt-btn ' + (danger ? 'lt-btn-danger' : 'lt-btn-primary'), onclick: () => done(true) }, confirmText);
      const cancel = el('button', { type: 'button', class: 'lt-btn cc-btn-ghost', onclick: () => done(false) }, 'Cancel');
      dlg.append(
        el('span', { class: 'cc-sheet-handle', 'aria-hidden': 'true' }),
        el('div', { class: 'cc-dlg-head' },
          el('p', { class: 'cc-eyebrow cc-accent' }, 'Confirm before anything changes'),
          el('h2', { id: 'cc-dlg-title' }, title),
          intro ? el('p', { class: 'cc-dlg-intro' }, intro) : null),
        el('div', { class: 'cc-dlg-body' }, ...body,
          safe ? el('p', { class: 'cc-note ok' }, el('span', { html: icon('shield') }).firstChild, el('span', null, safe)) : null),
        el('div', { class: 'cc-dlg-foot' }, cancel, ok));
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

  // A character's initial for its portrait tile ("+" for an empty slot).
  const initial = (name) => ((name || '').trim().match(/[\p{L}\p{N}]/u) || ['+'])[0].toUpperCase();

  window.CC = { api, el, page, showMsg, ICON, ICONS, icon, pop, closePop, confirmChanges, busy, toast, undoLevelUp, setCount, initial };
})();
