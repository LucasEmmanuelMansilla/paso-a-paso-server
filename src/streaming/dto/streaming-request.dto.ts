export type StreamingActivityContext = {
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

export class StreamingRequestDto {
  message!: string;
  context?: StreamingActivityContext;
}
