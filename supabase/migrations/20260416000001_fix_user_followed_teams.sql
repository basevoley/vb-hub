-- Drop the incomplete table created before migrations were in place
drop table if exists public.user_followed_teams;

create table public.user_followed_teams (
  id          uuid default gen_random_uuid() primary key,
  user_id     uuid references auth.users(id) on delete cascade not null,
  grupo_id    text not null,
  team_id     text not null,
  team_name   text not null,
  created_at  timestamptz default now() not null,
  unique (user_id, grupo_id, team_id)
);

alter table public.user_followed_teams enable row level security;

create policy "select own" on public.user_followed_teams
  for select using (auth.uid() = user_id);

create policy "insert own" on public.user_followed_teams
  for insert with check (auth.uid() = user_id);

create policy "delete own" on public.user_followed_teams
  for delete using (auth.uid() = user_id);
