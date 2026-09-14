export type ActivitySnapshotBody = {
  steps?: number;
  dailyGoal?: number;
  distanceMeters?: number;
  activeMinutes?: number;
  calories?: number;
  streakDays?: number;
  weeklySteps?: number[];
  generatedTodayMs?: number;
  consumedTodayMs?: number;
  balanceMs?: number;
};

export type UserActivityRow = {
  user_id: string;
  steps: number;
  daily_goal: number;
  distance_meters: number;
  active_minutes: number;
  calories: number;
  streak_days: number;
  weekly_steps: number[] | null;
  generated_today_ms: number;
  consumed_today_ms: number;
  balance_ms: number;
  updated_at?: string;
};
