import { describe, expect, it } from 'vitest';
import { categoryPerformance, daySummary, habitRate, rangeSeries, seriesRate, weeklyBuckets, type HabitLite } from '../src/lib/analytics';
import { ACHIEVEMENTS, newlyUnlocked } from '../src/lib/achievements';

const set = (...d: string[]) => new Set(d);
const dailyHabit: HabitLite = {
  id: 'd', categoryId: 'health',
  spec: { frequency: 'DAILY', scheduleDays: [], startDate: '2025-01-01' },
  completed: set('2025-01-06', '2025-01-07'),
};
const mwfHabit: HabitLite = {
  id: 'w', categoryId: null,
  spec: { frequency: 'WEEKLY', scheduleDays: [1, 3, 5], startDate: '2025-01-01' },
  completed: set('2025-01-06', '2025-01-07'), // Tue 7 is unscheduled -> must not count
};

describe('analytics', () => {
  it('summarises a day using only scheduled habits', () => {
    expect(daySummary([dailyHabit, mwfHabit], '2025-01-06')).toEqual({ date: '2025-01-06', scheduled: 2, completed: 2, percent: 100 });
    expect(daySummary([dailyHabit, mwfHabit], '2025-01-07')).toEqual({ date: '2025-01-07', scheduled: 1, completed: 1, percent: 100 });
    expect(daySummary([dailyHabit, mwfHabit], '2025-01-08')).toEqual({ date: '2025-01-08', scheduled: 2, completed: 0, percent: 0 });
  });
  it('is 0% (not NaN) when nothing is scheduled', () => {
    expect(daySummary([], '2025-01-06').percent).toBe(0);
    expect(seriesRate([])).toBe(0);
  });
  it('computes a range completion rate', () => {
    const pts = rangeSeries([dailyHabit, mwfHabit], '2025-01-06', '2025-01-08');
    expect(pts).toHaveLength(3);
    // scheduled: 2 + 1 + 2 = 5, completed: 2 + 1 + 0 = 3
    expect(seriesRate(pts)).toBe(60);
    expect(habitRate(dailyHabit, '2025-01-06', '2025-01-07')).toBe(100);
  });
  it('reports per-category performance', () => {
    const res = categoryPerformance([dailyHabit, mwfHabit], '2025-01-06', '2025-01-08');
    expect(res.find((r) => r.categoryId === 'health')).toEqual({ categoryId: 'health', habits: 1, rate: 67 });
    expect(res.find((r) => r.categoryId === null)?.habits).toBe(1);
  });
  it('builds weekly buckets oldest first', () => {
    const b = weeklyBuckets([dailyHabit], '2025-01-14', 3);
    expect(b).toHaveLength(3);
    expect(b[2].to).toBe('2025-01-14');
    expect(b[2].from).toBe('2025-01-08');
    expect(b[0].to).toBe('2024-12-31');
  });
});

describe('achievements', () => {
  it('unlocks by thresholds and never repeats', () => {
    const fresh = newlyUnlocked({ totalCompletions: 1, bestStreak: 0, level: 1 }, new Set());
    expect(fresh.map((a) => a.code)).toEqual(['FIRST_STEP']);
    expect(newlyUnlocked({ totalCompletions: 1, bestStreak: 0, level: 1 }, new Set(['FIRST_STEP']))).toEqual([]);
  });
  it('unlocks several at once when stats jump', () => {
    const codes = newlyUnlocked({ totalCompletions: 120, bestStreak: 31, level: 5 }, new Set()).map((a) => a.code);
    expect(codes.sort()).toEqual(ACHIEVEMENTS.map((a) => a.code).sort());
  });
});
