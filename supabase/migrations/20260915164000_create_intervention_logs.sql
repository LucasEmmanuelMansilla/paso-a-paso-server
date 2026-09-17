create table public.intervention_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  trigger_type text not null check (
    trigger_type in ('blocked_app_attempt', 'disable_system_attempt')
  ),
  turn_count integer not null default 0 check (turn_count >= 0),
  outcome text check (
    outcome is null
    or outcome in (
      'skipped',
      'walked',
      'waited',
      'disabled_anyway',
      'opened_app_anyway',
      'paused_temporarily',
      'dismissed'
    )
  ),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.intervention_logs enable row level security;

create policy "Users can read own intervention logs"
  on public.intervention_logs
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own intervention logs"
  on public.intervention_logs
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own intervention logs"
  on public.intervention_logs
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update on table public.intervention_logs to authenticated;
