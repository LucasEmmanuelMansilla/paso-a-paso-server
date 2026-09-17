export class InterventionRequestDto {
  trigger_type!: string;
  session_id?: string;
  app_name?: string;
  steps_today?: number;
  steps_goal?: number;
  steps_remaining?: number;
  minutes_available?: number;
  day_of_week?: string;
  current_time?: string;
  streak_days?: number;
  pause_already_active?: boolean;
  pause_remaining_minutes?: number;
  outside_schedule?: boolean;
  schedule_reason?: string;
  conversation_history?: Array<{ role?: string; content?: string }>;
  message?: string;
}

export class InterventionCompleteDto {
  session_id?: string;
  trigger_type?: string;
  outcome?: string;
  turn_count?: number;
}
