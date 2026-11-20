// Written by Irmak Hakman — 2026-11-20 13:42
// Character screen: the whole character, now or as a backup saved it (Character Creator's copy, the char-sheet sheet
// and the pictures), with the one Send to char-sheet button and the Backups section (backups, backup files).

(function () {
  const { api, el, page, showMsg } = window.CC;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  const versionId = params.get('version');
  const q = encodeURIComponent(id || '');
  const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const ABN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const SKILLS = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'];
  const mod = (s) => Math.floor((Number(s) - 10) / 2);
  const sg = (n) => (n >= 0 ? `+${n}` : String(n));
  const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';
  const yes = (v) => v === true || v === 'true' || v === 1 || v === '1';
  const parse = (s) => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const when = (iso) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const STATUS = { synced: ['In sync with char-sheet', 'ok'], changed: ['Changed here · not sent yet', 'gold'], empty: ['Not in Character Creator yet', ''] };

  const kv = (pairs) => el('div', { class: 'cv-kv' }, pairs.filter((p) => p && has(p[1])).map(([k, v]) => el('div', null, el('span', null, k), el('strong', null, String(v)))));
  const sec = (title, ...kids) => el('section', { class: 'lt-panel cv-sec' }, el('h2', null, title), ...kids);
  const sub = (title, ...kids) => el('div', { class: 'cv-sec' }, el('h3', null, title), ...kids);
  const list = (items) => (items.length ? el('ul', { class: 'cv-list' }, items.map((x) => el('li', null, x))) : el('p', { class: 'cc-muted', style: 'margin:0' }, 'none'));
  const table = (head, rows) => el('div', { class: 'cv-scroll' }, el('table', { class: 'cv-table' },
    el('thead', null, el('tr', null, head.map((h) => el('th', null, h)))),
    el('tbody', null, rows.map((r) => el('tr', null, r.map((c, i) => el('td', null, i === 0 ? el('strong', null, String(c)) : c)))))));
  const ref = (x) => (x ? `${x.name}${x.source ? ` (${x.source})` : ''}` : '–');

  // ── Character Creator's copy ──
  function ccPart(c) {
    if (!c) return [el('p', { class: 'cc-muted', style: 'margin:0' }, 'Character Creator had no copy of this character.')];
    const d = c.derived || {};
    const ab = c.abilities || {};
    const saves = new Set(c.saves || []);
    const sp = c.spells || {};
    const spellRows = [
      ...(sp.cantrips || []).map((s) => [s.name, 'cantrip', s.source || '', 'class']),
      ...(sp.prepared || []).map((s) => [s.name, s.level !== undefined ? String(s.level) : '', s.source || '', 'prepared']),
      ...(sp.known || []).map((s) => [s.name, s.level !== undefined ? String(s.level) : '', s.source || '', 'known']),
      ...(sp.granted || []).map((s) => [s.name, s.level === 0 ? 'cantrip' : s.level !== undefined && s.level !== null ? String(s.level) : '', s.source || '', `always prepared${s.from ? ` · ${s.from}` : ''}`]),
    ];
    const details = c.details || {};
    return [
      kv([
        ['Level', d.level], ['Classes', (c.classes || []).map((k) => `${k.name} ${k.level}${k.subclass ? ` (${k.subclass.name})` : ''}`).join(' / ')],
        ['Species', c.species ? `${c.species.name}${c.species.version ? ` (${c.species.version})` : ''}` : ''], ['Background', c.background ? c.background.name : ''],
        ['Max HP', d.hpMax], ['Proficiency bonus', has(d.proficiencyBonus) ? sg(Number(d.proficiencyBonus)) : ''], ['Speed', has(d.speed) ? `${d.speed} ft` : ''],
        ['Initiative', has(d.initiative) ? sg(Number(d.initiative)) : ''], ['Hit dice', d.hitDice], ['Ability scores by', { standardArray: 'Standard array', pointBuy: 'Point buy', rolled: 'Rolled' }[ab.method] || ab.method],
        ['Alignment', details.alignment], ['Languages', details.languages],
      ]),
      ab.scores ? sub('Ability scores', table(['Ability', 'Base', 'Bonus', 'Score', 'Modifier', 'Saving throw'],
        AB.map((a) => [ABN[a], ab.base && has(ab.base[a]) ? String(ab.base[a]) : '–', ab.bonus && ab.bonus[a] ? sg(ab.bonus[a]) : '–', String(ab.scores[a]), sg(mod(ab.scores[a])),
          saves.has(a) ? `${sg(mod(ab.scores[a]) + (Number(d.proficiencyBonus) || 0))} (proficient)` : sg(mod(ab.scores[a]))]))) : null,
      sub('Proficiencies', kv([
        ['Skills', (c.skills || []).join(', ') || 'none'], ['Expertise', (c.expertise || []).join(', ')], ['Armor', (d.armor || []).join(', ')],
        ['Weapons', (d.weapons || []).join(', ')], ['Tools', d.tool], ['Species traits', (d.traits || []).join(', ')],
      ])),
      sub('Feats', list((c.feats || []).map((f) => `${ref(f)}${f.from ? ` · ${f.from}` : ''}`))),
      sub('Features', list(d.features || [])),
      sub(`Spells${sp.ability ? ` (spellcasting ability ${ABN[sp.ability] || String(sp.ability).toUpperCase()})` : ''}`,
        spellRows.length ? table(['Spell', 'Level', 'Book', 'How'], spellRows) : el('p', { class: 'cc-muted', style: 'margin:0' }, 'none')),
      (c.levelLog || []).length ? sub('Level ups', table(['Level', 'Class', 'Hit points', 'Subclass', 'Feats'], c.levelLog.map((l) => [String(l.level), `${l.class} ${l.classLevel}`,
        l.hp ? `+${l.hp.gain}${l.hp.method ? ` (${l.hp.method}${l.hp.rolled ? `, rolled ${l.hp.rolled}` : ''})` : ''}` : '–', l.subclass || '–', (l.feats || []).join(', ') || '–']))) : null,
      c.equipment ? sub('Starting equipment', el('p', { style: 'margin:0' }, `Option ${c.equipment}`)) : null,
      details.appearance ? sub('Appearance', el('p', { class: 'cv-text' }, details.appearance)) : null,
      details.backstory ? sub('Backstory', el('p', { class: 'cv-text' }, details.backstory)) : null,
      c.restoredFrom ? el('p', { class: 'cc-msg', style: 'margin:0' }, `Restored here from ${c.restoredFrom.what === 'file' ? 'an uploaded backup file' : `the backup from ${when(c.restoredFrom.at)}`}: the next Send to char-sheet puts that whole sheet and its pictures back.`) : null,
      el('details', { class: 'cv-more' }, el('summary', null, 'Every value Character Creator keeps (raw data)'), el('pre', { class: 'cv-raw' }, JSON.stringify(c, null, 2))),
    ];
  }

  // ── The char-sheet sheet ──
  function sheetPart(s, error) {
    if (error) return [el('p', { class: 'cc-msg err', style: 'margin:0' }, error)];
    if (!s) return [el('p', { class: 'cc-muted', style: 'margin:0' }, 'This backup holds no char-sheet sheet (saved before complete backups).')];
    if (!Object.keys(s).length) return [el('p', { class: 'cc-muted', style: 'margin:0' }, 'The char-sheet sheet is empty.')];
    const items = parse(s._items);
    const spells = parse(s._spells);
    const coins = [['pp2', 'pp'], ['gp', 'gp'], ['ep', 'ep'], ['sp', 'sp'], ['cp', 'cp']].filter(([k]) => has(s[k]) && Number(s[k])).map(([k, l]) => `${s[k]} ${l}`).join(' · ');
    const text = (k, label) => (has(s[k]) ? sub(label, el('p', { class: 'cv-text' }, String(s[k]))) : null);
    // Every field, as stored: the lists (keys starting with _) are shown readable.
    const raw = Object.keys(s).sort().map((k) => {
      let v = s[k];
      if (typeof v === 'string' && /^[[{]/.test(v.trim())) { try { v = JSON.stringify(JSON.parse(v), null, 2); } catch { /* as it is */ } }
      else if (typeof v !== 'string') v = JSON.stringify(v);
      return [k, el('pre', { class: 'cv-text', style: 'font:inherit;white-space:pre-wrap;margin:0' }, v === '' ? '(empty)' : v)];
    });
    return [
      kv([
        ['Name', s.name], ['Class', [s.class, s.subclass ? `(${s.subclass})` : ''].filter(Boolean).join(' ')], ['Level', s.level], ['Species', s.species], ['Background', s.background],
        ['Hit points', has(s.hpcur) || has(s.hpmax) ? `${has(s.hpcur) ? s.hpcur : '–'} / ${has(s.hpmax) ? s.hpmax : '–'}` : ''], ['Temp HP', s.hptemp], ['Armor class', s.ac],
        ['Speed', has(s.speed) ? `${s.speed} ft` : ''], ['Initiative', s.init], ['Proficiency bonus', s.profbonus], ['Hit dice', s.hd], ['Coins', coins], ['Alignment', s.alignment],
      ]),
      AB.some((a) => has(s[a])) ? sub('Ability scores', table(['Ability', 'Score', 'Modifier', 'Saving throw'],
        AB.map((a) => [ABN[a], has(s[a]) ? String(s[a]) : '–', has(s[a]) ? sg(mod(s[a])) : '–', `${has(s[`save-${a}`]) ? s[`save-${a}`] : '–'}${yes(s[`save-prof-${a}`]) ? ' (proficient)' : ''}`]))) : null,
      SKILLS.some((n, i) => yes(s[`sk-prof-${i}`])) ? sub('Skills', list(SKILLS.map((n, i) => (yes(s[`sk-prof-${i}`]) ? `${n}${yes(s[`sk-exp-${i}`]) ? ' (expertise)' : ''}${has(s[`sk-${i}`]) ? ` ${s[`sk-${i}`]}` : ''}` : null)).filter(Boolean))) : null,
      sub('Proficiencies', kv([['Armor', s['prof-armor']], ['Weapons', s['prof-wpn']], ['Tools', s['prof-tools']], ['Languages', s.languages]])),
      items.length ? sub(`Items (${items.length})`, table(['Item', 'Quantity', 'Equipped', 'Notes'], items.map((x) => [x.name || '?', has(x.quantity) ? String(x.quantity) : '1', yes(x.equipped) ? 'yes' : '', x.notes || x.description || '']))) : null,
      spells.length ? sub(`Spells (${spells.length})`, table(['Spell', 'Level', 'Prepared', 'Book'], spells.slice().sort((a, b) => (Number(a.level) || 0) - (Number(b.level) || 0) || String(a.name).localeCompare(String(b.name)))
        .map((x) => [x.name || '?', Number(x.level) ? String(x.level) : 'cantrip', yes(x.prepared) ? 'yes' : '', x.book || '']))) : null,
      text('feats', 'Feats'), text('features', 'Features and traits'), text('appearance', 'Appearance'), text('backstory', 'Backstory'), text('notes', 'Notes'),
      el('details', { class: 'cv-more' }, el('summary', null, `Every field on the sheet (${raw.length})`), table(['Field', 'Value'], raw)),
    ];
  }

  function picturesPart(pics) {
    if (!pics) return [el('p', { class: 'cc-muted', style: 'margin:0' }, versionId ? 'This backup holds no pictures (saved before complete backups).' : 'The pictures could not be read from char-sheet.')];
    if (!pics.length) return [el('p', { class: 'cc-muted', style: 'margin:0' }, 'No pictures.')];
    return [el('div', { class: 'cv-pics' }, pics.map((p) => el('figure', null,
      p.url ? el('a', { href: p.url, target: '_blank', rel: 'noopener' }, el('img', { src: p.url, alt: p.name, loading: 'lazy' }))
        : el('div', { class: 'cc-muted cc-small', style: 'aspect-ratio:1;display:grid;place-items:center;border:1px dashed var(--rule);border-radius:var(--r-md)' }, 'missing in char-sheet'),
      el('figcaption', { class: 'cc-small' }, p.name, p.isPortrait ? el('span', { class: 'cc-chip ok', style: 'margin-left:6px' }, 'portrait') : null))))];
  }

  function render(v, versions, user) {
    const name = v.name || (v.character && v.character.name) || (v.sheet && v.sheet.name) || 'Unnamed';
    document.title = `${name} · Character Creator`;
    shownName = name;
    const portrait = (v.pictures || []).find((p) => p.isPortrait && p.url);
    const [label, kind] = STATUS[v.status] || ['', ''];
    const meta = versionId
      ? [el('span', { class: 'cc-chip gold' }, `Backup from ${when(v.at)}`), el('span', { class: 'cc-small cc-muted' }, [v.reason, v.actor ? `by ${v.actor}` : ''].filter(Boolean).join(' · ')),
        v.complete ? el('span', { class: 'cc-chip ok' }, 'Complete') : el('span', { class: 'cc-chip', style: 'color:var(--blood)' }, 'Incomplete')]
      : [el('span', { class: 'cc-chip ok' }, `Now (${when(v.at)})`), label ? el('span', { class: 'cc-chip ' + kind }, label) : null];
    const transfers = !versionId && v.character ? el('div', { class: 'cc-small cc-muted', style: 'display:flex;flex-direction:column;gap:2px' },
      el('span', null, 'Last sent to char-sheet: ', el('strong', { style: 'color:var(--bone)' }, v.sentAt ? when(v.sentAt) : 'never')),
      el('span', null, 'Last downloaded from char-sheet: ', el('strong', { style: 'color:var(--bone)' }, v.downloadedAt ? when(v.downloadedAt) : 'never'), v.downloadedAt && v.downloadedHow === 'auto' ? ' (automatic update: char-sheet changed)' : '')) : null;
    $('head').replaceChildren(...[
      portrait ? el('img', { class: 'cv-portrait', src: portrait.url, alt: `Portrait of ${name}` }) : null,
      el('div', { class: 'cv-head-text' },
        el('h1', null, name),
        v.character ? el('p', { class: 'cc-muted', style: 'margin:0' }, [`Level ${v.character.derived.level}`, (v.character.classes || []).map((k) => `${k.name} ${k.level}`).join(' / '), v.character.species && v.character.species.name, v.character.background && v.character.background.name].filter(Boolean).join(' · ')) : null,
        el('div', { class: 'cv-when' }, ...meta),
        transfers,
        versionId ? el('p', { class: 'cc-msg', style: 'margin:0' }, 'You are looking at a backup, not the character as it is now. Nothing changes unless you press Restore this backup.') : null,
        el('div', { class: 'cc-actions' },
          versionId ? el('a', { class: 'lt-btn', href: `/character?id=${q}` }, 'Back to the character now') : null,
          versionId && v.character ? el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: () => restore(v, user) }, 'Restore this backup') : null,
          !versionId && v.character && v.status === 'changed' ? el('a', { class: 'lt-btn lt-btn-primary', href: '#send' }, 'Go to Send to char-sheet') : null,
          !versionId ? el('a', { class: 'lt-btn', href: `/print?id=${q}`, target: '_blank', rel: 'noopener' }, 'Print') : null,
          el('a', { class: 'lt-btn', href: '#backups' }, 'Backups')))].filter(Boolean));

    // Tabs: one part at a time keeps a long character readable.
    const parts = {
      cc: ['Character Creator', () => ccPart(v.character)],
      sheet: ['char-sheet sheet', () => sheetPart(v.sheet, v.sheetError)],
      pics: [`Pictures${v.pictures ? ` (${v.pictures.length})` : ''}`, () => picturesPart(v.pictures)],
    };
    let tab = (() => { try { return sessionStorage.getItem('cv-tab') || 'cc'; } catch { return 'cc'; } })();
    if (!parts[tab]) tab = 'cc';
    const draw = () => {
      const tabs = el('div', { class: 'cv-tabs', role: 'tablist' }, Object.entries(parts).map(([k, [t]]) => el('button', {
        type: 'button', role: 'tab', 'aria-selected': String(k === tab),
        onclick: () => { tab = k; try { sessionStorage.setItem('cv-tab', k); } catch { /* not kept */ } draw(); },
      }, t)));
      $('body').replaceChildren(...[tabs, sec(parts[tab][0], ...parts[tab][1]().filter(Boolean)), sendPanel(v, user), backupsPanel(v, versions, user)].filter(Boolean));
      if (location.hash === '#backups' || location.hash === '#send') $(location.hash.slice(1))?.scrollIntoView();
    };
    draw();
  }

  // ── Backups: taken only before a Send to char-sheet (and by hand); backup files to download and upload ──
  const NEW_REASONS = /^(Before sending to char-sheet|Saved by hand|Uploaded backup file)/;
  function backupsPanel(v, versions, user) {
    const isDm = user.role === 'dm';
    const fileRow = el('div', { class: 'cv-sec' },
      el('h3', null, 'Backup file'),
      el('p', { style: 'margin:0' }, 'A file on your computer with the whole character: the Character Creator copy, the char-sheet sheet and its pictures.'),
      el('div', { class: 'cc-actions' },
        el('a', { class: 'lt-btn', href: `/api/characters/${q}/export`, download: '' }, 'Download backup file'),
        el('button', { type: 'button', class: 'lt-btn', onclick: () => upload(user) }, 'Upload backup file')),
      el('p', { class: 'cc-small cc-muted', style: 'margin:0' }, 'Uploading changes only Character Creator. The file’s char-sheet sheet and pictures go to char-sheet when you press Send to char-sheet.'));
    if (!isDm) return el('section', { id: 'backups', class: 'lt-panel cv-sec' }, el('h2', null, 'Backups'), fileRow);
    const list = versions || [];
    const rows = list.map((x) => {
      const here = String(x.id) === String(versionId);
      return el('div', { class: 'cv-bk' + (here ? ' here' : '') },
        el('div', { class: 'cv-bk-what' },
          el('strong', null, when(x.at)),
          el('span', null, x.reason, x.actor ? ` · by ${x.actor}` : ''),
          el('span', { class: 'cc-small cc-muted' }, [x.level ? `Level ${x.level}` : '', x.summary].filter(Boolean).join(' · '))),
        el('div', { class: 'cc-actions', style: 'align-items:center' },
          x.complete ? el('span', { class: 'cc-chip ok', title: 'Character Creator copy, the whole char-sheet sheet and its pictures' }, `Complete${x.pictures ? ` · ${x.pictures} picture${x.pictures === 1 ? '' : 's'}` : ''}`)
            : el('span', { class: 'cc-chip', style: 'color:var(--blood)', title: 'Saved before complete backups: the char-sheet sheet or its pictures are missing' }, 'Incomplete'),
          NEW_REASONS.test(x.reason) ? null : el('span', { class: 'cc-chip', title: 'Taken automatically by an earlier version of Character Creator, before backups were limited to sends' }, 'older automatic'),
          here ? el('span', { class: 'cc-chip gold' }, 'showing') : el('a', { class: 'lt-btn', href: `/character?id=${q}&version=${x.id}` }, 'View'),
          x.hasCc ? el('button', { type: 'button', class: 'lt-btn', onclick: () => restore(x, user) }, 'Restore') : null,
          el('button', { type: 'button', class: 'lt-btn lt-btn-danger', onclick: () => removeBackup(x) }, 'Delete')));
    });
    return el('section', { id: 'backups', class: 'lt-panel cv-sec' },
      el('h2', null, 'Backups'),
      el('p', { style: 'margin:0' }, 'Character Creator takes a complete backup (its copy, the whole char-sheet sheet and the pictures) each time you send to char-sheet. Nothing else takes one. You can also take one yourself.'),
      el('div', { class: 'cv-sec' },
        el('div', { style: 'display:flex;flex-wrap:wrap;gap:var(--s2);align-items:center;justify-content:space-between' },
          el('h3', null, `Backups kept in Character Creator (${list.length})`),
          el('button', { type: 'button', class: 'lt-btn', onclick: () => takeBackup(user) }, 'Take a backup now')),
        rows.length ? el('div', { class: 'cv-bk-list' }, rows) : el('p', { class: 'cc-muted', style: 'margin:0' }, 'No backups yet. One is taken the next time you send to char-sheet.')),
      fileRow);
  }

  // Unsent changes are lost when cc's copy is replaced (restore, upload): said plainly before anything changes.
  const lossText = (name) => `${name} has changes in Character Creator that were NOT sent to char-sheet. They will be LOST.`;
  async function currentStatus() {
    try { return (await api('GET', `/api/characters/${q}`)).status; } catch { return null; }
  }

  async function restore(x, user) {
    const status = await currentStatus();
    const name = shownName || 'This character';
    const parts = [
      `Restore the backup from ${when(x.at)}?`,
      status === 'changed' ? lossText(name) : 'Nothing is lost: char-sheet already has everything from Character Creator.',
      x.complete ? 'char-sheet does not change now. When you press Send to char-sheet, the whole char-sheet sheet and pictures of this backup go back too.'
        : 'This backup is incomplete (saved before complete backups): only the Character Creator copy comes back. char-sheet does not change now.',
    ];
    if (!confirm(parts.join('\n\n'))) return;
    try {
      await api('POST', `/api/characters/${q}/versions/${x.id}/restore`, {});
      location.href = `/character?id=${q}&done=restored#send`;
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  async function removeBackup(x) {
    if (!confirm(`Delete the backup from ${when(x.at)} (${x.reason})? This cannot be undone.`)) return;
    try {
      await api('DELETE', `/api/characters/${q}/versions/${x.id}`);
      if (String(x.id) === String(versionId)) { location.href = `/character?id=${q}&done=deleted#backups`; return; }
      showMsg($('msg'), 'Backup deleted.', 'ok');
      loadAgain();
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  async function takeBackup() {
    try {
      const before = (await api('GET', `/api/characters/${q}/versions`)).length;
      await api('POST', `/api/characters/${q}/versions`);
      const after = (await api('GET', `/api/characters/${q}/versions`)).length;
      showMsg($('msg'), after > before ? 'Backup taken.' : 'Nothing changed since the last backup, so no new one was needed.', 'ok');
      loadAgain();
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  // Upload a backup file: read it, show what changes, change Character Creator only on Confirm.
  function upload() {
    const input = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      input.remove();
      if (!f) return;
      let file;
      try { file = JSON.parse(await f.text()); } catch { showMsg($('msg'), 'That file is not a Character Creator backup file.', 'err'); return; }
      try {
        const pv = await api('POST', `/api/characters/${q}/import`, { file, preview: true });
        const ok = await window.CC.confirmChanges({
          title: 'Upload this backup file?',
          intro: `File: ${pv.name || '?'}, from ${pv.exportedAt ? new Date(pv.exportedAt).toLocaleString() : '?'}${pv.fromCampaign ? ` (${pv.fromCampaign})` : ''}. Nothing has changed yet.`,
          sections: [
            pv.unsent ? { heading: 'Unsent changes will be lost', note: lossText(pv.name || 'This character') + ' Uploading replaces the Character Creator copy.', warn: true } : null,
            pv.otherCharacter ? { heading: 'Different character', note: 'This file was made from a different character or campaign. Uploading replaces this character with it.', warn: true } : null,
            pv.cc.length ? { heading: 'Character Creator copy: replaced now', rows: pv.cc } : null,
            pv.sheet.length ? { heading: 'char-sheet sheet: only when you send', rows: pv.sheet, note: 'char-sheet does not change now. When you press Send to char-sheet, the whole sheet goes back to the file: HP, items, coins, notes and spells.' } : null,
            pv.pictures ? { heading: 'Pictures', note: pv.pictures } : null,
          ],
          confirmText: 'Confirm upload',
        });
        if (!ok) { showMsg($('msg'), 'Not uploaded. Nothing was changed.', ''); return; }
        await api('POST', `/api/characters/${q}/import`, { file });
        location.href = `/character?id=${q}&done=uploaded#send`;
      } catch (err) { showMsg($('msg'), err.message, 'err'); }
    });
    document.body.append(input);
    input.click();
  }

  // The one place anything is sent to char-sheet: this button, under the character, for "now" only.
  function sendPanel(v, user) {
    if (versionId || !v.character) return null;
    const changed = v.status === 'changed';
    const done = { restored: DONE.restored, uploaded: DONE.uploaded }[params.get('done')];
    return el('section', { id: 'send', class: 'lt-panel cv-sec' },
      el('h2', null, 'Send to char-sheet'),
      done ? el('p', { class: 'cc-msg ok', style: 'margin:0' }, done) : null,
      el('p', { style: 'margin:0' }, changed
        ? 'Character Creator has changes char-sheet does not have yet. Sending shows exactly what will be written first; nothing is sent until you confirm.'
        : 'char-sheet already has everything from Character Creator.'),
      v.pendingRestore ? el('p', { class: 'cc-msg', style: 'margin:0' }, `Sending puts back the whole char-sheet sheet and pictures ${v.pendingRestore.what === 'file' ? 'from the uploaded backup file' : `of the backup from ${when(v.pendingRestore.at)}`}.`) : null,
      el('p', { class: 'cc-small cc-muted', style: 'margin:0' }, `Last sent: ${v.sentAt ? when(v.sentAt) : 'never'}. A complete backup is taken first (see Backups below). This is the only button in Character Creator that changes char-sheet.`),
      el('div', { class: 'cc-actions' }, el('button', { type: 'button', class: changed ? 'lt-btn lt-btn-primary' : 'lt-btn', onclick: () => send(v, user) }, 'Send to char-sheet')));
  }

  async function send(v, user) {
    const name = v.name || 'this character';
    try {
      // What would be written, in a separate window first; only "Confirm" sends.
      const pv = await api('POST', `/api/characters/${q}/push`, { preview: true });
      if (pv.nothing) { showMsg($('msg'), `${name}: nothing new to send; char-sheet already has it.`, 'ok'); return; }
      const ok = await window.CC.confirmChanges({
        title: `Send ${name} to char-sheet?`,
        intro: 'Nothing has been sent yet. Only these are written; everything else on the sheet stays as it is.',
        sections: [{ heading: 'Written to the char-sheet sheet', lines: pv.changes }],
        confirmText: 'Confirm and send',
      });
      if (!ok) { showMsg($('msg'), 'Not sent. Nothing was changed.', ''); return; }
      showMsg($('msg'), 'Sending to char-sheet…');
      const out = await api('POST', `/api/characters/${q}/push`);
      await load(user);
      showMsg($('msg'), `${name} sent to char-sheet.${out.changes && out.changes.length ? ` Written: ${out.changes.join('; ')}.` : ' Nothing new to add.'}`, 'ok');
      $('msg').scrollIntoView({ block: 'nearest' });
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  let me = null;
  let shownName = '';
  const loadAgain = () => load(me);
  const DONE = {
    restored: 'Backup restored in Character Creator. char-sheet has not changed: press Send to char-sheet below when you want it there.',
    uploaded: 'Backup file uploaded into Character Creator. char-sheet has not changed: press Send to char-sheet below when you want it there.',
    deleted: 'Backup deleted.',
  };

  async function load(user) {
    me = user;
    try {
      const [v, versions] = await Promise.all([
        versionId ? api('GET', `/api/characters/${q}/versions/${encodeURIComponent(versionId)}`) : api('GET', `/api/characters/${q}/view`),
        user.role === 'dm' ? api('GET', `/api/characters/${q}/versions`).catch(() => null) : Promise.resolve(null),
      ]);
      render(v, versions, user);
      if (v.sync && v.sync.pulled && v.sync.pulled.length) showMsg($('msg'), `Updated from char-sheet just now: ${v.sync.pulled.join(', ')}.`, 'ok');
      else if (DONE[params.get('done')] && !$('msg').textContent) showMsg($('msg'), DONE[params.get('done')], 'ok');
    } catch (err) {
      $('body').replaceChildren();
      showMsg($('msg'), err.message, 'err');
    }
  }

  page({ active: 'characters' }).then((user) => {
    if (!user) return;
    if (!id) { showMsg($('msg'), 'No character chosen.', 'err'); $('body').replaceChildren(); return; }
    if (versionId && user.role !== 'dm') { showMsg($('msg'), 'Only the DM can see backups.', 'err'); $('body').replaceChildren(); return; }
    // A backup never changes, so live updates matter only for "now", which simply reloads.
    window.CC.onLive = (ev) => { if (!versionId && ev.type === 'character' && String(ev.id) === String(id)) load(user); };
    load(user);
  });
})();
