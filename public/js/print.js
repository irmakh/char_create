// Written by Irmak Hakman — 2026-11-19 23:45
// Printable character sheet: the char-sheet sheet's values first (the live state), Character Creator's copy where
// the sheet has nothing. Print / Save as PDF uses the browser's own print dialog.

(function () {
  const { api, el } = window.CC;
  const $ = (id) => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('id');
  const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const ABN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const SKILLS = [['Acrobatics', 'dex'], ['Animal Handling', 'wis'], ['Arcana', 'int'], ['Athletics', 'str'], ['Deception', 'cha'], ['History', 'int'], ['Insight', 'wis'], ['Intimidation', 'cha'], ['Investigation', 'int'], ['Medicine', 'wis'], ['Nature', 'int'], ['Perception', 'wis'], ['Performance', 'cha'], ['Persuasion', 'cha'], ['Religion', 'int'], ['Sleight of Hand', 'dex'], ['Stealth', 'dex'], ['Survival', 'wis']];
  const mod = (s) => Math.floor((Number(s) - 10) / 2);
  const sg = (n) => (n >= 0 ? `+${n}` : String(n));
  const yes = (v) => v === true || v === 'true' || v === 1 || v === '1';
  const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';
  const parse = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };

  // Feats/features text: blocks between "-------" lines (first line = name, the rest = explanation), the same
  // rule the confirm screen uses. Text without dashed lines is shown as it is.
  const SEP = /^\s*-{3,}\s*$/;
  function textBlocks(text) {
    const lines = String(text || '').split('\n');
    if (!lines.some((l) => SEP.test(l))) return el('div', { class: 'text' }, text);
    const blocks = [];
    let cur = [];
    for (const l of lines) { if (SEP.test(l)) { if (cur.some((x) => x.trim())) blocks.push(cur); cur = []; } else cur.push(l); }
    if (cur.some((x) => x.trim())) blocks.push(cur);
    return el('div', null, blocks.map((b) => {
      const rows = b.map((x) => x.trim());
      const i = rows.findIndex(Boolean);
      const rest = rows.slice(i + 1).filter(Boolean).join('\n');
      return el('div', { class: 'blk' }, el('strong', null, rows[i]), rest ? el('div', { class: 'text' }, rest) : null);
    }));
  }

  function render(file) {
    const s = file.sheet || {};
    const c = file.character || null;
    const scores = {};
    for (const a of AB) scores[a] = has(s[a]) ? Number(s[a]) : c ? c.abilities.scores[a] : 10;
    const level = has(s.level) ? s.level : c ? c.derived.level : '';
    const pb = has(s.profbonus) ? s.profbonus : c ? sg(c.derived.proficiencyBonus) : '';
    const pbN = Number(String(pb).replace('+', '')) || 2;
    const classText = has(s.class) ? s.class : c ? c.classes.map((k) => `${k.name} ${k.level}`).join(' / ') : '';
    const subclass = has(s.subclass) ? s.subclass : c ? c.classes.map((k) => k.subclass && k.subclass.name).filter(Boolean).join(' / ') : '';
    const species = has(s.species) ? s.species : c ? c.species.name : '';
    const background = has(s.background) ? s.background : c ? c.background.name : '';
    const ccSkills = new Set((c && c.skills) || []);
    const ccExp = new Set((c && c.expertise) || []);
    const ccSaves = new Set((c && c.saves) || []);

    const box = (k, v, m) => el('div', { class: 'box' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, String(v ?? '–')), m !== undefined ? el('div', { class: 'm' }, m) : null);
    const saves = AB.map((a) => {
      const prof = has(s[`save-prof-${a}`]) ? yes(s[`save-prof-${a}`]) : ccSaves.has(a);
      const val = has(s[`save-${a}`]) ? s[`save-${a}`] : sg(mod(scores[a]) + (prof ? pbN : 0));
      return el('tr', null, el('td', null, el('span', { class: 'dot' + (prof ? ' on' : '') }), ABN[a]), el('td', { class: 'n' }, val));
    });
    const skills = SKILLS.map(([n, ab], i) => {
      const prof = has(s[`sk-prof-${i}`]) ? yes(s[`sk-prof-${i}`]) : ccSkills.has(n);
      const exp = has(s[`sk-exp-${i}`]) ? yes(s[`sk-exp-${i}`]) : ccExp.has(n);
      const val = has(s[`sk-${i}`]) ? s[`sk-${i}`] : sg(mod(scores[ab]) + (prof ? pbN * (exp ? 2 : 1) : 0));
      return el('tr', null, el('td', null, el('span', { class: 'dot' + (exp ? ' exp' : prof ? ' on' : '') }), `${n} `, el('span', { class: 'muted' }, `(${ab.toUpperCase()})`)), el('td', { class: 'n' }, val));
    });

    // Spells: the sheet's list (with its prepared boxes), else cc's lists.
    let spells = parse(s._spells).map((x) => ({ name: x.name, level: Number(x.level) || 0, prepared: yes(x.prepared) }));
    if (!spells.length && c) {
      spells = [...(c.spells.cantrips || []).map((x) => ({ name: x.name, level: 0, prepared: true })),
        ...(c.spells.prepared || []).map((x) => ({ name: x.name, level: 1, prepared: true })),
        ...(c.spells.known || []).map((x) => ({ name: x.name, level: 1, prepared: false }))];
    }
    const byLevel = {};
    for (const x of spells) (byLevel[x.level] ||= []).push(x);
    const spellNodes = Object.keys(byLevel).sort((a, b) => a - b).map((lv) => el('div', null,
      el('div', { class: 'lvl' }, Number(lv) === 0 ? 'Cantrips' : `Level ${lv}`),
      el('div', null, byLevel[lv].sort((a, b) => a.name.localeCompare(b.name)).map((x, i) => el('span', null, i ? ', ' : '', el('span', { class: 'dot' + (x.prepared ? ' on' : ''), title: x.prepared ? 'prepared' : 'not prepared' }), x.name)))));

    const items = parse(s._items).map((x) => `${x.name}${x.quantity && Number(x.quantity) > 1 ? ` ×${x.quantity}` : ''}${yes(x.equipped) ? ' (equipped)' : ''}`);
    const coins = [['pp2', 'pp'], ['gp', 'gp'], ['ep', 'ep'], ['sp', 'sp'], ['cp', 'cp']].filter(([k]) => has(s[k]) && Number(s[k])).map(([k, l]) => `${s[k]} ${l}`).join(' · ');
    const feats = has(s.feats) ? s.feats : c ? c.feats.map((f) => f.name).join('\n') : '';
    const features = has(s.features) ? s.features : c ? (c.derived.features || []).join('\n') : '';

    const section = (title, ...kids) => el('section', null, el('h2', null, title), ...kids);
    document.title = `${file.name} · character sheet`;
    $('page').replaceChildren(
      el('h1', null, file.name),
      el('p', { class: 'sub' }, [classText && `${classText}${subclass ? ` (${subclass})` : ''}`, level && `level ${level}`, species, background].filter(Boolean).join(' · ')),
      el('p', { class: 'sub muted' }, [has(s.alignment) ? s.alignment : c && c.details.alignment, `Exported ${new Date(file.exportedAt).toLocaleDateString()}`].filter(Boolean).join(' · ')),
      el('div', { class: 'grid abil', style: 'margin-top:14px' }, AB.map((a) => box(ABN[a].slice(0, 3), scores[a], sg(mod(scores[a]))))),
      el('div', { class: 'grid stats' },
        box('Armor class', has(s.ac) ? s.ac : '–'), box('Hit points', `${has(s.hpcur) ? s.hpcur : (c ? c.derived.hpMax : '–')} / ${has(s.hpmax) ? s.hpmax : (c ? c.derived.hpMax : '–')}`),
        box('Temp HP', has(s.hptemp) ? s.hptemp : '–'), box('Speed', has(s.speed) ? `${s.speed} ft` : c ? `${c.derived.speed} ft` : '–'),
        box('Initiative', has(s.init) ? s.init : c ? sg(c.derived.initiative) : '–'), box('Proficiency', pb || '–')),
      el('div', { class: 'cols' },
        section('Saving throws', el('table', null, el('tbody', null, saves))),
        section('Skills', el('table', null, el('tbody', null, skills)))),
      el('div', { class: 'cols' },
        section('Proficiencies', el('div', { class: 'text' }, [has(s['prof-armor']) && `Armor: ${s['prof-armor']}`, has(s['prof-wpn']) && `Weapons: ${s['prof-wpn']}`, has(s['prof-tools']) && `Tools: ${s['prof-tools']}`, has(s.languages) && `Languages: ${s.languages}`].filter(Boolean).join('\n') || '–')),
        section('Hit dice', el('div', null, has(s.hd) ? s.hd : c ? c.derived.hitDice : '–'))),
      feats ? section('Feats', textBlocks(feats)) : null,
      features ? section('Features and traits', textBlocks(features)) : null,
      spells.length ? section('Spells', el('p', { class: 'muted', style: 'margin:0 0 4px' }, [has(s['sp-dc']) && `Save DC ${s['sp-dc']}`, has(s['sp-atk']) && `Attack ${s['sp-atk']}`, 'filled dot = prepared'].filter(Boolean).join(' · ')), ...spellNodes) : null,
      items.length || coins ? section('Equipment', el('div', null, items.join(', ') || '–'), coins ? el('div', { style: 'margin-top:4px' }, el('strong', null, 'Coins: '), coins) : null) : null,
      has(s.appearance) || has(s.backstory) || (c && (c.details.appearance || c.details.backstory))
        ? section('Appearance and backstory', el('div', { class: 'text' }, [has(s.appearance) ? s.appearance : c && c.details.appearance, has(s.backstory) ? s.backstory : c && c.details.backstory].filter(Boolean).join('\n\n'))) : null);
  }

  $('print').addEventListener('click', () => window.print());
  (async () => {
    if (!id) { $('page').replaceChildren(el('p', null, 'No character chosen.')); return; }
    try { render(await api('GET', `/api/characters/${encodeURIComponent(id)}/export?inline=1`)); }
    catch (err) { $('page').replaceChildren(el('p', null, err.message)); }
  })();
})();
