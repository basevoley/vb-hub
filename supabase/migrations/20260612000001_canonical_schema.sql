-- =============================================================================
-- Canonical multi-federation schema (Phase 0)
-- Creates all canonical tables in FK dependency order.
-- fmv_* tables and tracked_fixtures are NOT touched by this migration.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- federaciones
-- ---------------------------------------------------------------------------
create table public.federaciones (
  id                uuid        primary key default gen_random_uuid(),
  codigo            text        not null unique,
  nombre            text        not null,
  api_base          text,
  logo_url_externo  text,
  logo_url          text,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- temporadas
-- ---------------------------------------------------------------------------
create table public.temporadas (
  id           uuid  primary key default gen_random_uuid(),
  nombre       text  not null unique,
  fecha_inicio date  not null,
  fecha_fin    date  not null
);

-- ---------------------------------------------------------------------------
-- categorias
-- Defined by age group + gender only. Modality (surface) lives on competiciones.
-- ---------------------------------------------------------------------------
create table public.categorias (
  id      uuid primary key default gen_random_uuid(),
  nombre  text not null,
  genero  text not null check (genero in ('Masculino', 'Femenino', 'Mixto')),
  unique (nombre, genero)
);

-- ---------------------------------------------------------------------------
-- clubes
-- ---------------------------------------------------------------------------
create table public.clubes (
  id                uuid        primary key default gen_random_uuid(),
  federacion_id     uuid        not null references public.federaciones(id) on delete restrict,
  nombre            text        not null,
  localidad         text,
  logo_url_externo  text,
  logo_url          text,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- club_alias
-- ---------------------------------------------------------------------------
create table public.club_alias (
  id       uuid primary key default gen_random_uuid(),
  club_id  uuid not null references public.clubes(id) on delete cascade,
  alias    text not null,
  fuente   text not null,
  unique (alias, fuente)
);

-- ---------------------------------------------------------------------------
-- equipos
-- ---------------------------------------------------------------------------
create table public.equipos (
  id               uuid primary key default gen_random_uuid(),
  club_id          uuid not null references public.clubes(id)     on delete restrict,
  temporada_id     uuid not null references public.temporadas(id) on delete cascade,
  nombre_comercial text not null,
  color_local      text,
  color_visitante  text
);

-- ---------------------------------------------------------------------------
-- equipo_alias
-- ---------------------------------------------------------------------------
create table public.equipo_alias (
  id        uuid primary key default gen_random_uuid(),
  equipo_id uuid not null references public.equipos(id) on delete cascade,
  alias     text not null,
  fuente    text not null,
  unique (alias, fuente)
);

-- ---------------------------------------------------------------------------
-- competiciones
-- ---------------------------------------------------------------------------
create table public.competiciones (
  id                uuid primary key default gen_random_uuid(),
  federacion_id     uuid not null references public.federaciones(id) on delete restrict,
  temporada_id      uuid not null references public.temporadas(id)   on delete cascade,
  categoria_id      uuid not null references public.categorias(id)   on delete restrict,
  nombre            text not null,
  modalidad         text not null default 'Pista' check (modalidad in ('Pista', 'Playa', 'Nieve')),
  tipo_competicion  text not null default 'Liga'  check (tipo_competicion in ('Liga', 'Torneo')),
  external_id       text,
  logo_url_externo  text,
  logo_url          text,
  unique (federacion_id, temporada_id, external_id)
);

-- ---------------------------------------------------------------------------
-- fases
-- ---------------------------------------------------------------------------
create table public.fases (
  id              uuid    primary key default gen_random_uuid(),
  competicion_id  uuid    not null references public.competiciones(id) on delete cascade,
  nombre          text    not null,
  orden           integer not null,
  tipo_sistema    text    not null check (tipo_sistema in ('Liga', 'Eliminatoria')),
  external_id     text
);

-- ---------------------------------------------------------------------------
-- grupos
-- ---------------------------------------------------------------------------
create table public.grupos (
  id          uuid primary key default gen_random_uuid(),
  fase_id     uuid not null references public.fases(id) on delete cascade,
  nombre      text not null,
  external_id text
);

-- ---------------------------------------------------------------------------
-- inscripciones_grupo
-- ---------------------------------------------------------------------------
create table public.inscripciones_grupo (
  id        uuid primary key default gen_random_uuid(),
  grupo_id  uuid not null references public.grupos(id)  on delete cascade,
  equipo_id uuid not null references public.equipos(id) on delete cascade,
  unique (grupo_id, equipo_id)
);

-- ---------------------------------------------------------------------------
-- jornadas
-- ---------------------------------------------------------------------------
create table public.jornadas (
  id            uuid    primary key default gen_random_uuid(),
  grupo_id      uuid    not null references public.grupos(id) on delete cascade,
  numero        integer not null,
  fecha_teorica date,
  external_id   text
);

-- ---------------------------------------------------------------------------
-- partidos
-- ---------------------------------------------------------------------------
create table public.partidos (
  id                   uuid        primary key default gen_random_uuid(),
  jornada_id           uuid        not null references public.jornadas(id) on delete cascade,
  equipo_local_id      uuid        references public.equipos(id) on delete set null,
  equipo_visitante_id  uuid        references public.equipos(id) on delete set null,
  fecha_real           timestamptz,
  pabellon             text,
  estado               text        not null check (estado in ('Programado', 'Jugado', 'Aplazado', 'Suspendido')),
  fuente               text        not null,
  external_id          text,
  synced_at            timestamptz,
  sets_local           integer,
  sets_visitante       integer,
  marcadores           jsonb,
  unique (fuente, external_id),
  check (
    (estado = 'Jugado') = (sets_local is not null)
  )
);

-- ---------------------------------------------------------------------------
-- clasificaciones
-- ---------------------------------------------------------------------------
create table public.clasificaciones (
  id            uuid        primary key default gen_random_uuid(),
  grupo_id      uuid        not null references public.grupos(id)  on delete cascade,
  equipo_id     uuid        not null references public.equipos(id) on delete cascade,
  posicion      integer     not null default 0,
  puntos        integer     not null default 0,
  jugados       integer     not null default 0,
  ganados       integer     not null default 0,
  ganados3      integer     not null default 0,
  ganados2      integer     not null default 0,
  perdidos      integer     not null default 0,
  perdidos1     integer     not null default 0,
  perdidos0     integer     not null default 0,
  sets_favor    integer     not null default 0,
  sets_contra   integer     not null default 0,
  puntos_favor  integer     not null default 0,
  puntos_contra integer     not null default 0,
  computed_at   timestamptz not null default now(),
  unique (grupo_id, equipo_id)
);

-- =============================================================================
-- Indexes
-- =============================================================================

-- FK columns
create index on public.clubes            (federacion_id);
create index on public.club_alias        (club_id);
create index on public.equipos           (club_id);
create index on public.equipos           (temporada_id);
create index on public.equipo_alias      (equipo_id);
create index on public.competiciones     (federacion_id);
create index on public.competiciones     (temporada_id);
create index on public.competiciones     (categoria_id);
create index on public.fases             (competicion_id);
create index on public.grupos            (fase_id);
create index on public.inscripciones_grupo (grupo_id);
create index on public.inscripciones_grupo (equipo_id);
create index on public.jornadas          (grupo_id);
create index on public.partidos          (jornada_id);
create index on public.partidos          (equipo_local_id);
create index on public.partidos          (equipo_visitante_id);
create index on public.clasificaciones   (grupo_id);
create index on public.clasificaciones   (equipo_id);

-- Query-specific indexes
create index on public.partidos    (estado);
create index on public.partidos    (fecha_real);
create index on public.club_alias  (alias text_pattern_ops);
create index on public.equipo_alias(alias text_pattern_ops);

-- =============================================================================
-- Row Level Security
-- =============================================================================

alter table public.federaciones        enable row level security;
alter table public.temporadas          enable row level security;
alter table public.categorias          enable row level security;
alter table public.clubes              enable row level security;
alter table public.club_alias          enable row level security;
alter table public.equipos             enable row level security;
alter table public.equipo_alias        enable row level security;
alter table public.competiciones       enable row level security;
alter table public.fases               enable row level security;
alter table public.grupos              enable row level security;
alter table public.inscripciones_grupo enable row level security;
alter table public.jornadas            enable row level security;
alter table public.partidos            enable row level security;
alter table public.clasificaciones     enable row level security;

-- federaciones
create policy "federaciones: public read"
  on public.federaciones for select using (true);

create policy "federaciones: admin write"
  on public.federaciones for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- temporadas
create policy "temporadas: public read"
  on public.temporadas for select using (true);

create policy "temporadas: admin write"
  on public.temporadas for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- categorias
create policy "categorias: public read"
  on public.categorias for select using (true);

create policy "categorias: admin write"
  on public.categorias for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- clubes
create policy "clubes: public read"
  on public.clubes for select using (true);

create policy "clubes: admin write"
  on public.clubes for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- club_alias
create policy "club_alias: public read"
  on public.club_alias for select using (true);

create policy "club_alias: admin write"
  on public.club_alias for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- equipos
create policy "equipos: public read"
  on public.equipos for select using (true);

create policy "equipos: admin write"
  on public.equipos for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- equipo_alias
create policy "equipo_alias: public read"
  on public.equipo_alias for select using (true);

create policy "equipo_alias: admin write"
  on public.equipo_alias for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- competiciones
create policy "competiciones: public read"
  on public.competiciones for select using (true);

create policy "competiciones: admin write"
  on public.competiciones for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- fases
create policy "fases: public read"
  on public.fases for select using (true);

create policy "fases: admin write"
  on public.fases for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- grupos
create policy "grupos: public read"
  on public.grupos for select using (true);

create policy "grupos: admin write"
  on public.grupos for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- inscripciones_grupo
create policy "inscripciones_grupo: public read"
  on public.inscripciones_grupo for select using (true);

create policy "inscripciones_grupo: admin write"
  on public.inscripciones_grupo for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- jornadas
create policy "jornadas: public read"
  on public.jornadas for select using (true);

create policy "jornadas: admin write"
  on public.jornadas for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- partidos
create policy "partidos: public read"
  on public.partidos for select using (true);

create policy "partidos: admin write"
  on public.partidos for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);

-- clasificaciones
create policy "clasificaciones: public read"
  on public.clasificaciones for select using (true);

create policy "clasificaciones: admin write"
  on public.clasificaciones for all
  using      ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true)
  with check ((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean = true);
