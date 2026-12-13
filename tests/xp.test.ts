import { describe, expect, it } from 'vitest';
import { BASE_XP, levelForXp, levelProgress, xpForCompletion, xpForLevel } from '../src/lib/xp';

describe('xpForCompletion', () => {
  it('awards base XP normally', () => {
    expect(xpForCompletion(2, 3)).toEqual({ base: BASE_XP, milestoneBonus: 0, total: BASE_XP });
  });
  it('adds a bonus when crossing the 7-day milestone', () => {
    expect(xpForCompletion(6, 7)).toEqual({ base: BASE_XP, milestoneBonus: 50, total: BASE_XP + 50 });
  });
  it('does not re-award a milestone already passed', () => {
    expect(xpForCompletion(7, 8).milestoneBonus).toBe(0);
  });
  it('awards multiple milestones if a backfill jumps past several', () => {
    expect(xpForCompletion(5, 31).milestoneBonus).toBe(250);
  });
  it('awards nothing extra when the streak did not grow', () => {
    expect(xpForCompletion(7, 7).milestoneBonus).toBe(0);
  });
});

describe('levels', () => {
  it('starts at level 1', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
  });
  it('levels up at 100 * (n-1)^2', () => {
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(399)).toBe(2);
    expect(levelForXp(400)).toBe(3);
    expect(xpForLevel(3)).toBe(400);
  });
  it('reports progress within a level', () => {
    expect(levelProgress(150)).toEqual({ level: 2, xpIntoLevel: 50, xpForNextLevel: 300 });
  });
});
