// DB row shapes for the canonical schema tables.
// Column names match the migration SQL exactly.

// ── Reference / Organisation ─────────────────────────────────────────────────

export interface Federacion {
  id: string;
  codigo: string;
  nombre: string;
  api_base: string | null;
  logo_url_externo: string | null;
  logo_url: string | null;
  created_at: string;
}

export interface Temporada {
  id: string;
  nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
}

export interface Categoria {
  id: string;
  nombre: string;
  genero: 'Masculino' | 'Femenino' | 'Mixto';
}

// ── Clubs & Teams ─────────────────────────────────────────────────────────────

export interface Club {
  id: string;
  federacion_id: string;
  nombre: string;
  localidad: string | null;
  logo_url_externo: string | null;
  logo_url: string | null;
  created_at: string;
}

export interface ClubAlias {
  id: string;
  club_id: string;
  alias: string;
  fuente: string;
}

export interface Equipo {
  id: string;
  club_id: string;
  temporada_id: string;
  nombre_comercial: string;
  color_local: string | null;
  color_visitante: string | null;
}

export interface EquipoAlias {
  id: string;
  equipo_id: string;
  alias: string;
  fuente: string;
}

// ── Competition Hierarchy ─────────────────────────────────────────────────────

export interface Competicion {
  id: string;
  federacion_id: string;
  temporada_id: string;
  categoria_id: string;
  nombre: string;
  modalidad: 'Pista' | 'Playa' | 'Nieve';
  tipo_competicion: 'Liga' | 'Torneo';
  external_id: string | null;
  logo_url_externo: string | null;
  logo_url: string | null;
}

export interface Fase {
  id: string;
  competicion_id: string;
  nombre: string;
  orden: number;
  tipo_sistema: 'Liga' | 'Eliminatoria';
  external_id: string | null;
}

export interface Grupo {
  id: string;
  fase_id: string;
  nombre: string;
  external_id: string | null;
}

export interface InscripcionGrupo {
  id: string;
  grupo_id: string;
  equipo_id: string;
}

// ── Calendar & Results ────────────────────────────────────────────────────────

export interface Jornada {
  id: string;
  grupo_id: string;
  numero: number;
  fecha_teorica: string | null;
  external_id: string | null;
}

export type EstadoPartido = 'Programado' | 'Jugado' | 'Aplazado' | 'Suspendido';

export interface MarcadorSet {
  set: number;
  local: number;
  visitante: number;
}

export interface Partido {
  id: string;
  jornada_id: string;
  equipo_local_id: string | null;
  equipo_visitante_id: string | null;
  fecha_real: string | null;
  pabellon: string | null;
  estado: EstadoPartido;
  fuente: string;
  external_id: string | null;
  synced_at: string | null;
  sets_local: number | null;
  sets_visitante: number | null;
  marcadores: MarcadorSet[] | null;
}

// ── Standings Cache ───────────────────────────────────────────────────────────

export interface Clasificacion {
  id: string;
  grupo_id: string;
  equipo_id: string;
  posicion: number;
  puntos: number;
  jugados: number;
  ganados: number;
  ganados3: number;
  ganados2: number;
  perdidos: number;
  perdidos1: number;
  perdidos0: number;
  sets_favor: number;
  sets_contra: number;
  puntos_favor: number;
  puntos_contra: number;
  computed_at: string;
}

// ── Compound / Enriched UI shapes ─────────────────────────────────────────────
// Logo resolution: COALESCE(logo_url, logo_url_externo) → resolved_logo

export interface ClubWithLogo extends Club {
  /** COALESCE(logo_url, logo_url_externo) */
  resolved_logo: string | null;
}

export interface EquipoWithClub extends Equipo {
  club: ClubWithLogo;
}

export interface PartidoWithEquipos extends Partido {
  equipo_local: EquipoWithClub | null;
  equipo_visitante: EquipoWithClub | null;
}

export interface CompeticionWithMeta extends Competicion {
  federacion: Federacion;
  temporada: Temporada;
  categoria: Categoria;
  /** COALESCE(logo_url, logo_url_externo) */
  resolved_logo: string | null;
}

// ── Enriched query-layer return shapes ───────────────────────────────────────

export interface EnrichedPartido extends Partido {
  /** COALESCE(club.logo_url, club.logo_url_externo) for equipo_local */
  home_logo: string | null;
  /** COALESCE(club.logo_url, club.logo_url_externo) for equipo_visitante */
  away_logo: string | null;
  home_nombre: string | null;
  away_nombre: string | null;
  home_color_local: string | null;
  away_color_visitante: string | null;
}

export interface EnrichedClasificacionRow extends Clasificacion {
  equipo_nombre: string;
  /** COALESCE(club.logo_url, club.logo_url_externo) */
  logo: string | null;
  color_local: string | null;
}

export interface GrupoBreadcrumb {
  grupo: Grupo;
  fase: Fase;
  competicion: Competicion;
}
