// Written by Irmak Hakman — 2026-12-11 21:23
// Character screen: the whole character, now or as a backup saved it, in tabs (Character Creator's copy, the
// char-sheet sheet, Backups with backup files, and the pictures shown from char-sheet). Send to char-sheet is the
// changes panel's button and the button at the end of the sticky tab bar; both open the same confirmation window.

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
  const STATUS = { synced: ['In sync with char-sheet', 'ok'], changed: ['Not sent', 'ac'], different: ['Different from char-sheet', 'ac'], empty: ['Not in Character Creator yet', ''] };

  // ── Building blocks (phone first: tiles and stacked rows instead of wide tables) ──
  const kv = (pairs) => {
    const shown = pairs.filter((p) => p && has(p[1]));
    return shown.length ? el('div', { class: 'cv-kv' }, shown.map(([k, v]) => el('div', null, el('span', null, k), el('strong', null, String(v))))) : null;
  };
  const sub = (title, ...kids) => el('div', { class: 'cv-sub' }, el('h3', null, title), ...kids);
  const none = () => el('p', { class: 'cc-muted', style: 'margin:0' }, 'none');
  const ref = (x) => (x ? `${x.name}${x.source ? ` (${x.source})` : ''}` : '–');
  const NEW = () => el('span', { class: 'cv-new' }, 'not sent');
  // A stat tile; `was` (a value from the copy char-sheet last had) marks it as changed.
  const tile = (label, value, small, was) => el('div', { class: 'cv-tile' + (was !== undefined ? ' chg' : '') },
    el('span', { class: 'k' }, label), el('strong', { class: 'v' }, has(value) ? String(value) : '–'),
    small ? el('span', { class: 's' }, small) : null,
    was !== undefined ? el('span', { class: 'was' }, `was ${was}`) : null);
  const tiles = (...t) => el('div', { class: 'cv-tiles' }, t.filter(Boolean));
  // Six ability tiles: score, modifier and saving throw (● proficient).
  function abilities(get, saveOf, wasOf) {
    return el('div', { class: 'cv-abil' }, AB.map((a) => {
      const sc = get(a);
      const was = wasOf ? wasOf(a) : undefined;
      const save = saveOf(a);
      return el('div', { class: 'cv-tile' + (was !== undefined ? ' chg' : '') },
        el('span', { class: 'k' }, a.toUpperCase()),
        el('strong', { class: 'v' }, has(sc) ? String(sc) : '–'),
        el('span', { class: 's' }, has(sc) ? sg(mod(sc)) : ''),
        save ? el('span', { class: 'save' + (save.prof ? ' prof' : '') }, `Save ${save.value}`) : null,
        was !== undefined ? el('span', { class: 'was' }, `was ${was}`) : null);
    }));
  }
  // Chips (skills, spells); `isNew(x)` marks the ones char-sheet does not have yet.
  const chips = (items, label, isNew) => (items.length
    ? el('div', { class: 'cv-chips' }, items.map((x) => el('span', { class: 'cv-chipx' + (isNew && isNew(x) ? ' chg' : '') }, label ? label(x) : x)))
    : none());
  // Stacked rows: [{ title, meta, isNew }].
  const rows = (items) => (items.length
    ? el('div', { class: 'cv-rows' }, items.map((x) => el('div', { class: 'cv-row' + (x.isNew ? ' chg' : '') },
      el('div', null, el('strong', null, x.title), x.isNew ? NEW() : null), x.meta ? el('span', { class: 'cc-small cc-muted' }, x.meta) : null)))
    : none());
  const text = (t) => el('p', { class: 'cv-text' }, t);
  const byLevel = (a, b) => (a === 'Cantrips' ? -1 : b === 'Cantrips' ? 1 : a.localeCompare(b, undefined, { numeric: true }));

  // ── What differs from char-sheet (now only), with the Send button ──
  const SHOW_ROWS = 5;
  function changesPanel(v, user) {
    const ch = v.changes;
    if (versionId || !ch || !v.character) return null;
    // Each difference: what char-sheet has now (struck through) → what Character Creator has (a Send writes it).
    const li = (r) => el('li', null,
      el('span', { class: 'k' }, r.label),
      r.before ? el('span', { class: 'was' }, r.before) : null,
      r.before ? el('span', { class: 'arr', 'aria-hidden': 'true' }, '→') : null,
      el('span', { class: 'now' }, r.before ? r.after : `+ ${r.after}`));
    const n = ch.rows.length;
    const title = ch.never ? 'Not on char-sheet yet'
      : `${n ? `${n} ` : ''}${ch.unsent ? `change${n === 1 ? '' : 's'} not sent to char-sheet` : `difference${n === 1 ? '' : 's'} from char-sheet`}`.replace(/^c/, 'C').replace(/^d/, 'D');
    const done = { restored: DONE.restored, uploaded: DONE.uploaded }[doneKey];
    return el('div', { id: 'send', class: 'cv-sec', 'aria-labelledby': 'cv-chg-h' },
      el('h2', { id: 'cv-chg-h' }, title),
      done ? el('p', { class: 'cc-msg ok', style: 'margin:0' }, done) : null,
      v.pendingRestore ? el('p', { class: 'cc-msg', style: 'margin:0' }, `Send puts back the whole char-sheet sheet ${v.pendingRestore.what === 'file' ? 'from the uploaded backup file' : `of the backup from ${when(v.pendingRestore.at)}`}.`) : null,
      ch.never ? el('p', { style: 'margin:0' }, 'The char-sheet sheet is empty: Send puts the whole character there.') : null,
      !ch.never && n ? el('div', { class: 'cv-chg-cols' }, el('span', null, 'Field'), el('span', null, 'In char-sheet now → After sending')) : null,
      !ch.never && n ? el('ul', { class: 'cc-diff' }, ch.rows.slice(0, SHOW_ROWS).map(li)) : null,
      !ch.never && n > SHOW_ROWS ? el('details', { class: 'cv-more' }, el('summary', null, `Show all ${n}`), el('ul', { class: 'cc-diff' }, ch.rows.slice(SHOW_ROWS).map(li))) : null,
      !ch.never && !n ? el('p', { style: 'margin:0' }, 'Changed here since char-sheet last matched it.') : null,
      ch.sendError ? el('p', { class: 'cc-msg err', style: 'margin:0' }, ch.sendError) : null,
      el('div', { class: 'cc-actions' }, el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: (e) => window.CC.busy(e.currentTarget, () => send(v, user)) }, n ? `Send ${n} change${n === 1 ? '' : 's'}` : 'Send to char-sheet')),
      el('details', { class: 'cc-how' }, el('summary', null, 'How sending works'),
        el('p', null, 'Each line shows char-sheet now → what Character Creator has. Send writes Character Creator’s values exactly, so afterwards both are the same. char-sheet’s own things (current HP, armor class, items, coins, notes) stay as they are.'),
        el('p', null, `A complete backup is taken first (Backups tab). Send is the only button that changes char-sheet. Last sent: ${v.sentAt ? when(v.sentAt) : 'never'}.`),
        ch.send && ch.send.length ? el('ul', { class: 'cv-list' }, ch.send.map((x) => el('li', null, x))) : null));
  }

  // ── Character Creator's copy; `sent` = the copy char-sheet last had (changed values are marked against it) ──
  function ccPart(c, sent) {
    if (!c) return [el('p', { class: 'cc-muted', style: 'margin:0' }, versionId ? 'Character Creator had no copy of this character then.' : 'Character Creator has no copy of this character yet.')];
    const d = c.derived || {};
    const ab = c.abilities || {};
    const sd = sent ? sent.derived || {} : null;
    const was = (now, then) => (sent && String(now ?? '') !== String(then ?? '') ? (has(then) ? String(then) : '–') : undefined);
    const saves = new Set(c.saves || []);
    const pb = Number(d.proficiencyBonus) || 0;
    const sp = c.spells || {};
    const isNewBy = (f, key) => { if (!sent) return () => false; const had = new Set(f(sent)); return (x) => !had.has(key(x)); };
    const spellNames = (x) => [...(x.spells?.cantrips || []), ...(x.spells?.prepared || []), ...(x.spells?.known || []), ...(x.spells?.granted || [])].map((s) => s.name);
    const newSpell = isNewBy(spellNames, (s) => s.name);
    const featKey = (f) => `${f.name}|${f.from || ''}`;
    const newFeat = isNewBy((x) => (x.feats || []).map(featKey), featKey);
    const newFeature = isNewBy((x) => x.derived?.features || [], (f) => f);
    const newSkill = isNewBy((x) => x.skills || [], (s) => s);
    const exp = new Set(c.expertise || []);
    const lvl = (s) => (s.level === 0 ? 'Cantrips' : has(s.level) ? `Level ${s.level}` : 'Spells');
    const groups = {};
    for (const s of [...(sp.cantrips || []).map((x) => ({ ...x, level: 0 })), ...(sp.prepared || []), ...(sp.known || [])]) (groups[lvl(s)] ||= []).push(s);
    const details = c.details || {};
    return [
      kv([
        ['Classes', (c.classes || []).map((k) => `${k.name} ${k.level}${k.subclass ? ` (${k.subclass.name})` : ''}`).join(' / ')],
        ['Species', c.species ? `${c.species.name}${c.species.version ? ` (${c.species.version})` : ''}` : ''], ['Background', c.background ? c.background.name : ''],
        ['Alignment', details.alignment], ['Languages', details.languages],
      ]),
      tiles(
        tile('Level', d.level, null, sd ? was(d.level, sd.level) : undefined),
        tile('Max HP', d.hpMax, null, sd ? was(d.hpMax, sd.hpMax) : undefined),
        tile('Proficiency', has(d.proficiencyBonus) ? sg(pb) : '', null, sd ? was(d.proficiencyBonus, sd.proficiencyBonus) : undefined),
        tile('Speed', has(d.speed) ? `${d.speed} ft` : ''),
        tile('Initiative', has(d.initiative) ? sg(Number(d.initiative)) : '', null, sd ? was(d.initiative, sd.initiative) : undefined),
        tile('Hit dice', d.hitDice, null, sd ? was(d.hitDice, sd.hitDice) : undefined)),
      ab.scores ? sub('Ability scores',
        abilities((a) => ab.scores[a], (a) => ({ value: sg(mod(ab.scores[a]) + (saves.has(a) ? pb : 0)), prof: saves.has(a) }),
          sent && sent.abilities ? (a) => was(ab.scores[a], sent.abilities.scores[a]) : null),
        el('p', { class: 'cc-small cc-muted', style: 'margin:0' }, `● = proficient saving throw${ab.method ? ` · scores by ${{ standardArray: 'standard array', pointBuy: 'point buy', rolled: 'rolling' }[ab.method] || ab.method}` : ''}`)) : null,
      sub('Skills', chips(c.skills || [], (s) => `${s}${exp.has(s) ? ' · expertise' : ''}`, newSkill)),
      sub('Proficiencies', kv([['Armor', (d.armor || []).join(', ')], ['Weapons', (d.weapons || []).join(', ')], ['Tools', d.tool], ['Species traits', (d.traits || []).join(', ')]]) || none()),
      sub('Feats', rows((c.feats || []).map((f) => ({ title: ref(f), meta: f.from, isNew: newFeat(f) })))),
      sub('Features', rows((d.features || []).map((f) => ({ title: f, isNew: newFeature(f) })))),
      sub(`Spells${sp.ability ? ` · ${ABN[sp.ability] || String(sp.ability).toUpperCase()}` : ''}`,
        ...Object.keys(groups).sort(byLevel).map((g) => el('div', { class: 'cv-sgroup' }, el('span', { class: 'cc-small cc-muted' }, g), chips(groups[g], (s) => s.name, newSpell))),
        (sp.granted || []).length ? el('div', { class: 'cv-sgroup' }, el('span', { class: 'cc-small cc-muted' }, 'Always prepared'), chips(sp.granted, (s) => `${s.name}${s.from ? ` · ${s.from}` : ''}`, newSpell)) : null,
        !Object.keys(groups).length && !(sp.granted || []).length ? none() : null),
      (c.levelLog || []).length ? sub('Level ups', rows(c.levelLog.slice().reverse().map((l) => ({
        title: `Level ${l.level}: ${l.class} ${l.classLevel}`,
        meta: [l.hp ? `+${l.hp.gain} HP${l.hp.method ? ` (${l.hp.method}${l.hp.rolled ? `, rolled ${l.hp.rolled}` : ''})` : ''}` : '', l.subclass, (l.feats || []).join(', ')].filter(Boolean).join(' · '),
        isNew: sent ? l.level > ((sent.derived && sent.derived.level) || 0) : false,
      })))) : null,
      c.equipment ? sub('Starting equipment', text(`Option ${c.equipment}`)) : null,
      details.appearance ? sub('Appearance', text(details.appearance)) : null,
      details.backstory ? sub('Backstory', text(details.backstory)) : null,
      c.restoredFrom ? el('p', { class: 'cc-msg', style: 'margin:0' }, `Restored here from ${c.restoredFrom.what === 'file' ? 'an uploaded backup file' : `the backup from ${when(c.restoredFrom.at)}`}: the next Send to char-sheet puts that whole sheet back (pictures stay as they are in char-sheet).`) : null,
      el('details', { class: 'cv-more' }, el('summary', null, 'Every value Character Creator keeps (raw data)'), el('pre', { class: 'cv-raw' }, JSON.stringify(c, null, 2))),
    ];
  }

  // ── A sheet (char-sheet's, or cc's copy in the same shape), drawn the same way on both tabs ──
  // opts.cc: cc's copy (char-sheet's own things, such as items, coins, current HP and armor class, are not in it);
  // opts.diff: [{ key, cc, sheet }] the values that differ, marked on both tabs.
  function sheetPart(s, error, opts = {}) {
    if (error) return [el('p', { class: 'cc-msg err', style: 'margin:0' }, error)];
    if (!s) return [el('p', { class: 'cc-muted', style: 'margin:0' }, 'This backup holds no char-sheet sheet (saved before complete backups).')];
    if (!Object.keys(s).length) return [el('p', { class: 'cc-muted', style: 'margin:0' }, 'The char-sheet sheet is empty.')];
    const diff = opts.diff || [];
    const keys = new Set(diff.map((d) => d.key));
    const off = (...k) => k.some((x) => keys.has(x));
    const mark = (node, changed) => { if (node && changed) node.classList.add('chg'); return node; };
    const spellOff = new Set(diff.filter((d) => d.key === '_spells').flatMap((d) => [d.cc, d.sheet, String(d.label || '').replace(/ prepared$/, '')]).map((x) => String(x).toLowerCase()));
    const items = parse(s._items);
    const spells = parse(s._spells);
    const coins = [['pp2', 'pp'], ['gp', 'gp'], ['ep', 'ep'], ['sp', 'sp'], ['cp', 'cp']].filter(([k]) => has(s[k]) && Number(s[k])).map(([k, l]) => `${s[k]} ${l}`).join(' · ');
    const block = (k, label) => (has(s[k]) ? mark(sub(label, text(String(s[k]))), off(k)) : null);
    const ft = (v) => (has(v) ? (/^\d+$/.test(String(v).trim()) ? `${String(v).trim()} ft` : String(v)) : '');
    const groups = {};
    for (const x of spells) (groups[Number(x.level) ? `Level ${x.level}` : 'Cantrips'] ||= []).push(x);
    const raw = Object.keys(s).sort().map((k) => {
      let val = s[k];
      if (typeof val === 'string' && /^[[{]/.test(val.trim())) { try { val = JSON.stringify(JSON.parse(val), null, 2); } catch { /* as it is */ } }
      else if (typeof val !== 'string') val = JSON.stringify(val);
      return mark(el('div', null, el('dt', null, k), el('dd', null, val === '' ? '(empty)' : val)), off(k));
    });
    const factList = [['Class', [s.class, s.subclass ? `(${s.subclass})` : ''].filter(Boolean).join(' '), ['class', 'subclass']], ['Species', s.species, ['species']], ['Background', s.background, ['background']], ['Alignment', s.alignment, ['alignment']]];
    const facts = kv(factList);
    if (facts) { const shownFacts = factList.filter(([, v]) => has(v)); [...facts.children].forEach((n, i) => mark(n, off(...shownFacts[i][2]))); }
    const profs = kv([['Armor', s['prof-armor']], ['Weapons', s['prof-wpn']], ['Tools', s['prof-tools']], ['Languages', s.languages]]);
    if (profs) {
      const shownKeys = [['prof-armor', s['prof-armor']], ['prof-wpn', s['prof-wpn']], ['prof-tools', s['prof-tools']], ['languages', s.languages]].filter(([, v]) => has(v)).map(([k]) => k);
      [...profs.children].forEach((n, i) => mark(n, off(shownKeys[i])));
    }
    const abil = AB.some((a) => has(s[a])) ? abilities((a) => s[a],
      (a) => (has(s[`save-${a}`]) || yes(s[`save-prof-${a}`]) ? { value: has(s[`save-${a}`]) ? s[`save-${a}`] : '–', prof: yes(s[`save-prof-${a}`]) } : null)) : null;
    if (abil) [...abil.children].forEach((n, i) => mark(n, off(AB[i], `save-${AB[i]}`, `save-prof-${AB[i]}`)));
    const skillIdx = SKILLS.map((n, i) => i).filter((i) => yes(s[`sk-prof-${i}`]) || off(`sk-prof-${i}`, `sk-exp-${i}`, `sk-${i}`));
    const skillChips = skillIdx.length
      ? el('div', { class: 'cv-chips' }, skillIdx.map((i) => mark(el('span', { class: 'cv-chipx' },
        `${yes(s[`sk-prof-${i}`]) ? '' : 'not proficient: '}${SKILLS[i]}${has(s[`sk-${i}`]) ? ` ${s[`sk-${i}`]}` : ''}${yes(s[`sk-exp-${i}`]) ? ' · expertise' : ''}`), off(`sk-prof-${i}`, `sk-exp-${i}`, `sk-${i}`))))
      : none();
    return [
      facts,
      tiles(
        mark(tile('Level', s.level), off('level')),
        mark(tile('Max HP', s.hpmax, !opts.cc && has(s.hpcur) ? `now ${s.hpcur}${has(s.hptemp) && Number(s.hptemp) ? ` +${s.hptemp} temp` : ''}` : null), off('hpmax')),
        mark(tile('Proficiency', has(s.profbonus) ? `+${String(s.profbonus).replace('+', '')}` : ''), off('profbonus')),
        mark(tile('Speed', ft(s.speed)), off('speed', 'speed-base')),
        mark(tile('Initiative', s.init), off('init')),
        mark(tile('Hit dice', s.hd), off('hd')),
        opts.cc ? null : tile('Armor class', s.ac)),
      abil ? sub('Ability scores', abil, el('p', { class: 'cc-small cc-muted', style: 'margin:0' }, '● = proficient saving throw')) : null,
      sub('Skills', skillChips),
      sub('Proficiencies', profs || none()),
      opts.cc ? null : sub(`Equipment${items.length ? ` (${items.length})` : ''}`,
        coins ? el('p', { style: 'margin:0' }, el('strong', null, 'Coins: '), coins) : null,
        rows(items.map((x) => ({ title: `${x.name || '?'}${Number(x.quantity) > 1 ? ` ×${x.quantity}` : ''}`, meta: [yes(x.equipped) ? 'equipped' : '', x.notes || x.description || ''].filter(Boolean).join(' · ') })))),
      sub(`Spells${spells.length ? ` (${spells.length})` : ''}`,
        ...Object.keys(groups).sort(byLevel).map((g) => el('div', { class: 'cv-sgroup' }, el('span', { class: 'cc-small cc-muted' }, g),
          el('div', { class: 'cv-chips' }, groups[g].slice().sort((a, b) => String(a.name).localeCompare(String(b.name)))
            .map((x) => mark(el('span', { class: 'cv-chipx' }, `${yes(x.prepared) ? '● ' : ''}${x.name || '?'}`), spellOff.has(String(x.name || '').toLowerCase())))))),
        spells.length ? el('p', { class: 'cc-small cc-muted', style: 'margin:0' }, '● = prepared') : none()),
      block('feats', 'Feats'), block('features', 'Features and traits'), block('appearance', 'Appearance'), block('backstory', 'Backstory'),
      opts.cc ? null : block('notes', 'Notes'),
      opts.cc ? el('p', { class: 'cc-small cc-muted', style: 'margin:0' }, 'Current HP, armor class, items, coins and notes are char-sheet’s own: see the char-sheet sheet tab.') : null,
      el('details', { class: 'cv-more' }, el('summary', null, `Every field${opts.cc ? ' Character Creator writes' : ' on the sheet'} (${raw.length})`), el('dl', { class: 'cv-dl' }, raw)),
    ];
  }

  // The Character Creator tab: cc's copy in the same layout as the char-sheet tab, then what only cc keeps.
  function ccTab(v) {
    const c = v.character;
    if (!c) return [el('p', { class: 'cc-muted', style: 'margin:0' }, versionId ? 'Character Creator had no copy of this character then.' : 'Character Creator has no copy of this character yet.')];
    if (!v.ccSheet) return ccPart(c, v.changes && v.changes.sent);   // a download not confirmed yet: what cc read
    return [
      ...sheetPart(v.ccSheet, null, { cc: true, diff: v.changes && v.changes.never ? [] : v.diff }),   // never sent: nothing to mark
      (c.levelLog || []).length ? sub('Level ups (kept in Character Creator)', rows(c.levelLog.slice().reverse().map((l) => ({
        title: `Level ${l.level}: ${l.class} ${l.classLevel}`,
        meta: [l.hp ? `+${l.hp.gain} HP${l.hp.method ? ` (${l.hp.method}${l.hp.rolled ? `, rolled ${l.hp.rolled}` : ''})` : ''}` : '', l.subclass, (l.feats || []).join(', ')].filter(Boolean).join(' · '),
      })))) : null,
      c.restoredFrom ? el('p', { class: 'cc-msg', style: 'margin:0' }, `Restored here from ${c.restoredFrom.what === 'file' ? 'an uploaded backup file' : `the backup from ${when(c.restoredFrom.at)}`}: the next Send to char-sheet puts that whole sheet back (pictures stay as they are in char-sheet).`) : null,
      el('details', { class: 'cv-more' }, el('summary', null, 'Every value Character Creator keeps (raw data)'), el('pre', { class: 'cv-raw' }, JSON.stringify(c, null, 2))),
    ];
  }

  function picturesPart(pics) {
    if (!pics) return [el('p', { class: 'cc-muted', style: 'margin:0' }, versionId ? 'This backup holds no pictures (saved before complete backups).' : 'The pictures could not be read from char-sheet.')];
    if (!pics.length) return [el('p', { class: 'cc-muted', style: 'margin:0' }, 'No pictures.')];
    return [el('div', { class: 'cv-pics' }, pics.map((p) => el('figure', null,
      p.url ? el('a', { href: p.url, target: '_blank', rel: 'noopener' }, el('img', { src: p.url, alt: p.name, loading: 'lazy', onerror: (e) => { e.currentTarget.replaceWith(el('span', { class: 'cc-muted cc-small' }, 'no longer in char-sheet')); } }))
        : el('div', { class: 'cc-muted cc-small', style: 'aspect-ratio:1;display:grid;place-items:center;border:1px dashed var(--rule);border-radius:var(--r-md)' }, 'not in char-sheet'),
      el('figcaption', { class: 'cc-small' }, p.name, p.isPortrait ? el('span', { class: 'cc-chip ok', style: 'margin-left:6px' }, 'portrait') : null))))];
  }

  // Missing class features: the lines, each choice still to make (Divine Order: Protector or Thaumaturge…) with the
  // extra cantrips an option gives, and the button that adds them after the confirmation window.
  const mf = { choices: {}, cantrips: {} };
  function missingPanel(v, name, user) {
    const box = el('div', { class: 'cc-bar', style: 'display:grid;gap:var(--s2);margin-top:var(--s2)' });
    const chips = (list, chosen, max, label, onToggle) => el('div', { class: 'wz-chips', role: 'group', 'aria-label': label }, list.map((x) => el('button', {
      type: 'button', 'aria-pressed': String(chosen.includes(x)),
      onclick: () => { const i = chosen.indexOf(x); if (i >= 0) chosen.splice(i, 1); else if (max === 1) chosen.splice(0, chosen.length, x); else if (chosen.length < max) chosen.push(x); onToggle(); },
    }, x)));
    const draw = () => {
      const lines = v.missingFeatures || [];
      const parts = [el('strong', null, 'Missing class features'),
        el('p', { class: 'cc-small cc-muted', style: 'margin:0' }, 'This character was built before Character Creator wrote these features. Add them here; Send then puts them on the sheet.')];
      if (lines.length) parts.push(el('p', { class: 'cc-small', style: 'margin:0' }, lines.join(' · ')));
      for (const c of v.missingChoices || []) {
        mf.choices[c.id] = mf.choices[c.id] || [];
        const picked = mf.choices[c.id];
        parts.push(el('div', { class: 'cc-field' }, el('span', null, `${c.className} ${c.level}: ${c.label} (choose ${c.count})`),
          chips(c.options.map((o) => o.name), picked, c.count, c.label, draw)));
        for (const o of c.options.filter((x) => picked.includes(x.name))) {
          parts.push(el('p', { class: 'cc-small cc-muted', style: 'margin:0' }, `${o.name}: ${o.text}`));
          const n = (o.effects && o.effects.cantrips) || 0;
          if (n && c.cantripList) {
            mf.cantrips[c.id] = mf.cantrips[c.id] || [];
            const names = mf.cantrips[c.id].map((s) => s.name);
            parts.push(el('div', { class: 'cc-field' }, el('span', null, `${o.name}: choose ${n} extra ${c.className} cantrip${n > 1 ? 's' : ''}`),
              chips(c.cantripList.map((s) => s.name), names, n, 'Extra cantrip', () => { mf.cantrips[c.id] = names.map((nm) => c.cantripList.find((s) => s.name === nm)); draw(); })));
          }
        }
      }
      parts.push(el('div', { class: 'cc-actions' }, el('button', { type: 'button', class: 'lt-btn', onclick: (e) => window.CC.busy(e.currentTarget, () => addFeatures(name, user)) }, 'Add missing features')));
      box.replaceChildren(...parts);
    };
    draw();
    return box;
  }

  // Add the missing class features to cc's copy, after the confirmation window (the server's preview lists them).
  async function addFeatures(name, user) {
    const url = `/api/characters/${encodeURIComponent(id)}/features`;
    const body = { choices: mf.choices, cantrips: mf.cantrips };
    try {
      const pre = await window.CC.api('POST', url, { ...body, preview: true });
      if (!pre.changes.length) { window.CC.toast('No features are missing.'); await load(user); return; }
      const ok = await window.CC.confirmChanges({
        title: `Add missing features to ${name}?`,
        intro: `These class features come with ${name}’s levels but were never written on the character.`,
        sections: [{ heading: 'In Character Creator', rows: pre.changes },
          { heading: 'char-sheet', note: 'Not changed now: Send writes them below the sheet’s features.' }],
        confirmText: 'Add features',
      });
      if (!ok) return;
      await window.CC.api('POST', url, body);
      mf.choices = {}; mf.cantrips = {};
      window.CC.toast('Features added. Not sent to char-sheet yet.');
      await load(user);
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  function render(v, versions, user) {
    const name = v.name || (v.character && v.character.name) || (v.sheet && v.sheet.name) || 'Unnamed';
    document.title = `${name} · Character Creator`;
    const hdrTitle = document.querySelector('.cc-hdr-title');
    if (hdrTitle) hdrTitle.textContent = name;
    // Phones: Print is in the account menu (the tab bar has no room for it there).
    const menu = document.getElementById('cc-menu');
    if (menu && !versionId && !document.getElementById('cc-menu-print')) {
      menu.insertBefore(el('a', { id: 'cc-menu-print', role: 'menuitem', class: 'lt-btn', href: `/print?id=${q}`, target: '_blank', rel: 'noopener' }, 'Print this character'), menu.lastElementChild);
    }
    shownName = name;
    const portrait = (v.pictures || []).find((p) => p.isPortrait && p.url);
    const [label, kind] = STATUS[v.status] || ['', ''];
    const meta = versionId
      ? [el('span', { class: 'cc-chip gold' }, `Backup from ${when(v.at)}`), el('span', { class: 'cc-small cc-muted' }, [v.reason, v.actor ? `by ${v.actor}` : ''].filter(Boolean).join(' · ')),
        v.complete ? el('span', { class: 'cc-chip ok' }, 'Complete') : el('span', { class: 'cc-chip', style: 'color:var(--blood)' }, 'Incomplete')]
      : [label ? el('span', { class: 'cc-pill ' + kind }, v.changes && v.changes.rows && v.changes.rows.length && v.status !== 'synced'
        ? `${label} · ${v.changes.rows.length}` : label) : null];
    // Header: portrait, name, one summary line, status chips, when it last went to / came from char-sheet, actions.
    const transfers = !versionId && v.character ? el('div', { class: 'cv-transfers cc-small cc-muted' },
      el('span', null, 'Sent to char-sheet: ', el('b', null, v.sentAt ? when(v.sentAt) : 'never')),
      el('span', null, 'Downloaded: ', el('b', null, v.downloadedAt ? when(v.downloadedAt) : 'never'), v.downloadedAt && v.downloadedHow === 'auto' ? ' (automatic)' : '')) : null;
    const summary = v.character
      ? [`Level ${v.character.derived.level}`, (v.character.classes || []).map((k) => `${k.name} ${k.level}`).join(' / '), v.character.species && v.character.species.name, v.character.background && v.character.background.name].filter(Boolean).join(' · ')
      : v.sheet && v.sheet.class ? [v.sheet.level ? `Level ${v.sheet.level}` : '', v.sheet.class, v.sheet.species].filter(Boolean).join(' · ') : '';
    const canSend = !versionId && v.character && v.status !== 'synced';
    const lv = v.character && v.character.derived ? Number(v.character.derived.level) || 0 : 0;
    const nChg = v.changes && v.changes.rows ? v.changes.rows.length : 0;
    const extras = [
      transfers,
      // The last level up, while it is not sent yet: one tap takes it back.
      !versionId && v.undo ? el('div', { class: 'cc-actions cv-head-actions' },
        el('span', { class: 'cc-small cc-muted' }, `Levelled up to ${v.undo.level} on ${when(v.undo.at)}, not sent yet.`),
        el('button', { type: 'button', class: 'lt-btn cc-btn-sm', onclick: (e) => window.CC.busy(e.currentTarget, async () => {
          try {
            const out = await window.CC.undoLevelUp(id, name, v.undo);
            if (!out) return;
            window.CC.toast(`${name} is back to level ${out.character.derived.level}.`);
            await load(user);
          } catch (err) { showMsg($('msg'), err.message, 'err'); }
        }) }, `Undo level up (back to ${v.undo.toLevel})`)) : null,
      // Class features (and feature choices) the character has by its levels but cc's copy lacks (built before 0.7.1).
      !versionId && ((v.missingFeatures || []).length || (v.missingChoices || []).length) ? missingPanel(v, name, user) : null,
      versionId ? el('p', { class: 'cc-msg', style: 'margin:0' }, 'You are looking at a backup, not the character as it is now. Nothing changes unless you press Restore this backup.') : null,
    ].filter(Boolean);
    const initialTile = () => el('span', { class: 'cc-tile', 'aria-hidden': 'true' }, window.CC.initial(name));
    $('head').replaceChildren(
      el('div', { class: 'ch-head' },
        portrait ? el('span', { class: 'cc-tile' }, el('img', { src: portrait.url, alt: `Portrait of ${name}`,
          // char-sheet unreachable or the file gone: the initial letter, as for a character with no portrait.
          onerror: (e) => { e.currentTarget.parentElement.replaceWith(initialTile()); } })) : initialTile(),
        el('div', { class: 'ch-head-text' },
          el('h1', null, name),
          summary ? el('p', null, summary) : null,
          el('div', { class: 'cv-when' }, ...meta)),
        el('div', { class: 'cc-actions' },
          versionId ? el('a', { class: 'lt-btn', href: `/character?id=${q}` }, 'Back to now') : null,
          versionId && v.character ? el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: (e) => window.CC.busy(e.currentTarget, () => restore(v, user)) }, 'Restore this backup') : null,
          !versionId && v.character && lv && lv < 20 ? el('a', { class: 'lt-btn', href: `/levelup?id=${q}` }, `Level up to ${lv + 1}`) : null,
          canSend ? el('button', { type: 'button', class: 'lt-btn lt-btn-primary', onclick: (e) => window.CC.busy(e.currentTarget, () => send(v, user)) }, 'Send to char-sheet') : null,
          !versionId ? el('a', { class: 'lt-btn cc-btn-ghost cv-print', href: `/print?id=${q}`, target: '_blank', rel: 'noopener', title: 'Print this character' }, 'Print') : null)),
      extras.length ? el('div', { class: 'cc-card cv-extras' }, ...extras) : '');

    // Tabs: one part at a time keeps a long character readable. They stay at the top while scrolling, with the Send
    // button at their end whenever there is something to send, so it is always one tap away.
    const chgPanel = changesPanel(v, user);
    const parts = {
      cc: ['Sheet', () => ccTab(v)],
      ...(chgPanel ? { changes: [el('span', null, 'Changes', nChg ? el('span', { class: 'cv-tab-n' }, String(nChg)) : null), () => chgPanel] } : {}),
      sheet: ['In char-sheet', () => sheetPart(v.sheet, v.sheetError, { diff: v.diff })],
      backups: ['Backups', () => backupsPanel(v, versions, user)],
      pics: [`Pictures${v.pictures ? ` (${v.pictures.length})` : ''}`, () => picturesPart(v.pictures)],
    };
    let tab = (() => { try { return sessionStorage.getItem('cv-tab') || 'cc'; } catch { return 'cc'; } })();
    if (!scrolled && location.hash === '#backups') tab = 'backups';
    if (!scrolled && location.hash === '#send' && parts.changes) tab = 'changes';
    if (!parts[tab]) tab = 'cc';
    const draw = () => {
      const tabs = el('div', { class: 'cv-tabs' },
        el('div', { class: 'cv-tablist cc-tabs', role: 'tablist', 'aria-label': 'Character parts' }, Object.entries(parts).map(([k, [t]]) => el('button', {
          type: 'button', role: 'tab', 'aria-selected': String(k === tab), id: `cv-tab-${k}`, 'aria-controls': 'cv-tabpanel',
          onclick: () => { tab = k; try { sessionStorage.setItem('cv-tab', k); } catch { /* not kept */ } draw(); },
        }, t))),
        canSend ? el('button', { type: 'button', class: 'lt-btn lt-btn-primary cc-btn-sm cv-tabs-send', onclick: (e) => window.CC.busy(e.currentTarget, () => send(v, user)) }, 'Send') : null);
      const panel = el('section', { id: 'cv-tabpanel', class: 'cv-sec cv-tabpanel', role: 'tabpanel', 'aria-labelledby': `cv-tab-${tab}` }, ...[].concat(parts[tab][1]()).filter(Boolean));
      $('body').replaceChildren(tabs, panel);
    };
    draw();
    if (!scrolled && (location.hash === '#backups' || location.hash === '#send')) { scrolled = true; $('cv-tabpanel')?.scrollIntoView(); }
  }

  // ── Backups: taken only before a Send to char-sheet (and by hand); backup files to download and upload ──
  const NEW_REASONS = /^(Before sending to char-sheet|Saved by hand|Uploaded backup file)/;
  function backupsPanel(v, versions, user) {
    const isDm = user.role === 'dm';
    const fileRow = el('div', { class: 'cv-sub' },
      el('h3', null, 'Backup file'),
      el('p', { class: 'cc-muted', style: 'margin:0' }, 'The whole character as a file on your device.'),
      el('div', { class: 'cc-actions' },
        el('button', { type: 'button', class: 'lt-btn', onclick: (e) => window.CC.busy(e.currentTarget, downloadFile) }, 'Download backup file'),
        el('button', { type: 'button', class: 'lt-btn', onclick: () => upload(user) }, 'Upload backup file')),
      el('details', { class: 'cc-how' }, el('summary', null, 'How backup files work'),
        el('p', null, 'A file holds the Character Creator copy and the char-sheet sheet. Pictures stay in char-sheet.'),
        el('p', null, 'Uploading changes only Character Creator. The file’s char-sheet sheet goes to char-sheet when you press Send.')));
    if (!isDm) return [fileRow];
    const list = versions || [];
    const rows = list.map((x) => {
      const here = String(x.id) === String(versionId);
      return el('div', { class: 'cv-bk' + (here ? ' here' : '') },
        el('div', { class: 'cv-bk-what' },
          el('strong', null, when(x.at)),
          el('span', null, x.reason, x.actor ? ` · by ${x.actor}` : ''),
          el('span', { class: 'cc-small cc-muted' }, [x.level ? `Level ${x.level}` : '', x.summary].filter(Boolean).join(' · '))),
        el('div', { class: 'cc-actions', style: 'align-items:center' },
          x.complete ? el('span', { class: 'cc-chip ok', title: 'Character Creator copy, the whole char-sheet sheet and the list of its pictures' }, `Complete${x.pictures ? ` · ${x.pictures} picture${x.pictures === 1 ? '' : 's'}` : ''}`)
            : el('span', { class: 'cc-chip', style: 'color:var(--blood)', title: 'Saved before complete backups: the char-sheet sheet or its pictures are missing' }, 'Incomplete'),
          NEW_REASONS.test(x.reason) ? null : el('span', { class: 'cc-chip', title: 'Taken automatically by an earlier version of Character Creator, before backups were limited to sends' }, 'older automatic'),
          here ? el('span', { class: 'cc-chip gold' }, 'showing') : el('a', { class: 'lt-btn', href: `/character?id=${q}&version=${x.id}` }, 'View'),
          x.hasCc ? el('button', { type: 'button', class: 'lt-btn', onclick: (e) => window.CC.busy(e.currentTarget, () => restore(x, user)) }, 'Restore') : null,
          el('button', { type: 'button', class: 'lt-btn lt-btn-danger', onclick: (e) => window.CC.busy(e.currentTarget, () => removeBackup(x)) }, 'Delete')));
    });
    return [
      el('div', { class: 'cv-sub' },
        el('div', { style: 'display:flex;flex-wrap:wrap;gap:var(--s2);align-items:center;justify-content:space-between' },
          el('h3', null, `Backups (${list.length})`),
          el('button', { type: 'button', class: 'lt-btn', onclick: (e) => window.CC.busy(e.currentTarget, () => takeBackup(user)) }, 'Take a backup now')),
        el('p', { class: 'cc-muted', style: 'margin:0' }, 'One is taken before every Send.'),
        rows.length ? el('div', { class: 'cv-bk-list' }, rows) : el('p', { class: 'cc-muted', style: 'margin:0' }, 'No backups yet. One is taken the next time you send.'),
        el('details', { class: 'cc-how' }, el('summary', null, 'How backups work'),
          el('p', null, 'A backup holds the Character Creator copy and the whole char-sheet sheet. Only a Send (or Take a backup now) makes one. Pictures stay in char-sheet: a backup lists them.'),
          el('p', null, 'Restore puts a backup back in Character Creator only; char-sheet gets it with the next Send.'))),
      fileRow,
    ];
  }

  // Unsent changes are lost when cc's copy is replaced (restore, upload): said plainly before anything changes.
  const lossText = (name) => `${name} has changes in Character Creator that were NOT sent to char-sheet. They will be LOST.`;
  async function currentStatus() {
    try { return (await api('GET', `/api/characters/${q}`)).status; } catch { return null; }
  }

  async function restore(x, user) {
    const status = await currentStatus();
    const name = shownName || 'This character';
    const ok = await window.CC.confirmChanges({
      title: `Restore the backup from ${when(x.at)}?`,
      sections: [
        status === 'changed' ? { heading: 'Unsent changes will be lost', note: lossText(name), warn: true }
          : status === null ? { heading: 'Could not check for unsent changes', note: `If ${name} has changes not sent to char-sheet, they will be lost.`, warn: true }
            : { heading: 'Nothing is lost', note: 'char-sheet already has everything from Character Creator.' },
        { heading: 'char-sheet', note: x.complete ? 'Does not change now. The next Send puts this backup’s whole sheet back (pictures stay as they are).'
          : 'This backup is incomplete (from before complete backups): only the Character Creator copy comes back. char-sheet does not change now.' },
      ],
      confirmText: 'Restore',
    });
    if (!ok) return;
    try {
      await api('POST', `/api/characters/${q}/versions/${x.id}/restore`, {});
      location.href = `/character?id=${q}&done=restored#send`;
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  async function removeBackup(x) {
    const ok = await window.CC.confirmChanges({
      title: `Delete the backup from ${when(x.at)}?`,
      intro: x.reason,
      sections: [{ heading: 'This cannot be undone', note: 'The backup is removed from Character Creator. The character and char-sheet do not change.', warn: true }],
      confirmText: 'Delete backup',
    });
    if (!ok) return;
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

  // Download the backup file: the answer is checked first (char-sheet down, nothing to save) and only a real file
  // is saved.
  async function downloadFile() {
    try {
      const res = await fetch(`/api/characters/${q}/export`, { credentials: 'same-origin' });
      if (!res.ok) {
        let err = null;
        try { err = await res.json(); } catch { err = null; }
        showMsg($('msg'), (err && err.error) || `The backup file could not be made (${res.status}).`, 'err');
        return;
      }
      const name = ((res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/) || [])[1] || 'character.json';
      const url = URL.createObjectURL(await res.blob());
      const a = el('a', { href: url, download: name, style: 'display:none' });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      showMsg($('msg'), `Backup file saved: ${name}.`, 'ok');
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

  // The one place anything is sent to char-sheet (the Send buttons on this screen, for "now" only): what would be
  // written shows in the confirmation window first; only its Send button sends.
  async function send(v, user) {
    const name = v.name || 'this character';
    try {
      const pv = await api('POST', `/api/characters/${q}/push`, { preview: true });
      if (pv.nothing) { window.CC.toast(`${name}: nothing new to send; char-sheet already has it.`); return; }
      const n = (pv.changes || []).length;
      const rows = (v.changes && v.changes.rows) || [];
      const shown = new Set(rows.map((r) => `${r.label}: ${r.before || 'missing'} → ${r.after}`.toLowerCase()));
      const extra = (pv.changes || []).filter((line) => !shown.has(String(line).toLowerCase()));
      const ok = await window.CC.confirmChanges({
        title: `Send ${name} to char-sheet?`,
        intro: 'Nothing has been sent yet. Current HP, armor class, items, coins and notes in char-sheet stay as they are.',
        sections: [
          rows.length ? { heading: 'What changes in char-sheet', rows, cols: ['Field', 'In char-sheet now', 'After sending'] } : null,
          // The server's list of what is written; lines the table already shows word for word are left out.
          extra.length ? { heading: rows.length ? 'Also written to the sheet' : `Written to the char-sheet sheet${n ? ` (${n})` : ''}`, lines: extra } : null,
        ].filter(Boolean),
        safe: 'A full backup of both copies is made first. You can restore it from Backups.',
        confirmText: 'Send to char-sheet',
      });
      if (!ok) return;
      const out = await api('POST', `/api/characters/${q}/push`);
      await load(user);
      window.CC.toast(`${name} sent to char-sheet${out.changes && out.changes.length ? ` (${out.changes.length} change${out.changes.length === 1 ? '' : 's'})` : ''}. A backup was taken first.`);
    } catch (err) { showMsg($('msg'), err.message, 'err'); }
  }

  let me = null;
  let scrolled = false;
  let doneKey = params.get('done');   // shown once
  let shownName = '';
  const loadAgain = () => load(me);
  const DONE = {
    restored: 'Backup restored in Character Creator. char-sheet has not changed: press Send when you want it there.',
    uploaded: 'Backup file uploaded into Character Creator. char-sheet has not changed: press Send when you want it there.',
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
      else if (DONE[doneKey] && !$('msg').textContent) showMsg($('msg'), DONE[doneKey], 'ok');
      if (doneKey) { doneKey = null; history.replaceState(null, '', `${location.pathname}?id=${q}${versionId ? `&version=${encodeURIComponent(versionId)}` : ''}${location.hash}`); }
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
