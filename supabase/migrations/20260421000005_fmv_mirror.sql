-- ── fmv_competition_types ─────────────────────────────────────────────────────

create table public.fmv_competition_types (
  fmv_id             text        primary key,
  nombre             text        not null,
  es_federada        text        not null default '0',
  tiene_agrupaciones text        not null default '0',
  es_circuito        text        not null default '0',
  synced_at          timestamptz not null default now()
);

alter table public.fmv_competition_types enable row level security;
create policy "fmv_competition_types: public read"
  on public.fmv_competition_types for select using (true);

-- ── fmv_competitions ──────────────────────────────────────────────────────────

create table public.fmv_competitions (
  fmv_id      text        primary key,
  tipo_id     text        not null references public.fmv_competition_types(fmv_id),
  nombre_comp text        not null,
  categoria   text        not null default '',
  sexo        text        not null default '',
  synced_at   timestamptz not null default now()
);

alter table public.fmv_competitions enable row level security;
create policy "fmv_competitions: public read"
  on public.fmv_competitions for select using (true);

create index on public.fmv_competitions (tipo_id);

-- ── fmv_season_divisions ──────────────────────────────────────────────────────
-- "competiciones temporada" in FMV parlance

create table public.fmv_season_divisions (
  fmv_id         text        primary key,
  competition_id text        not null references public.fmv_competitions(fmv_id),
  nombre         text        not null,
  synced_at      timestamptz not null default now()
);

alter table public.fmv_season_divisions enable row level security;
create policy "fmv_season_divisions: public read"
  on public.fmv_season_divisions for select using (true);

create index on public.fmv_season_divisions (competition_id);

-- ── fmv_phases ────────────────────────────────────────────────────────────────

create table public.fmv_phases (
  fmv_id             text        primary key,
  season_division_id text        not null references public.fmv_season_divisions(fmv_id),
  nombre             text        not null,
  synced_at          timestamptz not null default now()
);

alter table public.fmv_phases enable row level security;
create policy "fmv_phases: public read"
  on public.fmv_phases for select using (true);

create index on public.fmv_phases (season_division_id);

-- ── fmv_groups ────────────────────────────────────────────────────────────────
-- Denormalized fields from getDatosGrupoCompeticion avoid joins on read-hot paths.

create table public.fmv_groups (
  fmv_id        text        primary key,
  phase_id      text        not null references public.fmv_phases(fmv_id),
  nombre        text        not null,
  competicion   text        not null default '',
  division      text        not null default '',
  fase          text        not null default '',
  ruta_completa text        not null default '',
  synced_at     timestamptz not null default now()
);

alter table public.fmv_groups enable row level security;
create policy "fmv_groups: public read"
  on public.fmv_groups for select using (true);

create index on public.fmv_groups (phase_id);

-- ── fmv_clubs ─────────────────────────────────────────────────────────────────
-- Derived from clubLocalId / clubVisitanteId in partidos and club_Id in clasificacion.

create table public.fmv_clubs (
  fmv_id    text        primary key,
  nombre    text        not null,
  synced_at timestamptz not null default now()
);

alter table public.fmv_clubs enable row level security;
create policy "fmv_clubs: public read"
  on public.fmv_clubs for select using (true);

-- ── fmv_jornadas ─────────────────────────────────────────────────────────────

create table public.fmv_jornadas (
  fmv_id    text        primary key,
  group_id  text        not null references public.fmv_groups(fmv_id),
  numero    text        not null,
  fecha     text        not null default '',
  synced_at timestamptz not null default now()
);

alter table public.fmv_jornadas enable row level security;
create policy "fmv_jornadas: public read"
  on public.fmv_jornadas for select using (true);

create index on public.fmv_jornadas (group_id);

-- ── fmv_fixtures ─────────────────────────────────────────────────────────────
-- Per-set scores stored as jsonb: [{set:1,local:25,visitante:20}, ...]
-- Avoids 10 extra columns for puntos_local/visitante_juego_1..5.

create table public.fmv_fixtures (
  fmv_id            text        primary key,
  jornada_id        text        not null references public.fmv_jornadas(fmv_id),
  group_id          text        not null references public.fmv_groups(fmv_id),
  fecha             text        not null default '',
  hora              text        not null default '',
  pabellon          text        not null default '',
  pista             text,
  club_local_id     text        references public.fmv_clubs(fmv_id),
  club_visitante_id text        references public.fmv_clubs(fmv_id),
  equipo_local      text        not null,
  equipo_visitante  text        not null,
  img_local         text        not null default '',
  img_visitante     text        not null default '',
  sets_local        text        not null default '0',
  sets_visitante    text        not null default '0',
  puntos_local      text        not null default '0',
  puntos_visitante  text        not null default '0',
  set_scores        jsonb,
  finalizado        boolean     not null default false,
  es_aplazado       boolean     not null default false,
  synced_at         timestamptz not null default now()
);

alter table public.fmv_fixtures enable row level security;
create policy "fmv_fixtures: public read"
  on public.fmv_fixtures for select using (true);

create index on public.fmv_fixtures (jornada_id);
create index on public.fmv_fixtures (group_id, finalizado);

-- ── fmv_standings ─────────────────────────────────────────────────────────────

create table public.fmv_standings (
  group_id         text        not null references public.fmv_groups(fmv_id),
  club_id          text        not null references public.fmv_clubs(fmv_id),
  equipo_id        text        not null default '',
  nombre           text        not null,
  posicion         text        not null default '0',
  imagen           text        not null default '',
  puntos           text        not null default '0',
  jugados          text        not null default '0',
  ganados          text        not null default '0',
  ganados3         text        not null default '0',
  ganados2         text        not null default '0',
  perdidos         text        not null default '0',
  perdidos1        text        not null default '0',
  perdidos0        text        not null default '0',
  sets_a_favor     text        not null default '0',
  sets_en_contra   text        not null default '0',
  puntos_a_favor   text        not null default '0',
  puntos_en_contra text        not null default '0',
  synced_at        timestamptz not null default now(),
  primary key (group_id, club_id)
);

alter table public.fmv_standings enable row level security;
create policy "fmv_standings: public read"
  on public.fmv_standings for select using (true);

create index on public.fmv_standings (group_id);

-- ── club_profiles ─────────────────────────────────────────────────────────────
-- Admin-managed extension data. Never overwritten by sync jobs.

create table public.club_profiles (
  fmv_club_id      text        primary key references public.fmv_clubs(fmv_id),
  logo_url         text,
  home_shirt_color text,
  away_shirt_color text,
  updated_at       timestamptz not null default now()
);

alter table public.club_profiles enable row level security;
create policy "club_profiles: public read"
  on public.club_profiles for select using (true);
