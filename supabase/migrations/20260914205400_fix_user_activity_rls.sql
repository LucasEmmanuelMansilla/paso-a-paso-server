drop policy if exists "Users can read own activity" on public.user_activity;
drop policy if exists "Users can insert own activity" on public.user_activity;
drop policy if exists "Users can update own activity" on public.user_activity;

create policy "Users can read own activity"
  on public.user_activity
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own activity"
  on public.user_activity
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own activity"
  on public.user_activity
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
