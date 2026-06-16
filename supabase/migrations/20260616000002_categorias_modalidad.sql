-- =============================================================================
-- Refactor: move modality (surface) from categorias.tipo → competiciones.modalidad
--
-- On a fresh DB (db reset) the canonical_schema migration already creates the
-- correct schema, so most steps here are no-ops guarded by IF EXISTS / IF NOT
-- EXISTS. On an existing DB that has categorias.tipo, this migration performs
-- the full data migration and cleanup.
-- =============================================================================

-- 1. Add modalidad to competiciones if not already present (fresh DB has it)
ALTER TABLE public.competiciones
  ADD COLUMN IF NOT EXISTS modalidad TEXT NOT NULL DEFAULT 'Pista'
    CHECK (modalidad IN ('Pista', 'Playa', 'Nieve'));

-- 2. Add tipo_competicion to competiciones if not already present
ALTER TABLE public.competiciones
  ADD COLUMN IF NOT EXISTS tipo_competicion TEXT NOT NULL DEFAULT 'Liga'
    CHECK (tipo_competicion IN ('Liga', 'Torneo'));

-- 3. Back-fill modalidad from categoria.tipo (only meaningful on existing DBs
--    that still have the tipo column; no-op otherwise)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'categorias'
      AND column_name  = 'tipo'
  ) THEN
    -- Back-fill Playa / Nieve modality from old categoria.tipo
    UPDATE public.competiciones c
    SET modalidad = cat.tipo
    FROM public.categorias cat
    WHERE c.categoria_id = cat.id
      AND cat.tipo IN ('Playa', 'Nieve');

    -- Re-point competiciones that referenced a Playa/Nieve categoria row
    -- to the unified row (same nombre + genero without tipo)
    UPDATE public.competiciones c
    SET categoria_id = unified.id
    FROM public.categorias playa
    JOIN public.categorias unified
      ON  unified.nombre = playa.nombre
      AND unified.genero = playa.genero
      AND unified.tipo   = 'Pista'
    WHERE c.categoria_id = playa.id
      AND playa.tipo IN ('Playa', 'Nieve');

    -- Remove redundant non-Pista categoria rows
    DELETE FROM public.categorias WHERE tipo IN ('Playa', 'Nieve');

    -- Drop old constraint and replace with (nombre, genero)
    ALTER TABLE public.categorias
      DROP CONSTRAINT IF EXISTS categorias_nombre_genero_tipo_key;
    ALTER TABLE public.categorias
      ADD CONSTRAINT categorias_nombre_genero_key UNIQUE (nombre, genero);

    -- Drop the tipo column
    ALTER TABLE public.categorias DROP COLUMN tipo;
  END IF;
END $$;

-- 4. Index for modality filtering (idempotent)
CREATE INDEX IF NOT EXISTS competiciones_modalidad_idx ON public.competiciones (modalidad);

-- 5. Remove the earlier torneos migration column additions — they are now
--    included in the canonical_schema migration itself, but for existing DBs
--    the columns were added by 20260616000001_torneos.sql already, so
--    the ADD COLUMN IF NOT EXISTS above already handles that case safely.
