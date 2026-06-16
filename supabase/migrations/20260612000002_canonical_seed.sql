-- =============================================================================
-- Canonical schema seed (Phase 0)
-- Static reference data: federaciones, temporadas, categorias.
-- Safe to re-run: all inserts use ON CONFLICT DO NOTHING.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- federaciones
-- ---------------------------------------------------------------------------
insert into public.federaciones (id, codigo, nombre, api_base)
values
  (gen_random_uuid(), 'FMV',  'Federacion Madrilena de Voleibol',           'https://intranet.fmvoley.com/api/competiciones'),
  (gen_random_uuid(), 'RFEVB','Real Federacion Espanola de Voleibol',       null),
  (gen_random_uuid(), 'FAVB', 'Federacio de Voleibol de la Com. Val.',      null),
  (gen_random_uuid(), 'FCVb', 'Federacio Catalana de Voleibol',             null)
on conflict (codigo) do nothing;

-- ---------------------------------------------------------------------------
-- temporadas
-- ---------------------------------------------------------------------------
insert into public.temporadas (id, nombre, fecha_inicio, fecha_fin)
values
  (gen_random_uuid(), '2023/2024', '2023-09-01', '2024-06-30'),
  (gen_random_uuid(), '2024/2025', '2024-09-01', '2025-06-30'),
  (gen_random_uuid(), '2025/2026', '2025-09-01', '2026-06-30'),
  (gen_random_uuid(), '2026/2027', '2026-09-01', '2027-06-30')
on conflict (nombre) do nothing;

-- ---------------------------------------------------------------------------
-- categorias
-- 14 categories: 7 age groups x 2 genders.
-- Modality (Pista/Playa/Nieve) is a property of the competition, not the category.
-- ---------------------------------------------------------------------------
insert into public.categorias (id, nombre, genero)
values
  (gen_random_uuid(), 'Senior',   'Masculino'),
  (gen_random_uuid(), 'Senior',   'Femenino'),
  (gen_random_uuid(), 'Junior',   'Masculino'),
  (gen_random_uuid(), 'Junior',   'Femenino'),
  -- Juvenil: FMV age group between Junior and Cadete
  (gen_random_uuid(), 'Juvenil',  'Masculino'),
  (gen_random_uuid(), 'Juvenil',  'Femenino'),
  (gen_random_uuid(), 'Cadete',   'Masculino'),
  (gen_random_uuid(), 'Cadete',   'Femenino'),
  (gen_random_uuid(), 'Infantil', 'Masculino'),
  (gen_random_uuid(), 'Infantil', 'Femenino'),
  (gen_random_uuid(), 'Alevin',   'Masculino'),
  (gen_random_uuid(), 'Alevin',   'Femenino'),
  (gen_random_uuid(), 'Benjamin', 'Masculino'),
  (gen_random_uuid(), 'Benjamin', 'Femenino')
on conflict (nombre, genero) do nothing;
