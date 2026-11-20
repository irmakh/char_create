// Written by Irmak Hakman — 2026-11-20 12:29
// Characters page: cards for the campaign's characters (all of them for the DM, the player's own otherwise), the
// sync status with char-sheet, and the DM's "Add character slot".

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const STATUS = {
    synced: ['In sync with char-sheet', 'ok'],
    changed: ['Changed here · not sent yet', 'gold'],
    'charsheet-only': ['In char-sheet · download it to level up here', ''],
    empty: ['Empty slot · ready to build', 'gold'],
  };

  function cardFor(c, user) {
    let [label, kind] = STATUS[c.status] || [c.status, ''];
    // The sync with char-sheet checked when this list loaded (after sign-in and on every visit).
    if (c.sync && c.sync.needsConfirm) [label, kind] = ['Changed in char-sheet (level or class) · confirm details', 'gold'];
    else if (c.sync && c.sync.conflict) [label, kind] = ['Changed in char-sheet and here · Send adds only the changes made here', 'gold'];
    else if (c.sync && c.sync.pulled.length) [label, kind] = [`Updated from char-sheet: ${c.sync.pulled.join(', ')}`, 'ok'];
    const built = !!c.cc;
    const q = encodeURIComponent(c.charsheetId);
    const act = (label, path, primary) => el('button', { type: 'button', class: primary ? 'lt-btn lt-btn-primary' : 'lt-btn', onclick: () => sync(path, c, user) }, label);
    // Build only for a bare slot; a sheet that already has stats is downloaded, then confirmed and levelled up.
    const actions = built
      ? [c.cc.level === 1 && !c.cc.fromSheet ? el('a', { class: 'lt-btn', href: `/wizard?id=${q}` }, 'Edit') : null,
         el('a', { class: 'lt-btn', href: `/levelup?id=${q}` }, c.cc.needsConfirm ? 'Confirm details & level up' : 'Level up'),
         c.status === 'changed' ? act('Send to char-sheet', 'push', true) : null,
         act('Download from char-sheet', 'download')]
      : c.status === 'charsheet-only'
        ? [act('Download from char-sheet', 'download', true)]
        : [el('a', { class: 'lt-btn lt-btn-primary', href: `/wizard?id=${q}` }, 'Build character')];
    const more = el('div', { class: 'cc-actions', style: 'width:100%;gap:var(--s1)' },
      c.status !== 'empty' ? el('a', { class: 'lt-btn lt-btn-quiet', href: `/character?id=${q}` }, 'View') : null,
      user.role === 'dm' ? el('a', { class: 'lt-btn lt-btn-quiet', href: `/history?id=${q}` }, 'History') : null,
      c.status !== 'empty' ? el('a', { class: 'lt-btn lt-btn-quiet', href: `/api/characters/${q}/export`, download: '' }, 'Export') : null,
      el('button', { type: 'button', class: 'lt-btn-quiet', onclick: () => importInto(c, user) }, 'Import'),
      c.status !== 'empty' ? el('a', { class: 'lt-btn lt-btn-quiet', href: `/print?id=${q}`, target: '_blank', rel: 'noopener' }, 'Print') : null);
    actions.push(more);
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
      cc.pendingRestore ? el('span', { style: 'color:var(--arc)' }, `Send to char-sheet puts back the whole sheet and pictures ${cc.pendingRestore.what === 'file' ? 'from the imported file' : `of ${when(cc.pendingRestore.at)}`}.`) : null);
  }

  // Import a character file into this card's character: read it, show the comparison, change only on Confirm.
  function importInto(c, user) {
    const input = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      input.remove();
      if (!f) return;
      let file;
      try { file = JSON.parse(await f.text()); } catch { showMsg($('msg'), 'That file is not a Character Creator character file.', 'err'); return; }
      try {
        const pv = await api('POST', `/api/characters/${encodeURIComponent(c.charsheetId)}/import`, { file, preview: true });
        const ok = await window.CC.confirmChanges({
          title: `Import into ${c.name || 'this character'}?`,
          intro: `File: ${pv.name || '?'}, exported ${pv.exportedAt ? new Date(pv.exportedAt).toLocaleString() : '?'}${pv.fromCampaign ? ` from ${pv.fromCampaign}` : ''}. Nothing has changed yet.`,
          sections: [
            pv.otherCharacter ? { heading: 'Different character', note: 'This file was exported from a different character or campaign. Importing replaces this character with it.', warn: true } : null,
            pv.cc.length ? { heading: 'Character Creator copy', rows: pv.cc } : null,
            pv.sheet.length ? { heading: 'char-sheet sheet: on the next Send', rows: pv.sheet, note: 'char-sheet does not change now. When you press Send to char-sheet, the whole sheet goes back to the file: HP, items, coins, notes and spells.' } : null,
            pv.pictures ? { heading: 'Pictures', note: pv.pictures } : null,
            { heading: 'Undo', note: 'The current state is saved in History first, so this import can be undone.' },
          ],
          confirmText: 'Confirm import',
        });
        if (!ok) { showMsg($('msg'), 'Not imported. Nothing was changed.', ''); return; }
        await api('POST', `/api/characters/${encodeURIComponent(c.charsheetId)}/import`, { file });
        showMsg($('msg'), `${pv.name || 'Character'} imported into Character Creator. char-sheet has not changed: press Send to char-sheet when you want it there.`, 'ok');
        load(user);
      } catch (err) { showMsg($('msg'), err.message, 'err'); }
    });
    document.body.append(input);
    input.click();
  }

  async function sync(path, c, user) {
    if (path === 'download' && c.cc && !confirm(`Replace ${c.name}'s copy here with the sheet from char-sheet? char-sheet itself does not change.`)) return;
    try {
      if (path === 'push') {
        // Show what would be written to char-sheet in a separate window first; only "Confirm" sends.
        const pv = await api('POST', `/api/characters/${encodeURIComponent(c.charsheetId)}/push`, { preview: true });
        if (pv.nothing) { showMsg($('msg'), `${c.name}: nothing new to send; char-sheet already has it.`, 'ok'); return; }
        const ok = await window.CC.confirmChanges({
          title: `Send ${c.name} to char-sheet?`,
          intro: 'Nothing has been sent yet. Only these are written; everything else on the sheet stays as it is.',
          sections: [{ heading: 'Added to the char-sheet sheet', lines: pv.changes }],
          confirmText: 'Confirm and send',
        });
        if (!ok) { showMsg($('msg'), 'Not sent. Nothing was changed.', ''); return; }
      }
      showMsg($('msg'), path === 'push' ? 'Sending to char-sheet…' : 'Downloading from char-sheet…');
      const out = await api('POST', `/api/characters/${encodeURIComponent(c.charsheetId)}/${path}`);
      const what = out && out.changes && out.changes.length ? ` Added: ${out.changes.join('; ')}.` : '';
      showMsg($('msg'), path === 'push' ? `${c.name} sent to char-sheet.${what || ' Nothing new to add.'}` : `${c.name} downloaded from char-sheet.`, 'ok');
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
      const parts = [
        updated.length ? `updated from char-sheet: ${updated.join(', ')}` : '',
        confirmNeeded.length ? `changed in char-sheet, confirm details: ${confirmNeeded.join(', ')}` : '',
        both.length ? `changed in both places: ${both.join(', ')}` : '',
        unsent.length ? `not sent to char-sheet yet: ${unsent.join(', ')}` : '',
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
      $('slot-form').addEventListener('submit', async (e) => {
        e.preventDefault();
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
    }
    const saved = new URLSearchParams(location.search).get('saved');
    if (saved !== null) showMsg($('msg'), saved.endsWith('.') ? saved : `${saved || 'Character'} saved.`, 'ok');
    load(user);
  });
})();
