create policy "update own" on public.user_followed_teams
  for update using (auth.uid() = user_id);
