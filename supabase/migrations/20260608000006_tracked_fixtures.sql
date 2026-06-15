-- Rename saved_matches → tracked_fixtures.
-- FK constraints on set_results, match_stats, match_streams are updated
-- automatically by Postgres on table rename.

alter table public.saved_matches rename to tracked_fixtures;

-- Recreate policies under new names (old names referenced the old table name)
drop policy "saved_matches: public read"    on public.tracked_fixtures;
drop policy "saved_matches: insert own"     on public.tracked_fixtures;
drop policy "saved_matches: delete own"     on public.tracked_fixtures;
drop policy "saved_matches: admin all"      on public.tracked_fixtures;

create policy "tracked_fixtures: public read"
  on public.tracked_fixtures for select using (true);

create policy "tracked_fixtures: insert own"
  on public.tracked_fixtures for insert
  with check (auth.uid() is not null and auth.uid() = tracked_by_user_id);

create policy "tracked_fixtures: update own"
  on public.tracked_fixtures for update
  using (auth.uid() = tracked_by_user_id or (auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

create policy "tracked_fixtures: delete own"
  on public.tracked_fixtures for delete
  using (auth.uid() = tracked_by_user_id);

create policy "tracked_fixtures: admin all"
  on public.tracked_fixtures for all
  using ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- Add match_phase to track live status from the tracker.
-- 'in-progress' | 'between-sets' | 'ended'
alter table public.tracked_fixtures
  add column match_phase text not null default 'ended';

create index on public.tracked_fixtures (fmv_match_id, match_phase);
