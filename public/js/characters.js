// Written by Irmak Hakman — 2026-12-11 21:23
// Characters page: a card per character in the campaign (all of them for the DM, the player's own otherwise) with
// its state as a coloured pill, one line on what it needs and one main action; rare actions under ⋯. A red banner
// names every character that needs the user, filter pills (All, Needs attention, Ready to level up, Empty slots) and
// a search narrow the list, and the DM adds character slots.

(function () {
  const { api, el, page, showMsg, icon } = window.CC;
  const $ = (id) => document.getElementById(id);
  const when = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const ago = (iso) => {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 90) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    if (s < 86400 * 14) return `${Math.round(s / 86400)} days ago`;
    return when(iso);
  };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  // What a character needs from the user: a short reason (for the banner), or null.
  function need(c) {
    const s = c.sync || {};
    if (s.blocked) return 'the class or level changed in char-sheet (backup failed, tried again next visit)';
    if (s.needsConfirm || (c.cc && c.cc.needsConfirm)) return 'the class or level changed in char-sheet: confirm the details';
    if (s.conflict) return 'was changed in char-sheet and here';
    if (c.status === 'changed') return `has ${plural(c.differences || 1, 'change')} not sent`;
    if (c.status === 'different') return 'is different from char-sheet';
    if (c.status === 'charsheet-only') return 'is only in char-sheet: download it to level up here';
    return null;
  }
  const readyToLevel = (c) => !!c.cc && c.status === 'synced' && !need(c);

  // The state pill: label and colour (ok green, bad red, ac gold, plain grey).
  function pill(c) {
    const s = c.sync || {};
    if (s.blocked) return ['Changed in char-sheet · not taken yet', 'bad'];
    if (s.needsConfirm || (c.cc && c.cc.needsConfirm)) return ['Changed in char-sheet · confirm', 'bad'];
    if (s.conflict) return ['Changed in both places', 'bad'];
    if (c.status === 'changed') return [`${plural(c.differences || 1, 'change')} not sent`, 'ac'];
    if (c.status === 'different') return [`Different from char-sheet${c.differences ? ` · ${c.differences}` : ''}`, 'bad'];
    if (c.status === 'charsheet-only') return ['In char-sheet only', ''];
    if (c.status === 'empty') return ['Empty', ''];
    if (s.pulled && s.pulled.length) return ['Updated from char-sheet', 'ok'];
    return ['In sync', 'ok'];
  }

  // One line on what this character needs or what happened last.
  function note(c, user) {
    const cc = c.cc;
    const s = c.sync || {};
    if (cc && cc.pendingRestore) return `The next Send puts back the whole sheet ${cc.pendingRestore.what === 'file' ? 'from the uploaded backup file' : `of the backup from ${when(cc.pendingRestore.at)}`}.`;
    if (s.blocked) return 'Character Creator could not back up its copy, so it did not take the new class or level yet.';
    if (s.needsConfirm || (cc && cc.needsConfirm)) return 'Taken from char-sheet with a backup kept. Confirm the details, then level up.';
    if (s.conflict) return 'Send writes Character Creator’s values over char-sheet’s. Compare them first.';
    if (s.pulled && s.pulled.length) return `Taken from char-sheet just now: ${s.pulled.join(', ')}.`;
    if (c.status === 'changed') return cc.sentAt ? `Last sent ${ago(cc.sentAt)}. Review the changes, then send them.` : 'Never sent to char-sheet. Review it, then send it.';
    if (c.status === 'different') return 'char-sheet holds other values. Open it to see which, then send or download.';
    if (c.status === 'charsheet-only') return 'Download it into Character Creator to level it up here.';
    if (c.status === 'empty') return user.role === 'dm' && !c.hasPassword ? 'No password yet: the player sets one on first sign-in, then builds here.' : 'The player signs in with this slot’s password and builds here.';
    if (cc) return cc.sentAt ? `Last sent ${ago(cc.sentAt)}.${cc.downloadedAt ? ` Downloaded ${ago(cc.downloadedAt)}${cc.downloadedHow === 'auto' ? ' (automatic)' : ''}.` : ''}` : 'In sync with char-sheet.';
    return '';
  }

  function cardFor(c, user) {
    const built = !!c.cc;
    const q = encodeURIComponent(c.charsheetId);
    const link = (cls, href, text) => el('a', { class: cls, href }, text);
    const [label, kind] = pill(c);
    const needs = !!need(c);
    // The main action for the card's state; the rest go under ⋯.
    let main;
    const nextLevel = built ? `Level up to ${(c.cc.level || 0) + 1}` : '';
    if (built) {
      if (c.sync && (c.sync.needsConfirm || c.sync.blocked) || c.cc.needsConfirm) main = link('lt-btn lt-btn-primary', `/levelup?id=${q}`, 'Confirm and level up');
      else if (c.status === 'synced') main = link('lt-btn', `/levelup?id=${q}`, nextLevel);
      else main = link('lt-btn lt-btn-primary', `/character?id=${q}`, c.status === 'different' || (c.sync && c.sync.conflict) ? 'Compare' : 'Review and send');
    } else if (c.status === 'charsheet-only') {
      main = el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: (e) => window.CC.busy(e.currentTarget, () => download(c, user)) }, 'Download to level up');
    } else {
      main = link('lt-btn' + (user.role === 'dm' ? '' : ' lt-btn-primary'), `/wizard?id=${q}`, user.role === 'dm' ? 'Build now' : 'Build character');
    }
    const restart = canRestart && (built || c.status === 'charsheet-only') ? ['Start over from level 1', `/wizard?id=${q}&restart=1`] : null;
    const items = built ? [
      ['Open', `/character?id=${q}`],
      c.status !== 'synced' ? [nextLevel, `/levelup?id=${q}`] : null,
      c.cc.level === 1 && !c.cc.fromSheet ? ['Edit the build', `/wizard?id=${q}`] : null,
      ['Download from char-sheet', () => download(c, user)],
      ['Backups', `/character?id=${q}#backups`], restart]
      : c.status === 'charsheet-only' ? [['View the char-sheet sheet', `/character?id=${q}`], restart]
        : [['Upload a backup file', `/character?id=${q}#backups`]];
    const name = c.name || 'Empty slot';
    const sub = built ? c.cc.summary : c.status === 'charsheet-only' ? 'Only in char-sheet so far' : 'Waiting for a player to build';
    return el('article', { class: 'cc-card cc-ch', 'data-status': c.status, 'data-needs': needs ? '1' : null },
      el('div', { class: 'cc-ch-head' },
        el('span', { class: 'cc-tile' + (c.status === 'empty' ? ' empty' : ''), 'aria-hidden': 'true' }, c.status === 'empty' ? '+' : c.status === 'charsheet-only' && !c.name ? '↓' : window.CC.initial(c.name)),
        el('div', { class: 'cc-ch-name' },
          built || c.status === 'charsheet-only' ? el('a', { href: `/character?id=${q}`, style: 'color:inherit;text-decoration:none' }, el('strong', null, name)) : el('strong', null, name),
          el('span', null, sub)),
        menuFor(items.filter(Boolean), name)),
      el('div', { class: 'cc-ch-tags' },
        el('span', { class: `cc-pill ${kind}` }, label),
        built ? el('span', { class: 'cc-chip cc-player' }, `Level ${c.cc.level}`) : null,
        user.role === 'dm' && c.status === 'empty' ? el('span', { class: 'cc-chip cc-player' }, c.hasPassword ? 'Password set' : 'No password yet') : null),
      el('p', { class: 'cc-ch-note' }, note(c, user)),
      el('div', { class: 'cc-ch-acts' }, main));
  }

  // The ⋯ menu on a card: a popover (light dismiss, Escape) next to its button.
  function menuFor(items, name) {
    if (!items.length) return null;
    const btn = el('button', { type: 'button', class: 'cc-icon-btn', 'aria-label': `More actions for ${name}`, 'aria-haspopup': 'menu', html: icon('more') });
    const menu = window.CC.pop(btn, el('div', { class: 'cc-menu', role: 'menu', 'aria-label': `Actions for ${name}` },
      items.map(([text, act]) => (typeof act === 'string'
        ? el('a', { role: 'menuitem', href: act }, text)
        : el('button', { type: 'button', role: 'menuitem', onclick: () => { window.CC.closePop(menu); act(); } }, text)))));
    return el('span', { style: 'display:contents' }, btn, menu);
  }

  // Download replaces cc's copy with the char-sheet sheet; no backup is taken, so unsent changes are named first.
  async function download(c, user) {
    if (c.cc) {
      const ok = await window.CC.confirmChanges({
        title: `Download ${c.name} from char-sheet?`,
        intro: 'Character Creator’s copy is replaced with the char-sheet sheet. char-sheet itself does not change.',
        sections: [c.status === 'changed'
          ? { heading: 'Unsent changes will be lost', note: `${c.name} has changes in Character Creator that were not sent to char-sheet. Downloading loses them.`, warn: true }
          : { heading: 'Nothing is lost', note: 'char-sheet already has everything from Character Creator.' }],
        confirmText: 'Download',
      });
      if (!ok) return;
    }
    try {
      await api('POST', `/api/characters/${encodeURIComponent(c.charsheetId)}/download`);
      window.CC.toast(`${c.name || 'Character'} downloaded from char-sheet.`);
      load(user);
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  // ── The list: banner, filter pills, search ──────────────────────────────
  const FILTERS = [
    ['all', 'All', () => true],
    ['needs', 'Needs attention', (c) => !!need(c)],
    ['ready', 'Ready to level up', readyToLevel],
    ['empty', 'Empty slots', (c) => c.status === 'empty'],
  ];
  let filter = 'all';
  let query = '';
  let lastList = [];
  let lastUser = null;
  let canRestart = false;

  function banner(list) {
    const needy = list.filter((c) => need(c));
    if (!needy.length) return null;
    const who = needy.slice(0, 4).map((c) => `${c.name || 'A slot'} ${need(c)}`).join(' · ') + (needy.length > 4 ? ` · and ${needy.length - 4} more` : '');
    return el('section', { class: 'cc-banner', 'aria-label': 'Needs attention' },
      el('span', { html: icon('alert') }).firstChild,
      el('p', null, el('span', { class: 'cc-banner-long' }, el('strong', null, `${plural(needy.length, 'character')} ${needy.length === 1 ? 'needs' : 'need'} you:`), ' ', who, '.'),
        el('span', { class: 'cc-banner-short' }, el('strong', null, `${needy.length} ${needy.length === 1 ? 'needs' : 'need'} you`))),
      filter === 'needs' ? el('button', { type: 'button', class: 'cc-link', onclick: () => { filter = 'all'; draw(); } }, 'Show all')
        : el('button', { type: 'button', class: 'cc-link', onclick: () => { filter = 'needs'; draw(); } }, 'Show only these'));
  }

  function draw() {
    const list = lastList;
    const counts = Object.fromEntries(FILTERS.map(([k, , t]) => [k, list.filter(t).length]));
    if (!counts[filter] && filter !== 'all') filter = 'all';
    $('attention').replaceChildren(...[banner(list)].filter(Boolean));
    $('filters').replaceChildren(...FILTERS.filter(([k]) => k === 'all' || counts[k]).map(([k, text]) => el('button', {
      type: 'button', class: 'cc-filter', 'aria-pressed': String(filter === k), onclick: () => { filter = k; draw(); },
    }, text, el('span', { class: 'cc-count' }, String(counts[k])))));
    $('filters').hidden = list.length < 2;
    const test = FILTERS.find(([k]) => k === filter)[2];
    const q = query.trim().toLowerCase();
    const shown = list.filter((c) => test(c) && (!q || `${c.name} ${c.cc ? c.cc.summary : ''}`.toLowerCase().includes(q)));
    $('list').replaceChildren(...shown.map((c) => cardFor(c, lastUser)));
    if (list.length && !shown.length) $('list').append(el('p', { class: 'cc-muted' }, 'No character matches.'));
    if (!list.length) {
      $('list').append(el('p', { class: 'cc-muted' },
        lastUser.role === 'dm' ? 'No characters in this campaign yet. Add a character slot for each player.' : 'Your character was not found.'));
    }
  }

  async function load(user) {
    lastUser = user;
    try {
      const [list, set] = await Promise.all([api('GET', '/api/characters'), api('GET', '/api/settings').catch(() => null)]);
      canRestart = user.role === 'dm' || !!(set && set.settings.playerRestart);
      lastList = list;
      window.CC.setCount('characters', list.length);
      const empty = list.filter((c) => c.status === 'empty').length;
      $('scope').textContent = user.role === 'dm'
        ? `${user.campaignName} · ${plural(list.length - empty, 'character')}${empty ? `, ${plural(empty, 'empty slot')}` : ''} · checked with char-sheet just now`
        : `${user.campaignName} · your character`;
      draw();
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  // Live: char-sheet announced a change (shell.js passes it on); cc already pulled it, so the list just reloads.
  let liveTimer = null;
  window.CC.onLive = (ev) => {
    if (ev.type === 'character' && (ev.pulled.length || ev.conflict)) {
      window.CC.toast(ev.conflict ? 'A character was changed in char-sheet while Character Creator has unsent changes: nothing was overwritten.'
        : `Updated from char-sheet just now: ${ev.pulled.join(', ')}.`);
    }
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => window.CC.me && load(window.CC.me), 400);
  };

  page({ active: 'characters' }).then((user) => {
    if (!user) return;
    window.CC.me = user;
    $('q').addEventListener('input', () => { query = $('q').value; draw(); });
    if (user.role === 'dm') {
      $('add-slot').hidden = false;
      const dlg = $('slot-form');
      $('add-slot').addEventListener('click', () => { dlg.showModal(); $('slot-name').focus(); });
      $('slot-cancel').addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      dlg.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        // One slot per tap: a double tap would make two characters in char-sheet.
        window.CC.busy(dlg.querySelector('[type=submit]'), async () => {
          try {
            await api('POST', '/api/characters/slots', { name: $('slot-name').value, password: $('slot-pw').value });
            dlg.querySelector('form').reset();
            dlg.close();
            window.CC.toast('Slot created in char-sheet.');
            load(user);
          } catch (err) {
            showMsg($('slot-msg'), err.message, 'err');
          }
        });
      });
    }
    const saved = new URLSearchParams(location.search).get('saved');
    if (saved !== null) showMsg($('msg'), saved.endsWith('.') ? saved : `${saved || 'Character'} saved.`, 'ok');
    // Just levelled up: the message has an Undo button while that level up can still be taken back.
    const undoId = new URLSearchParams(location.search).get('undo');
    if (saved !== null && undoId) {
      api('GET', `/api/characters/${encodeURIComponent(undoId)}/view`).then((v) => {
        if (!v.undo || !$('msg').textContent) return;
        const name = v.name || 'the character';
        $('msg').append(' ', el('button', { type: 'button', class: 'lt-btn cc-btn-sm', onclick: (e) => window.CC.busy(e.currentTarget, async () => {
          try {
            const out = await window.CC.undoLevelUp(undoId, name, v.undo);
            if (!out) return;
            history.replaceState(null, '', location.pathname);
            showMsg($('msg'), `Level up undone: ${name} is back to level ${out.character.derived.level}.`, 'ok');
            load(user);
          } catch (err) { showMsg($('msg'), err.message, 'err'); }
        }) }, 'Undo level up'));
      }).catch(() => {});
    }
    load(user);
  });
})();
