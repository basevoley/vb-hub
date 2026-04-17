-- ── saved_matches ─────────────────────────────────────────────────────────────
-- One row per tracked match. home/away maps to tracker's teamA/teamB.

create table public.saved_matches (
  id                  uuid        default gen_random_uuid() primary key,
  tracked_by_user_id  uuid        references auth.users(id) on delete set null,
  home_team_name      text        not null,
  away_team_name      text        not null,
  home_sets_won       smallint    not null default 0,
  away_sets_won       smallint    not null default 0,
  max_sets            smallint    not null default 5,
  venue               text,
  competition_name    text,
  websocket_key       text,       -- tracker broadcast room key; used for live score + spectator link
  created_at          timestamptz default now() not null
);

alter table public.saved_matches enable row level security;

-- All completed matches are public
create policy "saved_matches: public read"
  on public.saved_matches for select using (true);

-- Authenticated users can save their own matches
create policy "saved_matches: insert own"
  on public.saved_matches for insert
  with check (auth.uid() is not null and auth.uid() = tracked_by_user_id);

-- Match creator or admin can delete
create policy "saved_matches: delete own"
  on public.saved_matches for delete
  using (auth.uid() = tracked_by_user_id);

create policy "saved_matches: admin all"
  on public.saved_matches for all
  using ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

create index on public.saved_matches (tracked_by_user_id);
create index on public.saved_matches (created_at desc);

-- ── set_results ───────────────────────────────────────────────────────────────
-- One row per set played in a match.

create table public.set_results (
  id          uuid      default gen_random_uuid() primary key,
  match_id    uuid      references public.saved_matches(id) on delete cascade not null,
  set_number  smallint  not null,
  home_score  smallint  not null,
  away_score  smallint  not null
);

alter table public.set_results enable row level security;

create policy "set_results: public read"
  on public.set_results for select using (true);

create policy "set_results: authenticated insert"
  on public.set_results for insert
  with check (auth.uid() is not null);

create index on public.set_results (match_id);

-- ── match_stats ───────────────────────────────────────────────────────────────
-- Two rows per match (home + away). Stores raw counting stats only.

create table public.match_stats (
  id               uuid     default gen_random_uuid() primary key,
  match_id         uuid     references public.saved_matches(id) on delete cascade not null,
  team_side        text     not null check (team_side in ('home', 'away')),
  serve            smallint not null default 0,
  ace              smallint not null default 0,
  serve_error      smallint not null default 0,
  reception        smallint not null default 0,
  reception_error  smallint not null default 0,
  dig              smallint not null default 0,
  dig_error        smallint not null default 0,
  attack           smallint not null default 0,
  attack_point     smallint not null default 0,
  attack_error     smallint not null default 0,
  block            smallint not null default 0,
  block_point      smallint not null default 0,
  block_out        smallint not null default 0,
  fault            smallint not null default 0
);

alter table public.match_stats enable row level security;

create policy "match_stats: public read"
  on public.match_stats for select using (true);

create policy "match_stats: authenticated insert"
  on public.match_stats for insert
  with check (auth.uid() is not null);

create index on public.match_stats (match_id);

-- ── match_streams ─────────────────────────────────────────────────────────────
-- Stream links associated with a match (YouTube, overlay spectator page, etc.)

create table public.match_streams (
  id                   uuid        default gen_random_uuid() primary key,
  match_id             uuid        references public.saved_matches(id) on delete cascade not null,
  platform             text        not null,   -- 'youtube' | 'twitch' | 'overlay' | 'other'
  url                  text        not null,
  account_name         text,
  is_official          boolean     not null default false,
  created_by_user_id   uuid        references auth.users(id) on delete set null,
  created_at           timestamptz default now() not null
);

alter table public.match_streams enable row level security;

create policy "match_streams: public read"
  on public.match_streams for select using (true);

create policy "match_streams: authenticated insert"
  on public.match_streams for insert
  with check (auth.uid() is not null);

create policy "match_streams: delete own"
  on public.match_streams for delete
  using (auth.uid() = created_by_user_id);

create index on public.match_streams (match_id);
