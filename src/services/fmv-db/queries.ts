import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  DbFmvCompetition, DbFmvSeasonDivision, DbFmvPhase, DbFmvGroup,
  DbFmvJornada, DbFmvFixture, DbFmvStanding, DbClubProfile,
  EnrichedFixture, EnrichedStandingRow,
} from './types';

export async function getCompeticionesFromDb(
  supabase: SupabaseClient,
  tipoId = '1',
): Promise<DbFmvCompetition[]> {
  const { data } = await supabase
    .from('fmv_competitions')
    .select('*')
    .eq('tipo_id', tipoId)
    .order('nombre_comp');
  return (data as DbFmvCompetition[] | null) ?? [];
}

export async function getDivisionesFromDb(
  supabase: SupabaseClient,
  competicionId: string,
): Promise<DbFmvSeasonDivision[]> {
  const { data } = await supabase
    .from('fmv_season_divisions')
    .select('*')
    .eq('competition_id', competicionId)
    .order('nombre');
  return (data as DbFmvSeasonDivision[] | null) ?? [];
}

export async function getFasesFromDb(
  supabase: SupabaseClient,
  divisionId: string,
): Promise<DbFmvPhase[]> {
  const { data } = await supabase
    .from('fmv_phases')
    .select('*')
    .eq('season_division_id', divisionId)
    .order('nombre');
  return (data as DbFmvPhase[] | null) ?? [];
}

export async function getGruposFromDb(
  supabase: SupabaseClient,
  faseId: string,
): Promise<DbFmvGroup[]> {
  const { data } = await supabase
    .from('fmv_groups')
    .select('*')
    .eq('phase_id', faseId)
    .order('nombre');
  return (data as DbFmvGroup[] | null) ?? [];
}

export async function getDatosGrupoFromDb(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<DbFmvGroup | null> {
  const { data } = await supabase
    .from('fmv_groups')
    .select('*')
    .eq('fmv_id', grupoId)
    .single();
  return (data as DbFmvGroup | null) ?? null;
}

export async function getJornadasFromDb(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<DbFmvJornada[]> {
  const { data } = await supabase
    .from('fmv_jornadas')
    .select('*')
    .eq('group_id', grupoId)
    .order('numero');
  return (data as DbFmvJornada[] | null) ?? [];
}

// D6: earliest jornada with at least one unfinished fixture; last jornada if all done.
export async function getJornadaActualFromDb(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<DbFmvJornada | null> {
  const { data: jornadasData } = await supabase
    .from('fmv_jornadas')
    .select('*')
    .eq('group_id', grupoId)
    .order('numero');
  const jornadas = (jornadasData as DbFmvJornada[] | null) ?? [];
  if (jornadas.length === 0) return null;

  const { data: unfinishedData } = await supabase
    .from('fmv_fixtures')
    .select('jornada_id')
    .eq('group_id', grupoId)
    .eq('finalizado', false)
    .order('fecha')
    .limit(1);
  const first = (unfinishedData as { jornada_id: string }[] | null)?.[0];
  if (first) return jornadas.find(j => j.fmv_id === first.jornada_id) ?? jornadas[jornadas.length - 1];
  return jornadas[jornadas.length - 1];
}

export async function getFixturesByJornadaFromDb(
  supabase: SupabaseClient,
  jornadaId: string,
): Promise<EnrichedFixture[]> {
  const { data: fixturesData } = await supabase
    .from('fmv_fixtures')
    .select('*')
    .eq('jornada_id', jornadaId)
    .order('fecha')
    .order('hora');
  const fixtures = (fixturesData as DbFmvFixture[] | null) ?? [];
  if (fixtures.length === 0) return [];

  const clubIds = [...new Set(
    [
      ...fixtures.map(f => f.club_local_id),
      ...fixtures.map(f => f.club_visitante_id),
    ].filter((id): id is string => id !== null),
  )];

  const profiles = await fetchClubProfiles(supabase, clubIds);
  return fixtures.map(f => ({
    ...f,
    home_logo: profiles.get(f.club_local_id ?? '')?.logo_url ?? f.img_local,
    away_logo: profiles.get(f.club_visitante_id ?? '')?.logo_url ?? f.img_visitante,
    home_shirt_color: profiles.get(f.club_local_id ?? '')?.home_shirt_color ?? null,
    away_shirt_color: profiles.get(f.club_visitante_id ?? '')?.away_shirt_color ?? null,
  }));
}

export async function getClasificacionFromDb(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<EnrichedStandingRow[]> {
  const { data: standingsData } = await supabase
    .from('fmv_standings')
    .select('*')
    .eq('group_id', grupoId)
    .order('posicion');
  const standings = (standingsData as DbFmvStanding[] | null) ?? [];
  if (standings.length === 0) return [];

  const profiles = await fetchClubProfiles(supabase, standings.map(s => s.club_id));
  return standings.map(s => ({
    ...s,
    logo: profiles.get(s.club_id)?.logo_url ?? s.imagen,
  }));
}

async function fetchClubProfiles(
  supabase: SupabaseClient,
  clubIds: string[],
): Promise<Map<string, DbClubProfile>> {
  if (clubIds.length === 0) return new Map();
  const { data } = await supabase
    .from('club_profiles')
    .select('*')
    .in('fmv_club_id', clubIds);
  const map = new Map<string, DbClubProfile>();
  for (const p of (data as DbClubProfile[] | null) ?? []) map.set(p.fmv_club_id, p);
  return map;
}
