// Written by Irmak Hakman — 2026-11-20 03:00
import { describe, it, expect } from 'vitest';
import { parseFeatText, appendFeatText } from '../public/js/lib/feattext.js';
import { fixSheetFeats } from '../server/lib/repair.js';

const names = (t) => parseFeatText(t).feats.map((f) => f.name);

describe('feat text (the user’s format)', () => {
  it('reads the example: names outside the dashes, a section belongs to the name above it', () => {
    const t = 'feat1\nfeat2*homemade\n-----------\nrequirements\ndescription\n-----------\nfeat3';
    expect(parseFeatText(t)).toEqual({ style: 'sections', feats: [
      { line: 'feat1', name: 'feat1', description: '' },
      { line: 'feat2*homemade', name: 'feat2', description: 'requirements\ndescription' },
      { line: 'feat3', name: 'feat3', description: '' },
    ] });
  });

  it('reads a real sheet, including a feat written without its opening dashes', () => {
    const t = 'Magic Initiate\nShadow Thieves of Amn\n-----------\nOrigin Feat\n\nYour time spent in the shadows has taught you.\n\nProfessional Paranoia. You add your Intelligence modifier.\n-------\nShadow Thieves Discipline\n\nGeneral Feat (Prerequisites: Level 4+, Shadow Thieves of Amn)\n\nYou have mastered the Shadow Arts.\n\nShadow Arts. You learn one spell.\n-------\nAbility Score Improvement (int+2)';
    const out = parseFeatText(t).feats;
    expect(out.map((f) => f.name)).toEqual(['Magic Initiate', 'Shadow Thieves of Amn', 'Shadow Thieves Discipline', 'Ability Score Improvement']);
    expect(out[1].description).toMatch(/^Origin Feat\n\nYour time spent/);
    expect(out[2].description).toMatch(/^General Feat \(Prerequisites.*\n\nYou have mastered the Shadow Arts\.\n\nShadow Arts\. You learn one spell\.$/s);
    expect(out[3].description).toBe('');
  });

  it('a one-line description between dashes is not taken for a feat', () => {
    expect(names('Tough\n-------\n+2 HP per level\n-------\nAlert\n-------\nInitiative.\n-------')).toEqual(['Tough', 'Alert']);
    expect(names('Tough\n-------\nOrigin Feat\n-------\nAlert')).toEqual(['Tough', 'Alert']);
  });

  it('also reads "name, then its text, then a dashed line" blocks', () => {
    const out = parseFeatText('Alert\nInitiative bonus.\n-------\nStorm Born\nYou resist lightning.').feats;
    expect(out.map((f) => [f.name, f.description])).toEqual([['Alert', 'Initiative bonus.'], ['Storm Born', 'You resist lightning.']]);
  });

  it('leaves text without dashed lines to the line reader', () => {
    expect(parseFeatText('Alert\nTough').style).toBe('lines');
  });

  it('appends new feats in the same format, and they read back as feats', () => {
    const t = 'feat1\nfeat2\n-----------\ndescription\n-----------';
    const out = appendFeatText(t, [{ name: 'Grappler', note: 'Level 4' }]);
    expect(out).toBe(`${t}\nGrappler\n-----------\nLevel 4\n-----------`);
    expect(parseFeatText(out).feats.map((f) => [f.name, f.description])).toEqual([['feat1', ''], ['feat2', 'description'], ['Grappler', 'Level 4']]);
    expect(appendFeatText('Alert', [{ name: 'Grappler', note: 'Level 4' }])).toBe('Alert\nGrappler (Level 4)');
  });
});

describe('repairing stored feats', () => {
  it('re-reads sheet feats, keeps matches and level-up feats', () => {
    const ch = {
      sheetText: { feats: 'Storm Born\n-------\nYou resist lightning.\n-------\nNight Eyes' },
      feats: [
        { name: 'Storm Born', source: 'Homemade', from: 'char-sheet', fromSheet: true },
        { name: 'You resist lightning.', source: '', from: 'char-sheet', fromSheet: true },
        { name: 'Grappler', source: 'XPHB', from: 'Level 4' },
      ],
    };
    const fixed = fixSheetFeats(ch);
    expect(fixed.feats.map((f) => [f.name, f.source, f.from])).toEqual([['Storm Born', 'Homemade', 'char-sheet'], ['Night Eyes', '', 'char-sheet'], ['Grappler', 'XPHB', 'Level 4']]);
    expect(fixSheetFeats(fixed)).toBeNull();
  });
});
