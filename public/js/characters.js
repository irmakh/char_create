// Written by Irmak Hakman — 2026-12-08 17:53
// Characters page: cards for the campaign's characters (all of them for the DM, the player's own otherwise), chips
// that count what needs attention (a filter too), one main button per card with rare actions under ⋯, and the DM's
// "Add character slot".

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const STATUS = {
    synced: ['In sync', 'ok'],
    changed: ['Not sent', 'gold'],
    different: ['Different from char-sheet', 'gold'],
    'charsheet-only': ['In char-sheet only', ''],
    empty: ['Empty slot', ''],
  };

  function cardFor(c, user) {
    let [label, kind] = STATUS[c.status] || [c.status, ''];
    if (c.status === 'changed' && c.differences) label = `${c.differences} change${c.differences === 1 ? '' : 's'} not sent`;
    if (c.status === 'different' && c.differences) label += ` · ${c.differences}`;
    // The sync with char-sheet checked when this list loaded (after sign-in and on every visit).
    if (c.sync && c.sync.blocked) [label, kind] = ['Level or class changed in char-sheet · not taken yet (the backup failed; tried again next visit)', 'gold'];
    else if (c.sync && c.sync.needsConfirm) [label, kind] = ['Level or class changed in char-sheet · taken, backup kept · confirm details', 'gold'];
    else if (c.sync && c.sync.conflict) [label, kind] = ['Changed in char-sheet and here · Send writes Character Creator’s values', 'gold'];
    else if (c.sync && c.sync.pulled.length) [label, kind] = [`Updated from char-sheet: ${c.sync.pulled.join(', ')}`, 'ok'];
    const built = !!c.cc;
    const q = encodeURIComponent(c.charsheetId);
    const link = (cls, href, text) => el('a', { class: cls, href }, text);
    const item = (text, onclick) => el('button', { type: 'button', role: 'menuitem', class: 'lt-btn-quiet', onclick }, text);
    const itemLink = (text, href) => el('a', { role: 'menuitem', class: 'lt-btn-quiet', href }, text);
    // One main button for the card's state (and Level up beside it); rare actions go under ⋯. Build only for a bare
    // slot; a sheet that already has stats is downloaded, then confirmed and levelled up. Sending, backups and
    // backup files all live on the character screen.
    let main, more;
    // Start over from level 1 (a full backup first): the DM always, a player when the campaign settings allow it.
    const restart = canRestart ? itemLink('Start over from level 1', `/wizard?id=${q}&restart=1`) : null;
    if (built) {
      main = [link(c.status === 'synced' ? 'lt-btn' : 'lt-btn lt-btn-primary', `/character?id=${q}`, c.status === 'synced' ? 'View' : 'View & send'),
        link('lt-btn', `/levelup?id=${q}`, c.cc.needsConfirm ? 'Confirm & level up' : 'Level up')];
      more = [c.cc.level === 1 && !c.cc.fromSheet ? itemLink('Edit the build', `/wizard?id=${q}`) : null,
        item('Download from char-sheet', () => download(c, user)), itemLink('Backups', `/character?id=${q}#backups`), restart];
    } else if (c.status === 'charsheet-only') {
      main = [el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => download(c, user) }, 'Download to level up')];
      more = [itemLink('View the char-sheet sheet', `/character?id=${q}`), restart];
    } else {
      main = [link('lt-btn lt-btn-primary', `/wizard?id=${q}`, 'Build character')];
      more = [itemLink('Upload a backup file', `/character?id=${q}#backups`)];
    }
    const ring = built ? el('span', { class: 'cc-level', 'aria-label': `Level ${c.cc.level}` }, String(c.cc.level))
      : el('span', { class: 'cc-level cc-level-empty', 'aria-hidden': 'true' }, c.status === 'charsheet-only' ? '↓' : '+');
    return el('article', { class: 'lt-panel cc-card', 'data-status': c.status },
      el('div', { class: 'cc-card-head' }, ring,
        el('div', { style: 'flex:1;min-width:0' },
          el('h2', null, c.name || 'Empty slot'),
          el('div', { class: 'cc-muted' }, built ? c.cc.summary : c.status === 'charsheet-only' ? 'Only in char-sheet so far' : 'Ready to build'),
          user.role === 'dm' && !c.hasPassword ? el('div', { class: 'cc-muted cc-small' }, 'No password yet: the player sets one on first sign-in') : null),
        menuFor(more.filter(Boolean), c.name || 'this character')),
      c.status === 'empty' && !c.sync ? null : el('span', { class: 'cc-chip ' + kind }, label),
      built ? transfers(c.cc) : null,
      el('div', { class: 'cc-card-foot' }, main));
  }

  // The ⋯ menu on a card. Opening one closes the others; Escape or a tap outside closes it.
  function menuFor(items, name) {
    if (!items.length) return null;
    const d = el('details', { class: 'cc-more-menu' },
      el('summary', { 'aria-label': `More actions for ${name}`, title: 'More actions' }, '⋯'),
      el('div', { class: 'cc-more-list', role: 'menu' }, items));
    d.addEventListener('toggle', () => { if (d.open) document.querySelectorAll('.cc-more-menu[open]').forEach((x) => { if (x !== d) x.open = false; }); });
    return d;
  }
  document.addEventListener('pointerdown', (e) => document.querySelectorAll('.cc-more-menu[open]').forEach((x) => { if (!x.contains(e.target)) x.open = false; }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.cc-more-menu[open]').forEach((x) => { x.open = false; x.querySelector('summary').focus(); }); });

  // When this copy last went to char-sheet and came from it (one short line).
  const when = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function transfers(cc) {
    return el('div', { class: 'cc-small cc-muted', style: 'display:flex;flex-wrap:wrap;gap:2px var(--s3)' },
      el('span', null, 'Sent ', el('strong', { style: 'color:var(--bone)' }, cc.sentAt ? when(cc.sentAt) : 'never')),
      el('span', null, 'Downloaded ', el('strong', { style: 'color:var(--bone)' }, cc.downloadedAt ? when(cc.downloadedAt) : 'never'),
        cc.downloadedAt && cc.downloadedHow === 'auto' ? ' (automatic)' : ''),
      cc.pendingRestore ? el('span', { style: 'color:var(--arc);flex-basis:100%' }, `The next Send puts back the whole sheet ${cc.pendingRestore.what === 'file' ? 'from the uploaded backup file' : `of the backup from ${when(cc.pendingRestore.at)}`}.`) : null);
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

  // The list's summary: chips that count what needs attention (checked against char-sheet just now); tapping one
  // shows only those characters, tapping it again shows all.
  let filter = null;
  function summary(list) {
    const withCopy = list.filter((c) => c.sync);
    const groups = [
      ['unsent', 'not sent', (c) => c.status === 'changed' && !(c.sync && c.sync.conflict), 'gold'],
      ['different', 'different from char-sheet', (c) => c.status === 'different', 'gold'],
      ['confirm', 'to confirm', (c) => c.sync && (c.sync.needsConfirm || c.sync.blocked), 'gold'],
      ['both', 'changed in both places', (c) => c.sync && c.sync.conflict, 'gold'],
      ['updated', 'updated from char-sheet', (c) => c.sync && c.sync.pulled.length && !c.sync.needsConfirm, 'ok'],
    ].map(([key, text, test, kind]) => ({ key, text, test, kind, n: list.filter(test).length })).filter((g) => g.n);
    if (filter && !groups.some((g) => g.key === filter)) filter = null;
    const chips = groups.map((g) => el('button', { type: 'button', class: `cc-chip cc-chip-btn ${g.kind}`, 'aria-pressed': String(filter === g.key),
      onclick: () => { filter = filter === g.key ? null : g.key; draw(list); } }, `${g.n} ${g.text}`));
    return el('div', { class: 'cc-summary' }, ...chips,
      withCopy.length ? el('span', { class: 'cc-small cc-muted' }, groups.length ? 'Checked against char-sheet just now' : 'Everything matches char-sheet · checked just now') : null);
  }
  let lastUser = null;
  let canRestart = false;
  function draw(list) {
    const g = filter && { unsent: (c) => c.status === 'changed' && !(c.sync && c.sync.conflict), different: (c) => c.status === 'different',
      confirm: (c) => c.sync && (c.sync.needsConfirm || c.sync.blocked), both: (c) => c.sync && c.sync.conflict,
      updated: (c) => c.sync && c.sync.pulled.length && !c.sync.needsConfirm }[filter];
    $('summary').replaceChildren(summary(list));
    $('list').replaceChildren(...list.filter((c) => !g || g(c)).map((c) => cardFor(c, lastUser)));
  }

  async function load(user) {
    lastUser = user;
    try {
      const [list, set] = await Promise.all([api('GET', '/api/characters'), api('GET', '/api/settings').catch(() => null)]);
      canRestart = user.role === 'dm' || !!(set && set.settings.playerRestart);
      draw(list);
      if (!list.length) {
        $('list').replaceChildren(el('p', { class: 'cc-muted' },
          user.role === 'dm' ? 'No characters in this campaign yet. Add a character slot for each player.' : 'Your character was not found.'));
      }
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
    $('scope').textContent = user.role === 'dm' ? `${user.campaignName} · every character in the campaign` : `${user.campaignName} · your character`;
    if (user.role === 'dm') {
      $('dm-actions').hidden = false;
      $('add-slot').addEventListener('click', () => { $('slot-form').hidden = false; $('slot-name').focus(); });
      $('slot-cancel').addEventListener('click', () => { $('slot-form').hidden = true; });
      $('slot-form').addEventListener('submit', (e) => {
        e.preventDefault();
        // One slot per tap: a double tap would make two characters in char-sheet.
        window.CC.busy($('slot-form').querySelector('[type=submit]'), async () => {
          try {
            await api('POST', '/api/characters/slots', { name: $('slot-name').value, password: $('slot-pw').value });
            $('slot-form').reset();
            $('slot-form').hidden = true;
            window.CC.toast('Slot created in char-sheet.');
            load(user);
          } catch (err) {
            showMsg($('msg'), err.message, 'err');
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
        $('msg').append(' ', el('button', { type: 'button', class: 'lt-btn', onclick: (e) => window.CC.busy(e.currentTarget, async () => {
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
