export interface ProgressStats {
  totalCompletions: number;
  bestStreak: number;
  level: number;
}

export interface AchievementDef {
  code: string;
  title: string;
  description: string;
  xpReward: number;
  unlocked: (s: ProgressStats) => boolean;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { code: 'FIRST_STEP', title: 'First Step', description: 'Complete your first habit', xpReward: 25, unlocked: (s) => s.totalCompletions >= 1 },
  { code: 'WEEK_WARRIOR', title: 'Week Warrior', description: 'Reach a 7-day streak', xpReward: 50, unlocked: (s) => s.bestStreak >= 7 },
  { code: 'MONTH_MASTER', title: 'Month Master', description: 'Reach a 30-day streak', xpReward: 150, unlocked: (s) => s.bestStreak >= 30 },
  { code: 'CENTURY', title: 'Century', description: 'Complete 100 habits', xpReward: 100, unlocked: (s) => s.totalCompletions >= 100 },
  { code: 'LEVEL_5', title: 'Rising Star', description: 'Reach level 5', xpReward: 100, unlocked: (s) => s.level >= 5 },
];

export function newlyUnlocked(stats: ProgressStats, already: ReadonlySet<string>): AchievementDef[] {
  return ACHIEVEMENTS.filter((a) => !already.has(a.code) && a.unlocked(stats));
}
