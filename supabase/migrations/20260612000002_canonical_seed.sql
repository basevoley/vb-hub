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
-- 12 Pista categories (5 age groups x 2 genders + no Alevin Mixto defined)
-- 2 Playa categories (Senior x 2 genders)
-- ---------------------------------------------------------------------------
insert into public.categorias (id, nombre, genero, tipo)
values
  -- Pista — Senior
  (gen_random_uuid(), 'Senior',   'Masculino', 'Pista'),
  (gen_random_uuid(), 'Senior',   'Femenino',  'Pista'),
  -- Pista — Junior
  (gen_random_uuid(), 'Junior',   'Masculino', 'Pista'),
  (gen_random_uuid(), 'Junior',   'Femenino',  'Pista'),
  -- Pista — Juvenil (FMV age group between Junior and Cadete)
  (gen_random_uuid(), 'Juvenil',  'Masculino', 'Pista'),
  (gen_random_uuid(), 'Juvenil',  'Femenino',  'Pista'),
  -- Pista — Cadete
  (gen_random_uuid(), 'Cadete',   'Masculino', 'Pista'),
  (gen_random_uuid(), 'Cadete',   'Femenino',  'Pista'),
  -- Pista — Infantil
  (gen_random_uuid(), 'Infantil', 'Masculino', 'Pista'),
  (gen_random_uuid(), 'Infantil', 'Femenino',  'Pista'),
  -- Pista — Alevin
  (gen_random_uuid(), 'Alevin',   'Masculino', 'Pista'),
  (gen_random_uuid(), 'Alevin',   'Femenino',  'Pista'),
  -- Pista — Benjamin
  (gen_random_uuid(), 'Benjamin', 'Masculino', 'Pista'),
  (gen_random_uuid(), 'Benjamin', 'Femenino',  'Pista'),
  -- Playa — Senior
  (gen_random_uuid(), 'Senior',   'Masculino', 'Playa'),
  (gen_random_uuid(), 'Senior',   'Femenino',  'Playa')
on conflict (nombre, genero, tipo) do nothing;
