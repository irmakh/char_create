// Written by Irmak Hakman — 2026-11-19 18:30
import { describe, it, expect } from 'vitest';
import { mod, signed, proficiencyBonus, pointBuyCost, averageHitDie, firstLevelHp, plain, entriesText, skillName } from '../server/lib/rules/core.js';

describe('rules core', () => {
  it('computes modifiers and proficiency bonus', () => {
    expect([8, 9, 10, 11, 15, 20].map(mod)).toEqual([-1, -1, 0, 0, 2, 5]);
    expect(signed(0)).toBe('+0');
    expect([1, 4, 5, 9, 13, 17, 20].map(proficiencyBonus)).toEqual([2, 2, 3, 4, 5, 6, 6]);
  });

  it('prices point buy and rejects scores outside 8-15', () => {
    expect(pointBuyCost({ str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 })).toBe(27);
    expect(pointBuyCost({ str: 16, dex: 8, con: 8, int: 8, wis: 8, cha: 8 })).toBeNull();
  });

  it('computes hit points', () => {
    expect(averageHitDie(6)).toBe(4);
    expect(averageHitDie(12)).toBe(7);
    expect(firstLevelHp(6, 2)).toBe(8);
    expect(firstLevelHp(6, -9)).toBe(1);
  });

  it('turns 5etools tags into plain text', () => {
    expect(plain('Cast {@spell Fire Bolt|XPHB} for {@damage 1d10}, see {@book chapter 1|XPHB|1}.')).toBe('Cast Fire Bolt for 1d10, see chapter 1.');
    expect(plain('{@item Dagger|XPHB|Daggers}')).toBe('Daggers');
    expect(entriesText(['A', { type: 'entries', name: 'Trait', entries: ['B {@b bold}'] }, { type: 'list', items: ['x', 'y'] }])).toEqual(['A', 'Trait. B bold', '• x', '• y']);
    expect(skillName('animal handling')).toBe('Animal Handling');
  });
});
