// DB row shapes for the FMV mirror tables.
// These are separate from src/services/fmv/types.ts (FMV API response shapes).

export interface DbFmvCompetitionType {
  fmv_id: string;
  nombre: string;
  es_federada: string;
  tiene_agrupaciones: string;
  es_circuito: string;
  synced_at: string;
}

export interface DbFmvCompetition {
  fmv_id: string;
  tipo_id: string;
  nombre_comp: string;
  categoria: string;
  sexo: string;
  synced_at: string;
}

export interface DbFmvSeasonDivision {
  fmv_id: string;
  competition_id: string;
  nombre: string;
  synced_at: string;
}

export interface DbFmvPhase {
  fmv_id: string;
  season_division_id: string;
  nombre: string;
  synced_at: string;
}

export interface DbFmvGroup {
  fmv_id: string;
  phase_id: string;
  nombre: string;
  competicion: string;
  division: string;
  fase: string;
  ruta_completa: string;
  synced_at: string;
}

export interface DbFmvClub {
  fmv_id: string;
  nombre: string;
  synced_at: string;
}

export interface DbFmvJornada {
  fmv_id: string;
  group_id: string;
  numero: number;
  fecha: string;
  synced_at: string;
}

export interface DbFmvFixture {
  fmv_id: string;
  jornada_id: string;
  group_id: string;
  fecha: string;
  hora: string;
  pabellon: string;
  pista: string | null;
  club_local_id: string | null;
  club_visitante_id: string | null;
  equipo_local: string;
  equipo_visitante: string;
  img_local: string;
  img_visitante: string;
  sets_local: number;
  sets_visitante: number;
  puntos_local: number;
  puntos_visitante: number;
  set_scores: Array<{ set: number; local: number; visitante: number }> | null;
  finalizado: boolean;
  es_aplazado: boolean;
  synced_at: string;
}

export interface DbFmvStanding {
  group_id: string;
  club_id: string;
  equipo_id: string;
  nombre: string;
  posicion: number;
  imagen: string;
  puntos: number;
  jugados: number;
  ganados: number;
  ganados3: number;
  ganados2: number;
  perdidos: number;
  perdidos1: number;
  perdidos0: number;
  sets_a_favor: number;
  sets_en_contra: number;
  puntos_a_favor: number;
  puntos_en_contra: number;
  synced_at: string;
}

export interface DbClubProfile {
  fmv_club_id: string;
  logo_url: string | null;
  home_shirt_color: string | null;
  away_shirt_color: string | null;
  updated_at: string;
}

// ── Enriched shapes returned to consumers ────────────────────────────────────
// club_profiles overrides are merged in by the query layer.

export interface EnrichedFixture extends DbFmvFixture {
  home_logo: string | null;
  away_logo: string | null;
  home_shirt_color: string | null;
  away_shirt_color: string | null;
}

export interface EnrichedStandingRow extends DbFmvStanding {
  logo: string | null;
}

// ── Sync result shape ─────────────────────────────────────────────────────────

export interface SyncResult {
  inserted: number;
  updated: number;
  errors: string[];
  newSeasonDetected?: boolean;
}
