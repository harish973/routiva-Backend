export const BASE_XP = 10;

/** streak length -> bonus XP, awarded once when a completion crosses it */
export const STREAK_MILESTONES: ReadonlyArray<{ days: number; bonus: number }> = [
  { days: 7, bonus: 50 },
  { days: 30, bonus: 200 },
  { days: 100, bonus: 500 },
  { days: 365, bonus: 1000 },
];

export function xpForCompletion(streakBefore: number, streakAfter: number) {
  const milestoneBonus = STREAK_MILESTONES.filter(
    (m) => streakBefore < m.days && streakAfter >= m.days,
  ).reduce((sum, m) => sum + m.bonus, 0);
  return { base: BASE_XP, milestoneBonus, total: BASE_XP + milestoneBonus };
}

/** Level n starts at 100 * (n-1)^2 total XP. */
export function levelForXp(totalXp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, totalXp) / 100)) + 1;
}

export function xpForLevel(level: number): number {
  return 100 * (level - 1) ** 2;
}

export function levelProgress(totalXp: number) {
  const level = levelForXp(totalXp);
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, xpIntoLevel: totalXp - floor, xpForNextLevel: next - floor };
}
