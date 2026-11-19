// Written by Irmak Hakman — 2026-11-19 17:40
// A fake 5etools source for tests: tiny hand-made data in 5etools' shape (made up here, not copied from 5etools).

export function fakeFivee(overrides = {}) {
  const files = {
    'books.json': { book: [
      { name: 'Old Handbook (2014)', id: 'PHB', source: 'PHB', published: '2014-08-19', group: 'core' },
      { name: "Player's Handbook (2024)", id: 'XPHB', source: 'XPHB', published: '2024-09-17', group: 'core' },
      { name: 'New Setting Book', id: 'NSB', source: 'NSB', published: '2025-05-01', group: 'setting' },
      { name: 'Crossover Book', id: 'XO', source: 'XO', published: '2026-01-01', group: 'other' },
    ] },
    'adventures.json': { adventure: [
      { name: 'Old Adventure', id: 'OA', source: 'OA', published: '2015-01-01' },
      { name: 'New Adventure', id: 'NA', source: 'NA', published: '2025-02-01' },
    ] },
    'races.json': { race: [
      { name: 'Elf', source: 'XPHB', size: ['M'], speed: 30, darkvision: 60, skillProficiencies: [{ choose: { from: ['insight', 'perception', 'survival'], count: 1 } }], entries: [{ name: 'Keen Senses', entries: ['x'] }], _versions: [{ name: 'Elf; Wood Lineage', source: 'XPHB' }, { name: 'Elf; High Lineage', source: 'XPHB' }] },
      { name: 'Human', source: 'XPHB', size: ['S', 'M'], speed: 30, feats: [{ anyFromCategory: { category: ['O'], count: 1 } }], skillProficiencies: [{ any: 1 }] },
      { name: 'Elf', source: 'PHB', speed: 30 },
      { name: 'Treefolk', source: 'NSB', _copy: { name: 'Elf', source: 'XPHB', _mod: { entries: { mode: 'appendArr', items: 'Extra trait' } } }, entries: [] },
    ] },
    'backgrounds.json': { background: [{ name: 'Sage', source: 'XPHB', ability: [{ choose: { weighted: { from: ['con', 'int', 'wis'], weights: [2, 1] } } }], feats: [{ 'magic initiate; wizard|xphb': true }], skillProficiencies: [{ arcana: true, history: true }], toolProficiencies: [{ "calligrapher's supplies": true }], startingEquipment: [{ A: [], B: [] }] }] },
    'feats.json': { feat: [{ name: 'Alert', source: 'XPHB', category: 'O' }, { name: 'Magic Initiate; Wizard', source: 'XPHB', category: 'O' }, { name: 'Grappler', source: 'XPHB', category: 'G' }, { name: 'Old Feat', source: 'PHB' }] },
    'optionalfeatures.json': { optionalfeature: [] },
    'items.json': { item: [] },
    'items-base.json': { baseitem: [{ name: 'Dagger', source: 'XPHB' }] },
    'languages.json': { language: [{ name: 'Common', source: 'XPHB' }] },
    'skills.json': { skill: [{ name: 'Arcana', source: 'XPHB', ability: 'int' }] },
    'class/index.json': { wizard: 'class-wizard.json' },
    'class/class-wizard.json': {
      class: [{ name: 'Wizard', source: 'XPHB', hd: { number: 1, faces: 6 }, proficiency: ['int', 'wis'], primaryAbility: [{ int: true }], spellcastingAbility: 'int', cantripProgression: [3, 3, 3, 4], preparedSpellsProgression: [4, 5, 6, 7], startingProficiencies: { skills: [{ choose: { from: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'nature', 'religion'], count: 2 } }], weapons: ['simple'] }, startingEquipment: { entries: ['(A) gear; or (B) gold'] } }, { name: 'Wizard', source: 'PHB' }],
      subclass: [
        { name: 'Evoker', shortName: 'Evoker', source: 'XPHB', className: 'Wizard', classSource: 'XPHB' },
        { name: 'Old School', shortName: 'Old', source: 'PHB', className: 'Wizard', classSource: 'XPHB' },
      ],
      classFeature: [
        { name: 'Ability Score Improvement', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 4 },
        { name: 'Ability Score Improvement', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 8 },
      ],
      subclassFeature: [],
    },
    'spells/index.json': { XPHB: 'spells-xphb.json', PHB: 'spells-phb.json' },
    'spells/spells-xphb.json': { spell: [{ name: 'Magic Missile', source: 'XPHB', level: 1, school: 'V', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 120 } }, duration: [{ type: 'instant' }] }, { name: 'Fire Bolt', source: 'XPHB', level: 0, school: 'V' }, { name: 'Light', source: 'XPHB', level: 0 }, { name: 'Cure Wounds', source: 'XPHB', level: 1 }] },
    'spells/sources.json': { XPHB: { 'Magic Missile': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Fire Bolt': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Light': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Cure Wounds': { class: [{ name: 'Cleric', source: 'XPHB' }] } } },
    ...overrides,
  };
  const parserJs = 'Parser.SRC_XO = "XO";\nParser.SOURCES_UNIVERSES_BEYOND = new Set([Parser.SRC_XO]);';
  const calls = [];
  return {
    calls,
    async json(path) {
      calls.push(path);
      if (!(path in files)) throw Object.assign(new Error('missing ' + path), { status: 502 });
      return JSON.parse(JSON.stringify(files[path]));
    },
    async repoText(path) { calls.push(path); if (path === 'js/parser.js') return parserJs; throw new Error('missing'); },
  };
}
