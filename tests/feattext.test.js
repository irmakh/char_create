// Written by Irmak Hakman — 2026-11-20 00:40
import { describe, it, expect } from 'vitest';
import { parseFeatText, appendFeatText } from '../public/js/lib/feattext.js';
import { fixSheetFeats } from '../server/lib/repair.js';

const PAIRS = 'Storm Born\n-------\nYou resist lightning.\nAnd thunder.\n-------\nNight Eyes\n-------\nYou see in dim light.\n-------';
const BLOCKS = 'Alert\nInitiative bonus.\n-------\nStorm Born\nYou resist lightning.';

describe('feat text', () => {
  it('reads "name above, explanation between dashed lines"', () => {
    expect(parseFeatText(PAIRS)).toEqual({ style: 'pairs', feats: [
      { line: 'Storm Born', name: 'Storm Born', description: 'You resist lightning.\nAnd thunder.' },
      { line: 'Night Eyes', name: 'Night Eyes', description: 'You see in dim light.' },
    ] });
  });

  it('reads blocks that start with the name', () => {
    expect(parseFeatText(BLOCKS).feats.map((f) => [f.name, f.description])).toEqual([['Alert', 'Initiative bonus.'], ['Storm Born', 'You resist lightning.']]);
    expect(parseFeatText(BLOCKS).style).toBe('blocks');
  });

  it('a one-line explanation in the pairs style is not taken for a feat', () => {
    const t = 'Tough\n-------\n+2 HP per level\n-------\nAlert\n-------\nInitiative.\n-------';
    expect(parseFeatText(t).feats.map((f) => f.name)).toEqual(['Tough', 'Alert']);
  });

  it('leaves text without dashed lines to the line reader', () => {
    expect(parseFeatText('Alert\nTough').style).toBe('lines');
  });

  it('appends new feats in the sheet’s own style', () => {
    expect(appendFeatText(PAIRS, [{ name: 'Grappler', note: 'Level 4' }])).toBe(`${PAIRS}\nGrappler\n-------\nLevel 4\n-------`);
    expect(appendFeatText(BLOCKS, [{ name: 'Grappler', note: 'Level 4' }])).toBe(`${BLOCKS}\n-------\nGrappler\nLevel 4`);
    expect(appendFeatText('Alert', [{ name: 'Grappler', note: 'Level 4' }])).toBe('Alert\nGrappler (Level 4)');
    expect(parseFeatText(appendFeatText(PAIRS, [{ name: 'Grappler', note: 'Level 4' }])).feats.map((f) => f.name)).toEqual(['Storm Born', 'Night Eyes', 'Grappler']);
  });
});

describe('repairing stored feats', () => {
  it('re-reads sheet feats, keeps matches and level-up feats', () => {
    const ch = {
      sheetText: { feats: PAIRS },
      feats: [
        { name: 'Storm Born', source: 'Homemade', from: 'char-sheet', fromSheet: true },
        { name: 'You resist lightning.', source: '', from: 'char-sheet', fromSheet: true },
        { name: 'Night Eyes', source: '', from: 'char-sheet', fromSheet: true },
        { name: 'You see in dim light.', source: '', from: 'char-sheet', fromSheet: true },
        { name: 'Grappler', source: 'XPHB', from: 'Level 4' },
      ],
    };
    const fixed = fixSheetFeats(ch);
    expect(fixed.feats.map((f) => [f.name, f.source, f.from])).toEqual([['Storm Born', 'Homemade', 'char-sheet'], ['Night Eyes', '', 'char-sheet'], ['Grappler', 'XPHB', 'Level 4']]);
    expect(fixSheetFeats(fixed)).toBeNull(); // nothing more to do the second time
  });
});
