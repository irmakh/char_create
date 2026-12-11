// Written by Irmak Hakman — 2026-12-11 11:51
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
      { name: 'Elf', source: 'XPHB', size: ['M'], speed: 30, darkvision: 60, skillProficiencies: [{ choose: { from: ['insight', 'perception', 'survival'], count: 1 } }], entries: [{ name: 'Keen Senses', entries: ['x'] }], _versions: [{ name: 'Elf; Wood Lineage', source: 'XPHB', speed: 35 }, { name: 'Elf; High Lineage', source: 'XPHB' }] },
      { name: 'Human', source: 'XPHB', size: ['S', 'M'], speed: 30, feats: [{ anyFromCategory: { category: ['O'], count: 1 } }], skillProficiencies: [{ any: 1 }] },
      { name: 'Dwarf', source: 'XPHB', size: ['M'], speed: 30, darkvision: 120, entries: [{ name: 'Dwarven Resilience', entries: ['x'] }, { name: 'Dwarven Toughness', entries: ['+1 HP per level.'] }] },
      { name: 'Elf', source: 'PHB', speed: 30 },
      { name: 'Treefolk', source: 'NSB', _copy: { name: 'Elf', source: 'XPHB', _mod: { entries: { mode: 'appendArr', items: 'Extra trait' } } }, entries: [] },
    ] },
    'backgrounds.json': { background: [{ name: 'Sage', source: 'XPHB', ability: [{ choose: { weighted: { from: ['con', 'int', 'wis'], weights: [2, 1] } } }], feats: [{ 'magic initiate; wizard|xphb': true }], skillProficiencies: [{ arcana: true, history: true }], toolProficiencies: [{ "calligrapher's supplies": true }], startingEquipment: [{ A: [], B: [] }] }] },
    'feats.json': { feat: [{ name: 'Alert', source: 'XPHB', category: 'O' }, { name: 'Magic Initiate; Wizard', source: 'XPHB', category: 'O' }, { name: 'Grappler', source: 'XPHB', category: 'G', prerequisite: [{ level: 4, ability: [{ str: 13 }] }, { level: 4, ability: [{ dex: 13 }] }], ability: [{ choose: { from: ['str', 'dex'] } }] }, { name: 'Ability Score Improvement', source: 'XPHB', category: 'G', repeatable: true, ability: [{ choose: { from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], amount: 2 }, hidden: true }] }, { name: 'Resilient', source: 'XPHB', category: 'G', ability: [{ choose: { from: ['str', 'dex', 'con', 'int', 'wis', 'cha'] } }] }, { name: 'Tough', source: 'XPHB', category: 'O', entries: ['Your Hit Point maximum increases by twice your level.'] }, { name: 'Archery', source: 'XPHB', category: 'FS', prerequisite: [{ feature: ['Fighting Style'] }], entries: ['+2 to ranged attack rolls.'] }, { name: 'Defense', source: 'XPHB', category: 'FS', prerequisite: [{ feature: ['Fighting Style'] }], entries: ['+1 AC in armor.'] }, { name: 'Old Feat', source: 'PHB' }, { name: 'Keen Mind', source: 'XPHB', category: 'G', skillProficiencies: [{ choose: { from: ['arcana', 'history'] } }], entries: ['Lore Knowledge. Choose one of the following skills: Arcana or History. If you lack proficiency in the chosen skill, you gain proficiency in it, and if you already have proficiency in it, you gain Expertise in it.'] }, { name: 'Skilled', source: 'XPHB', category: 'G', skillToolLanguageProficiencies: [{ choose: [{ from: ['anySkill', 'anyTool'], count: 3 }] }] }, { name: 'Skill Expert', source: 'XPHB', category: 'G', skillProficiencies: [{ any: 1 }], expertise: [{ anyProficientSkill: 1 }], ability: [{ choose: { from: ['str', 'dex', 'con', 'int', 'wis', 'cha'] } }] }] },
    'optionalfeatures.json': { optionalfeature: [] },
    'items.json': { item: [] },
    'items-base.json': { baseitem: [{ name: 'Dagger', source: 'XPHB' }, { name: 'Longsword', source: 'XPHB', weaponCategory: 'martial', mastery: ['Sap|XPHB'] }, { name: 'Handaxe', source: 'XPHB', weaponCategory: 'simple', mastery: ['Vex|XPHB'] }, { name: 'Club', source: 'XPHB', weaponCategory: 'simple', mastery: ['Slow|XPHB'] }] },
    'languages.json': { language: [{ name: 'Common', source: 'XPHB' }] },
    'skills.json': { skill: [{ name: 'Arcana', source: 'XPHB', ability: 'int' }] },
    'class/index.json': { wizard: 'class-wizard.json', fighter: 'class-fighter.json', rogue: 'class-rogue.json', cleric: 'class-cleric.json' },
    'class/class-wizard.json': {
      class: [{ name: 'Wizard', source: 'XPHB', hd: { number: 1, faces: 6 }, proficiency: ['int', 'wis'], primaryAbility: [{ int: true }], spellcastingAbility: 'int', casterProgression: 'full', cantripProgression: [3, 3, 3, 4, 4], preparedSpellsProgression: [4, 5, 6, 7, 9], multiclassing: { requirements: { int: 13 } }, subclassTitle: 'Wizard Subclass', classFeatures: ['Spellcasting|Wizard|XPHB|1', 'Scholar|Wizard|XPHB|2', { classFeature: 'Wizard Subclass|Wizard|XPHB|3', gainSubclassFeature: true }, 'Ability Score Improvement|Wizard|XPHB|4', 'Ability Score Improvement|Wizard|XPHB|8'], startingProficiencies: { skills: [{ choose: { from: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'nature', 'religion'], count: 2 } }], weapons: ['simple'] }, startingEquipment: { entries: ['(A) gear; or (B) gold'] } }, { name: 'Wizard', source: 'PHB' }],
      subclass: [
        { name: 'Evoker', shortName: 'Evoker', source: 'XPHB', className: 'Wizard', classSource: 'XPHB' },
        { name: 'Old School', shortName: 'Old', source: 'PHB', className: 'Wizard', classSource: 'XPHB' },
      ],
      classFeature: [
        { name: 'Scholar', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 2, entries: ['Expertise in a skill.'] },
        { name: 'Wizard Subclass', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 3, entries: ['Choose a subclass.'] },
        { name: 'Ability Score Improvement', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 4 },
        { name: 'Ability Score Improvement', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', level: 8 },
      ],
      subclassFeature: [{ name: 'Evocation Savant', source: 'XPHB', className: 'Wizard', classSource: 'XPHB', subclassShortName: 'Evoker', subclassSource: 'XPHB', level: 3, entries: ['Savant.'] }],
    },
    'class/class-fighter.json': { class: [{ name: 'Fighter', source: 'XPHB', hd: { number: 1, faces: 10 }, proficiency: ['str', 'con'], primaryAbility: [{ str: true }, { dex: true }], multiclassing: { requirements: { or: [{ str: 13, dex: 13 }] }, proficienciesGained: { armor: ['light', 'medium', 'shield'], weapons: ['martial'] } }, featProgression: [{ name: 'Fighting Style', category: ['FS'], progression: { 1: 1 } }, { name: 'Epic Boon', category: ['EB'], progression: { 19: 1 } }], itemMasteriesProgression: { 1: 3, 4: 4 }, startingProficiencies: { skills: [{ choose: { from: ['athletics', 'perception'], count: 2 } }] }, classFeatures: ['Second Wind|Fighter|XPHB|1', 'Action Surge|Fighter|XPHB|2', { classFeature: 'Fighter Subclass|Fighter|XPHB|3', gainSubclassFeature: true }] }], classFeature: [{ name: 'Second Wind', source: 'XPHB', className: 'Fighter', classSource: 'XPHB', level: 1, entries: ['Heal.'] }, { name: 'Action Surge', source: 'XPHB', className: 'Fighter', classSource: 'XPHB', level: 2, entries: ['Act again.'] }, { name: 'Fighter Subclass', source: 'XPHB', className: 'Fighter', classSource: 'XPHB', level: 3, entries: ['Choose.'] }], subclass: [{ name: 'Eldritch Knight', shortName: 'Eldritch Knight', source: 'XPHB', className: 'Fighter', classSource: 'XPHB', casterProgression: '1/3', spellcastingAbility: 'int', cantripProgression: [0, 0, 2, 2], preparedSpellsProgression: [0, 0, 3, 4], additionalSpells: [{ expanded: { 3: [{ all: 'level=0|class=Wizard' }, { all: 'level=1|class=Wizard' }] } }] }], subclassFeature: [{ name: 'War Bond', source: 'XPHB', className: 'Fighter', classSource: 'XPHB', subclassShortName: 'Eldritch Knight', subclassSource: 'XPHB', level: 3, entries: ['Bond a weapon.'] }] },
    'class/class-rogue.json': { class: [{ name: 'Rogue', source: 'XPHB', hd: { number: 1, faces: 8 }, proficiency: ['dex', 'int'], primaryAbility: [{ dex: true }], startingProficiencies: { skills: [{ choose: { from: ['stealth', 'perception'], count: 4 } }] }, multiclassing: { proficienciesGained: { skills: [{ choose: { from: ['acrobatics', 'stealth', 'perception', 'insight'], count: 1 } }] } }, classFeatures: ['Expertise|Rogue|XPHB|1'] }], classFeature: [{ name: 'Expertise', source: 'XPHB', className: 'Rogue', classSource: 'XPHB', level: 1, entries: ['You gain {@variantrule Expertise|XPHB} in two of your skill proficiencies of your choice.', 'At Rogue level 6, you gain {@variantrule Expertise|XPHB} in two more of your skill proficiencies of your choice.'] }], subclass: [], subclassFeature: [] },
    'class/class-cleric.json': { class: [{ name: 'Cleric', source: 'XPHB', hd: { number: 1, faces: 8 }, proficiency: ['wis', 'cha'], primaryAbility: [{ wis: true }], casterProgression: 'full', cantripProgression: [3, 3, 3], preparedSpellsProgression: [4, 5, 6], startingProficiencies: { skills: [{ choose: { from: ['insight', 'religion'], count: 2 } }] }, classFeatures: ['Spellcasting|Cleric|XPHB|1', { classFeature: 'Cleric Subclass|Cleric|XPHB|3', gainSubclassFeature: true }] }], classFeature: [{ name: 'Cleric Subclass', source: 'XPHB', className: 'Cleric', classSource: 'XPHB', level: 3, entries: ['Choose.'] }], subclass: [{ name: 'Life Domain', shortName: 'Life', source: 'XPHB', className: 'Cleric', classSource: 'XPHB', additionalSpells: [{ prepared: { 3: ['bless|xphb', 'cure wounds|xphb'] } }] }], subclassFeature: [] },
    'spells/index.json': { XPHB: 'spells-xphb.json', PHB: 'spells-phb.json' },
    'spells/spells-xphb.json': { spell: [{ name: 'Magic Missile', source: 'XPHB', level: 1, school: 'V', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 120 } }, duration: [{ type: 'instant' }] }, { name: 'Fire Bolt', source: 'XPHB', level: 0, school: 'V' }, { name: 'Light', source: 'XPHB', level: 0 }, { name: 'Cure Wounds', source: 'XPHB', level: 1 }, { name: 'Misty Step', source: 'XPHB', level: 2 }, { name: 'Shield', source: 'XPHB', level: 1 }, { name: 'Mage Hand', source: 'XPHB', level: 0 }, { name: 'Bless', source: 'XPHB', level: 1 }, { name: 'Guiding Bolt', source: 'XPHB', level: 1 }] },
    'spells/sources.json': { XPHB: { 'Magic Missile': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Fire Bolt': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Light': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Cure Wounds': { class: [{ name: 'Cleric', source: 'XPHB' }] }, 'Misty Step': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Shield': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Mage Hand': { class: [{ name: 'Wizard', source: 'XPHB' }] }, 'Bless': { class: [{ name: 'Cleric', source: 'XPHB' }] }, 'Guiding Bolt': { class: [{ name: 'Cleric', source: 'XPHB' }] } } },
    ...overrides,
  };
  // The Unearthed Arcana repository: indexes plus one document per file (made-up names).
  const uaFiles = {
    '_generated/index-sources.json': { XUATEST: 'collection/UA Test - Dark Options.json', XUAOLD: 'collection/UA Old.json', XUA14: 'subclass/UA Classic.json' },
    '_generated/index-meta.json': { 'UA Test - Dark Options.json': { n: ['UA Test: Dark Options'], e: 1 }, 'UA Old.json': { n: ['UA Old'], e: 1 }, 'UA Classic.json': { n: ['UA Classic'], e: 0 } },
    '_generated/index-timestamps.json': {
      'collection/UA Test - Dark Options.json': { p: Date.parse('2026-06-18') / 1000 },
      'collection/UA Old.json': { p: Date.parse('2023-01-01') / 1000 },
      'subclass/UA Classic.json': { p: Date.parse('2025-01-01') / 1000 },
    },
    'collection/UA Test - Dark Options.json': {
      _meta: { sources: [{ json: 'XUATEST', full: 'UA Test: Dark Options' }] },
      subclass: [{ name: 'Shadow Tradition', shortName: 'Shadow', source: 'XUATEST', className: 'Wizard', classSource: 'XPHB' }],
      subclassFeature: [{ name: 'Shadow Step', source: 'XUATEST', className: 'Wizard', classSource: 'XPHB', subclassShortName: 'Shadow', subclassSource: 'XUATEST', level: 3, entries: ['Step.'] }],
      feat: [{ name: 'Gloom Touched', source: 'XUATEST', category: 'G', entries: ['Dark.'] }, { name: 'Alert Plus', source: 'XUATEST', _copy: { name: 'Alert', source: 'XPHB' } }],
      spell: [{ name: 'Night Lance', source: 'XUATEST', level: 1, classes: { fromClassList: [{ name: 'Wizard', source: 'XPHB' }] } }],
      monster: [{ name: 'Not Imported', source: 'XUATEST' }],
    },
    ...(overrides.ua || {}),
  };
  delete files.ua;
  const parserJs ='Parser.SRC_XO = "XO";\nParser.SOURCES_UNIVERSES_BEYOND = new Set([Parser.SRC_XO]);';
  const calls = [];
  return {
    calls,
    async json(path) {
      calls.push(path);
      if (!(path in files)) throw Object.assign(new Error('missing ' + path), { status: 502 });
      return JSON.parse(JSON.stringify(files[path]));
    },
    async ua(path) {
      calls.push(`ua:${path}`);
      if (!(path in uaFiles)) throw Object.assign(new Error('missing ua ' + path), { status: 502 });
      return JSON.parse(JSON.stringify(uaFiles[path]));
    },
    async repoText(path) { calls.push(path); if (path === 'js/parser.js') return parserJs; throw new Error('missing'); },
  };
}
