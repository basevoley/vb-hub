-- Adds external_id to clubes so sync.py can key _club_map by FMV club ID
-- instead of by alias name, fixing warm-up lookups in standalone tier runs.
alter table public.clubes add column if not exists external_id text;

-- Unique indexes on fases and grupos enable true upsert (no fetch-first workaround).
create unique index if not exists fases_external_id_key
  on public.fases (external_id)
  where external_id is not null;

create unique index if not exists grupos_external_id_key
  on public.grupos (external_id)
  where external_id is not null;

-- Grant service_role access on the new column (mirrors existing grants).
grant all on public.clubes to service_role;
