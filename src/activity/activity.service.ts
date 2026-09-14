import { BadRequestException, Injectable } from '@nestjs/common';
import type { StreamingActivityContext } from '../streaming/dto/streaming-request.dto';
import { SupabaseService } from '../supabase/supabase.service';
import type { ActivitySnapshotBody, UserActivityRow } from './activity.types';

function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return parsed;
}

function asWeeklySteps(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(item => Math.max(0, Math.round(asNumber(item)))).slice(0, 7);
}

@Injectable()
export class ActivityService {
  constructor(private readonly supabase: SupabaseService) {}

  async upsert(userId: string, accessToken: string, body: ActivitySnapshotBody) {
    const row: UserActivityRow = {
      user_id: userId,
      steps: Math.max(0, Math.round(asNumber(body.steps))),
      daily_goal: Math.max(0, Math.round(asNumber(body.dailyGoal))),
      distance_meters: Math.max(0, asNumber(body.distanceMeters)),
      active_minutes: Math.max(0, Math.round(asNumber(body.activeMinutes))),
      calories: Math.max(0, Math.round(asNumber(body.calories))),
      streak_days: Math.max(0, Math.round(asNumber(body.streakDays))),
      weekly_steps: asWeeklySteps(body.weeklySteps),
      generated_today_ms: Math.max(0, Math.round(asNumber(body.generatedTodayMs))),
      consumed_today_ms: Math.max(0, Math.round(asNumber(body.consumedTodayMs))),
      balance_ms: Math.round(asNumber(body.balanceMs)),
      updated_at: new Date().toISOString(),
    };

    const { error } = await this.supabase
      .asUser(accessToken)
      .from('user_activity')
      .upsert(row, { onConflict: 'user_id' });

    if (error) {
      throw new BadRequestException(error.message);
    }

    return { ok: true };
  }

  async getContext(
    userId: string,
    accessToken: string,
  ): Promise<StreamingActivityContext | undefined> {
    const { data, error } = await this.supabase
      .asUser(accessToken)
      .from('user_activity')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) {
      return undefined;
    }

    const row = data as UserActivityRow;
    return {
      steps: row.steps,
      dailyGoal: row.daily_goal,
      distanceMeters: row.distance_meters,
      activeMinutes: row.active_minutes,
      calories: row.calories,
      streakDays: row.streak_days,
      weeklySteps: row.weekly_steps ?? [],
      generatedTodayMs: Number(row.generated_today_ms),
      consumedTodayMs: Number(row.consumed_today_ms),
      balanceMs: Number(row.balance_ms),
    };
  }
}
