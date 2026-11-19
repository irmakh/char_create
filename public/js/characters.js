// Written by Irmak Hakman — 2026-11-19 17:10
// Characters page: cards for the campaign's characters (all of them for the DM, the player's own otherwise), the
// sync status with char-sheet, and the DM's "Add character slot".

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const STATUS = {
    synced: ['In sync with char-sheet', 'ok'],
    changed: ['Changed here · not sent yet', 'gold'],
    'charsheet-only': ['In char-sheet · not built here yet', ''],
    empty: ['Empty slot · ready to build', 'gold'],
  };

  function cardFor(c, user) {
    const [label, kind] = STATUS[c.status] || [c.status, ''];
    const built = !!c.cc;
    const actions = built
      ? [el('a', { class: 'lt-btn', href: `/wizard?id=${encodeURIComponent(c.charsheetId)}` }, 'Edit'),
         el('a', { class: 'lt-btn', href: `/levelup?id=${encodeURIComponent(c.charsheetId)}` }, 'Level up')]
      : [el('a', { class: 'lt-btn lt-btn-primary', href: `/wizard?id=${encodeURIComponent(c.charsheetId)}` }, 'Build character')];
    return el('article', { class: 'lt-panel cc-card' },
      el('div', { style: 'display:flex;gap:var(--s3);align-items:center' },
        el('span', { class: 'cc-level', 'aria-label': built ? `Level ${c.cc.level}` : 'Not built' }, built ? String(c.cc.level) : '–'),
        el('div', { style: 'min-width:0' },
          el('h2', null, c.name || 'Unnamed slot'),
          el('div', { class: 'cc-muted' }, built ? c.cc.summary : 'Not built yet'),
          user.role === 'dm' && !c.hasPassword ? el('div', { class: 'cc-muted cc-small' }, 'No password yet: the player chooses one on first sign-in') : null)),
      el('span', { class: 'cc-chip ' + kind }, label),
      el('div', { class: 'cc-card-foot' }, actions));
  }

  async function load(user) {
    try {
      const list = await api('GET', '/api/characters');
      $('list').replaceChildren(...list.map((c) => cardFor(c, user)));
      if (!list.length) {
        $('list').replaceChildren(el('p', { class: 'cc-muted' },
          user.role === 'dm' ? 'No characters in this campaign yet. Add a character slot for each player.' : 'Your character was not found.'));
      }
    } catch (err) {
      showMsg($('msg'), err.message, 'err');
    }
  }

  page({ active: 'characters' }).then((user) => {
    if (!user) return;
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
    load(user);
  });
})();
