-- =============================================================================
-- Add tipo_competicion to competiciones table.
-- Distinguishes league-format competitions ('Liga') from tournament-format
-- competitions ('Torneo'). Existing rows default to 'Liga'.
-- =============================================================================

alter table public.competiciones
  add column if not exists tipo_competicion text not null default 'Liga'
    check (tipo_competicion in ('Liga', 'Torneo'));
