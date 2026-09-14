create table public.user_activity (
  user_id uuid primary key references auth.users (id) on delete cascade,
  steps integer not null default 0,
  daily_goal integer not null default 0,
  distance_meters double precision not null default 0,
  active_minutes integer not null default 0,
  calories integer not null default 0,
  streak_days integer not null default 0,
  weekly_steps integer[] not null default '{}'::integer[],
  generated_today_ms bigint not null default 0,
  consumed_today_ms bigint not null default 0,
  balance_ms bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.user_activity enable row level security;

create policy "Users can read own activity"
  on public.user_activity
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own activity"
  on public.user_activity
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own activity"
  on public.user_activity
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update on table public.user_activity to authenticated;
