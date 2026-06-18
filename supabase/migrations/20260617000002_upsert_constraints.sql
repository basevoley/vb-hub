-- Replace partial unique indexes on fases/grupos with proper unique constraints
-- so PostgREST ON CONFLICT resolution works without a WHERE clause.
-- Also add unique constraint on jornadas.external_id for idempotent jornada upserts.

drop index if exists public.fases_external_id_key;
drop index if exists public.grupos_external_id_key;

alter table public.fases   add constraint fases_external_id_key   unique (external_id);
alter table public.grupos  add constraint grupos_external_id_key  unique (external_id);
alter table public.jornadas add constraint jornadas_external_id_key unique (external_id);
