// Written by Irmak Hakman — 2026-11-20 15:58
// Characters page: cards for the campaign's characters (all of them for the DM, the player's own otherwise), the
// sync status with char-sheet, and the DM's "Add character slot".

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const STATUS = {
    synced: ['In sync: the same as char-sheet', 'ok'],
    changed: ['Changed here · not sent yet', 'gold'],
    different: ['Different from char-sheet', 'gold'],
    'charsheet-only': ['In char-sheet · download it to level up here', ''],
    empty: ['Empty slot · ready to build', 'gold'],
  };

  function cardFor(c, user) {
    let [label, kind] = STATUS[c.status] || [c.status, ''];
    if ((c.status === 'changed' || c.status === 'different') && c.differences) label += ` · ${c.differences} difference${c.differences === 1 ? '' : 's'}`;
    // The sync with char-sheet checked when this list loaded (after sign-in and on every visit).
    if (c.sync && c.sync.blocked) [label, kind] = ['Level or class changed in char-sheet · could not back up Character Creator’s copy first, so nothing changed yet (tried again on the next visit)', 'gold'];
    else if (c.sync && c.sync.needsConfirm) [label, kind] = ['Changed in char-sheet (level or class) · its character was taken, backup kept · confirm details', 'gold'];
    else if (c.sync && c.sync.conflict) [label, kind] = ['Changed in char-sheet and here · Send writes Character Creator’s values', 'gold'];
    else if (c.sync && c.sync.pulled.length) [label, kind] = [`Updated from char-sheet: ${c.sync.pulled.join(', ')}`, 'ok'];
    const built = !!c.cc;
    const q = encodeURIComponent(c.charsheetId);
    // Build only for a bare slot; a sheet that already has stats is downloaded, then confirmed and levelled up.
    // Sending, backups and backup files all live on the character screen (View).
    const actions = built
      ? [el('a', { class: c.status === 'synced' ? 'lt-btn' : 'lt-btn lt-btn-primary', href: `/character?id=${q}` }, c.status === 'synced' ? 'View' : 'View & send'),
         c.cc.level === 1 && !c.cc.fromSheet ? el('a', { class: 'lt-btn', href: `/wizard?id=${q}` }, 'Edit') : null,
         el('a', { class: 'lt-btn', href: `/levelup?id=${q}` }, c.cc.needsConfirm ? 'Confirm details & level up' : 'Level up'),
         el('button', { type: 'button', class: 'lt-btn', onclick: () => download(c, user) }, 'Download from char-sheet')]
      : c.status === 'charsheet-only'
        ? [el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => download(c, user) }, 'Download from char-sheet'),
           el('a', { class: 'lt-btn', href: `/character?id=${q}` }, 'View')]
        : [el('a', { class: 'lt-btn lt-btn-primary', href: `/wizard?id=${q}` }, 'Build character'),
           el('a', { class: 'lt-btn', href: `/character?id=${q}#backups` }, 'Upload a backup file')];
    return el('article', { class: 'lt-panel cc-card' },
      el('div', { style: 'display:flex;gap:var(--s3);align-items:center' },
        el('span', { class: 'cc-level', 'aria-label': built ? `Level ${c.cc.level}` : 'Not built' }, built ? String(c.cc.level) : '–'),
        el('div', { style: 'min-width:0' },
          el('h2', null, c.name || 'Unnamed slot'),
          el('div', { class: 'cc-muted' }, built ? c.cc.summary : 'Not built yet'),
          user.role === 'dm' && !c.hasPassword ? el('div', { class: 'cc-muted cc-small' }, 'No password yet: the player chooses one on first sign-in') : null)),
      el('span', { class: 'cc-chip ' + kind }, label),
      built ? transfers(c.cc) : null,
      el('div', { class: 'cc-card-foot' }, actions));
  }

  // When this copy last went to char-sheet and came from it.
  const when = (iso) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function transfers(cc) {
    return el('div', { class: 'cc-small cc-muted', style: 'display:flex;flex-direction:column;gap:2px' },
      el('span', null, 'Last sent to char-sheet: ', el('strong', { style: 'color:var(--bone)' }, cc.sentAt ? when(cc.sentAt) : 'never')),
      el('span', null, 'Last downloaded from char-sheet: ', el('strong', { style: 'color:var(--bone)' }, cc.downloadedAt ? when(cc.downloadedAt) : 'never'),
        cc.downloadedAt && cc.downloadedHow === 'auto' ? ' (automatic update: char-sheet changed)' : ''),
      cc.pendingRestore ? el('span', { style: 'color:var(--arc)' }, `Sending (on View) puts back the whole sheet ${cc.pendingRestore.what === 'file' ? 'from the uploaded backup file' : `of the backup from ${when(cc.pendingRestore.at)}`}.`) : null);
  }

  // Download replaces cc's copy with the char-sheet sheet; no backup is taken, so unsent changes are named first.
  async function download(c, user) {
    if (c.cc) {
      const text = c.status === 'changed'
        ? `${c.name} has changes in Character Creator that were NOT sent to char-sheet.\n\nDownloading replaces Character Creator's copy with the char-sheet sheet, and those changes will be LOST.\n\nchar-sheet itself does not change. Download anyway?`
        : `Replace ${c.name}'s copy in Character Creator with the sheet from char-sheet?\n\nNothing is lost: char-sheet already has everything from Character Creator. char-sheet itself does not change.`;
      if (!confirm(text)) return;
    }
    try {
      showMsg($('msg'), 'Downloading from char-sheet…');
      await api('POST', `/api/characters/${encodeURIComponent(c.charsheetId)}/download`);
      showMsg($('msg'), `${c.name || 'Character'} downloaded from char-sheet.`, 'ok');
      load(user);
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  async function load(user) {
    try {
      const list = await api('GET', '/api/characters');
      $('list').replaceChildren(...list.map((c) => cardFor(c, user)));
      // Sync status of the whole list, checked against char-sheet just now.
      const withCopy = list.filter((c) => c.sync);
      const updated = withCopy.filter((c) => c.sync.pulled.length && !c.sync.needsConfirm).map((c) => c.name);
      const confirmNeeded = withCopy.filter((c) => c.sync.needsConfirm).map((c) => c.name);
      const both = withCopy.filter((c) => c.sync.conflict).map((c) => c.name);
      const unsent = list.filter((c) => c.status === 'changed' && !(c.sync && c.sync.conflict)).map((c) => c.name);
      const differ = list.filter((c) => c.status === 'different').map((c) => c.name);
      const parts = [
        updated.length ? `updated from char-sheet: ${updated.join(', ')}` : '',
        confirmNeeded.length ? `changed in char-sheet, confirm details: ${confirmNeeded.join(', ')}` : '',
        both.length ? `changed in both places: ${both.join(', ')}` : '',
        unsent.length ? `not sent to char-sheet yet: ${unsent.join(', ')}` : '',
        differ.length ? `different from char-sheet: ${differ.join(', ')}` : '',
      ].filter(Boolean);
      if (!$('msg').textContent || $('msg').dataset.sync) {
        showMsg($('msg'), withCopy.length ? `Checked against char-sheet just now. ${parts.length ? parts.join(' · ') : 'Everything matches char-sheet.'}` : '', parts.length ? '' : 'ok');
        $('msg').dataset.sync = '1';
      }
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
      showMsg($('msg'), ev.conflict ? 'A character was changed in char-sheet while Character Creator has unsent changes: nothing was overwritten.'
        : `Updated from char-sheet just now: ${ev.pulled.join(', ')}.`, ev.conflict ? '' : 'ok');
      delete $('msg').dataset.sync;
    }
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => window.CC.me && load(window.CC.me), 400);
  };

  page({ active: 'characters' }).then((user) => {
    if (!user) return;
    window.CC.me = user;
    $('scope').textContent = user.role === 'dm'
      ? `${user.campaignName}: every character in this campaign. You can add slots, build, update and level up any of them.`
      : `${user.campaignName}: your character.`;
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
            showMsg($('msg'), 'Slot created in char-sheet.', 'ok');
            load(user);
          } catch (err) {
            showMsg($('msg'), err.message, 'err');
          }
        });
      });
    }
    const saved = new URLSearchParams(location.search).get('saved');
    if (saved !== null) showMsg($('msg'), saved.endsWith('.') ? saved : `${saved || 'Character'} saved.`, 'ok');
    load(user);
  });
})();
