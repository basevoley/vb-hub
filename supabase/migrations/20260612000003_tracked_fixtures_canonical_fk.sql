-- Phase 4: link tracked_fixtures → partidos (canonical schema)
-- Adds partido_id FK so tracker-saved matches can reference a canonical partido row.
-- fmv_match_id is NOT dropped here — that is Phase 5.

ALTER TABLE public.tracked_fixtures
  ADD COLUMN IF NOT EXISTS partido_id uuid REFERENCES public.partidos(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS tracked_fixtures_partido_id_idx ON public.tracked_fixtures (partido_id);
