import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Competicion, Fase, Grupo, Jornada, Partido, Clasificacion,
  EnrichedPartido, EnrichedClasificacionRow, Equipo, Club,
  CompeticionWithMeta, Federacion, Temporada, Categoria,
  GrupoBreadcrumb,
} from './types';

export async function getCompeticiones(
  supabase: SupabaseClient,
  temporadaId?: string,
): Promise<CompeticionWithMeta[]> {
  let query = supabase
    .from('competiciones')
    .select(`
      *,
      federacion:federaciones(*),
      temporada:temporadas(*),
      categoria:categorias(*)
    `)
    .order('nombre');
  if (temporadaId) {
    query = query.eq('temporada_id', temporadaId);
  }
  const { data } = await query;
  const rows = (data as (Competicion & { federacion: Federacion; temporada: Temporada; categoria: Categoria })[] | null) ?? [];
  return rows.map(r => ({
    ...r,
    resolved_logo: r.logo_url ?? r.logo_url_externo,
  }));
}

export async function getFases(
  supabase: SupabaseClient,
  competicionId: string,
): Promise<Fase[]> {
  const { data } = await supabase
    .from('fases')
    .select('*')
    .eq('competicion_id', competicionId)
    .order('orden');
  return (data as Fase[] | null) ?? [];
}

export async function getGrupos(
  supabase: SupabaseClient,
  faseId: string,
): Promise<Grupo[]> {
  const { data } = await supabase
    .from('grupos')
    .select('*')
    .eq('fase_id', faseId)
    .order('nombre');
  return (data as Grupo[] | null) ?? [];
}

export async function getDatosGrupo(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<{ grupo: Grupo; jornadasCount: number } | null> {
  const { data: grupoData } = await supabase
    .from('grupos')
    .select('*')
    .eq('id', grupoId)
    .single();
  if (!grupoData) return null;

  const { count } = await supabase
    .from('jornadas')
    .select('id', { count: 'exact', head: true })
    .eq('grupo_id', grupoId);

  return {
    grupo: grupoData as Grupo,
    jornadasCount: count ?? 0,
  };
}

export async function getJornadas(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<Jornada[]> {
  const { data } = await supabase
    .from('jornadas')
    .select('*')
    .eq('grupo_id', grupoId)
    .order('numero');
  return (data as Jornada[] | null) ?? [];
}

// Earliest jornada with at least one partido not in estado='Jugado'; last jornada if all done.
export async function getJornadaActual(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<Jornada | null> {
  const { data: jornadasData } = await supabase
    .from('jornadas')
    .select('*')
    .eq('grupo_id', grupoId)
    .order('numero');
  const jornadas = (jornadasData as Jornada[] | null) ?? [];
  if (jornadas.length === 0) return null;

  const { data: pendingData } = await supabase
    .from('partidos')
    .select('jornada_id')
    .neq('estado', 'Jugado')
    .in('jornada_id', jornadas.map(j => j.id))
    .order('fecha_real')
    .limit(1);
  const first = (pendingData as { jornada_id: string }[] | null)?.[0];
  if (first) return jornadas.find(j => j.id === first.jornada_id) ?? jornadas[jornadas.length - 1];
  return jornadas[jornadas.length - 1];
}

export async function getPartidosByJornada(
  supabase: SupabaseClient,
  jornadaId: string,
): Promise<EnrichedPartido[]> {
  const { data: partidosData } = await supabase
    .from('partidos')
    .select('*')
    .eq('jornada_id', jornadaId)
    .order('fecha_real');
  const partidos = (partidosData as Partido[] | null) ?? [];
  if (partidos.length === 0) return [];

  const equipoIds = [...new Set(
    [
      ...partidos.map(p => p.equipo_local_id),
      ...partidos.map(p => p.equipo_visitante_id),
    ].filter((id): id is string => id !== null),
  )];

  const { equipos, clubs } = await fetchEquiposWithClubs(supabase, equipoIds);

  return partidos.map(p => {
    const equipoLocal = p.equipo_local_id ? equipos.get(p.equipo_local_id) ?? null : null;
    const equipoVisitante = p.equipo_visitante_id ? equipos.get(p.equipo_visitante_id) ?? null : null;
    const clubLocal = equipoLocal ? clubs.get(equipoLocal.club_id) ?? null : null;
    const clubVisitante = equipoVisitante ? clubs.get(equipoVisitante.club_id) ?? null : null;
    return {
      ...p,
      home_logo: clubLocal
        ? (clubLocal.logo_url ?? clubLocal.logo_url_externo)
        : null,
      away_logo: clubVisitante
        ? (clubVisitante.logo_url ?? clubVisitante.logo_url_externo)
        : null,
      home_nombre: equipoLocal?.nombre_comercial ?? null,
      away_nombre: equipoVisitante?.nombre_comercial ?? null,
      home_color_local: equipoLocal?.color_local ?? null,
      away_color_visitante: equipoVisitante?.color_visitante ?? null,
    };
  });
}

export async function getClasificacion(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<EnrichedClasificacionRow[]> {
  const { data: clasData } = await supabase
    .from('clasificaciones')
    .select('*')
    .eq('grupo_id', grupoId)
    .order('posicion');
  const rows = (clasData as Clasificacion[] | null) ?? [];
  if (rows.length === 0) return [];

  const equipoIds = rows.map(r => r.equipo_id);
  const { equipos, clubs } = await fetchEquiposWithClubs(supabase, equipoIds);

  return rows.map(r => {
    const equipo = equipos.get(r.equipo_id) ?? null;
    const club = equipo ? clubs.get(equipo.club_id) ?? null : null;
    return {
      ...r,
      equipo_nombre: equipo?.nombre_comercial ?? '',
      logo: club ? (club.logo_url ?? club.logo_url_externo) : null,
      color_local: equipo?.color_local ?? null,
    };
  });
}

// Resolve the most relevant grupo for a team: the one belonging to the
// highest-orden fase the team is currently inscribed in.
export async function getGrupoIdForEquipo(
  supabase: SupabaseClient,
  equipoId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('inscripciones_grupo')
    .select('grupo_id, grupos(fases(orden))')
    .eq('equipo_id', equipoId);

  if (!data?.length) return null;

  type Row = { grupo_id: string; grupos: { fases: { orden: number }[] } | null };
  const best = (data as unknown as Row[]).reduce((prev, cur) => {
    const prevOrden = prev.grupos?.fases?.[0]?.orden ?? -1;
    const curOrden = cur.grupos?.fases?.[0]?.orden ?? -1;
    return curOrden > prevOrden ? cur : prev;
  });

  return best.grupo_id;
}

// Grupo + its parent fase + competicion — used for breadcrumb / card headers.
export async function getGrupoBreadcrumb(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<GrupoBreadcrumb | null> {
  const { data } = await supabase
    .from('grupos')
    .select('*, fase:fases(*, competicion:competiciones(*))')
    .eq('id', grupoId)
    .single();
  if (!data) return null;
  const { fase, ...grupo } = data as Grupo & { fase: Fase & { competicion: Competicion } };
  const { competicion, ...faseRaw } = fase;
  return { grupo: grupo as Grupo, fase: faseRaw as Fase, competicion };
}

// First jornada that has no played matches yet (upcoming). Returns null if all done.
export async function getJornadaProxima(
  supabase: SupabaseClient,
  grupoId: string,
): Promise<Jornada | null> {
  const { data: jornadasData } = await supabase
    .from('jornadas')
    .select('*')
    .eq('grupo_id', grupoId)
    .order('numero');
  const jornadas = (jornadasData as Jornada[] | null) ?? [];
  if (jornadas.length === 0) return null;

  for (const jornada of jornadas) {
    const { count } = await supabase
      .from('partidos')
      .select('id', { count: 'exact', head: true })
      .eq('jornada_id', jornada.id)
      .neq('estado', 'Jugado');
    if ((count ?? 0) > 0) return jornada;
  }
  return null;
}

export async function getClasificacionAtJornada(
  supabase: SupabaseClient,
  grupoId: string,
  upToJornadaNumero: number,
  isFlat2: boolean,
): Promise<EnrichedClasificacionRow[]> {
  type PartidoRow = {
    equipo_local_id: string | null;
    equipo_visitante_id: string | null;
    sets_local: number;
    sets_visitante: number;
  };

  const { data: jornadasData } = await supabase
    .from('jornadas')
    .select('id')
    .eq('grupo_id', grupoId)
    .lte('numero', upToJornadaNumero);
  const jornadaIds = (jornadasData ?? []).map((j: { id: string }) => j.id);
  if (!jornadaIds.length) return [];

  const { data: partidosData } = await supabase
    .from('partidos')
    .select('equipo_local_id, equipo_visitante_id, sets_local, sets_visitante')
    .in('jornada_id', jornadaIds)
    .eq('estado', 'Jugado')
    .not('sets_local', 'is', null)
    .not('sets_visitante', 'is', null);

  const partidos = (partidosData as PartidoRow[] | null) ?? [];
  if (!partidos.length) return [];

  interface TeamAcc {
    equipoId: string;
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
    posicion: number;
  }

  const acc = new Map<string, TeamAcc>();
  const ensure = (id: string): TeamAcc => {
    if (!acc.has(id)) acc.set(id, {
      equipoId: id, puntos: 0, jugados: 0,
      ganados: 0, ganados3: 0, ganados2: 0,
      perdidos: 0, perdidos1: 0, perdidos0: 0,
      sets_favor: 0, sets_contra: 0, posicion: 0,
    });
    return acc.get(id)!;
  };

  for (const p of partidos) {
    if (!p.equipo_local_id || !p.equipo_visitante_id) continue;
    const home = ensure(p.equipo_local_id);
    const away = ensure(p.equipo_visitante_id);

    const sL = p.sets_local, sV = p.sets_visitante;
    const totalSets = sL + sV;
    const homeWon = sL > sV;

    home.sets_favor += sL; home.sets_contra += sV;
    away.sets_favor += sV; away.sets_contra += sL;
    home.jugados++; away.jugados++;

    if (homeWon) {
      home.ganados++; away.perdidos++;
      if (isFlat2) {
        home.puntos += 2; away.puntos += 1;
      } else if (totalSets < 5) {
        home.ganados3++; home.puntos += 3; away.perdidos0++;
      } else {
        home.ganados2++; home.puntos += 2; away.perdidos1++; away.puntos += 1;
      }
    } else {
      away.ganados++; home.perdidos++;
      if (isFlat2) {
        away.puntos += 2; home.puntos += 1;
      } else if (totalSets < 5) {
        away.ganados3++; away.puntos += 3; home.perdidos0++;
      } else {
        away.ganados2++; away.puntos += 2; home.perdidos1++; home.puntos += 1;
      }
    }
  }

  const sorted = [...acc.values()].sort((a, b) => {
    if (b.puntos !== a.puntos) return b.puntos - a.puntos;
    if (b.ganados !== a.ganados) return b.ganados - a.ganados;
    const ratioA = a.sets_contra === 0 ? a.sets_favor : a.sets_favor / a.sets_contra;
    const ratioB = b.sets_contra === 0 ? b.sets_favor : b.sets_favor / b.sets_contra;
    return ratioB - ratioA;
  });
  sorted.forEach((r, i) => { r.posicion = i + 1; });

  const equipoIds = sorted.map(r => r.equipoId);
  const { equipos, clubs } = await fetchEquiposWithClubs(supabase, equipoIds);

  const now = new Date().toISOString();
  return sorted.map(a => {
    const equipo = equipos.get(a.equipoId) ?? null;
    const club = equipo ? clubs.get(equipo.club_id) ?? null : null;
    return {
      id: `${grupoId}-${a.equipoId}-${upToJornadaNumero}`,
      grupo_id: grupoId,
      equipo_id: a.equipoId,
      computed_at: now,
      posicion: a.posicion,
      puntos: a.puntos,
      jugados: a.jugados,
      ganados: a.ganados,
      ganados3: a.ganados3,
      ganados2: a.ganados2,
      perdidos: a.perdidos,
      perdidos1: a.perdidos1,
      perdidos0: a.perdidos0,
      sets_favor: a.sets_favor,
      sets_contra: a.sets_contra,
      puntos_favor: 0,
      puntos_contra: 0,
      equipo_nombre: equipo?.nombre_comercial ?? '',
      logo: club ? (club.logo_url ?? club.logo_url_externo) : null,
      color_local: equipo?.color_local ?? null,
    };
  });
}

// ── Internal helpers ──────────────────────────────────────────────────────────

export async function fetchEquiposWithClubs(
  supabase: SupabaseClient,
  equipoIds: string[],
): Promise<{ equipos: Map<string, Equipo>; clubs: Map<string, Club> }> {
  if (equipoIds.length === 0) return { equipos: new Map(), clubs: new Map() };

  const { data: equiposData } = await supabase
    .from('equipos')
    .select('*')
    .in('id', equipoIds);
  const equipos = new Map<string, Equipo>();
  for (const e of (equiposData as Equipo[] | null) ?? []) equipos.set(e.id, e);

  const clubIds = [...new Set([...equipos.values()].map(e => e.club_id))];
  if (clubIds.length === 0) return { equipos, clubs: new Map() };

  const { data: clubsData } = await supabase
    .from('clubes')
    .select('*')
    .in('id', clubIds);
  const clubs = new Map<string, Club>();
  for (const c of (clubsData as Club[] | null) ?? []) clubs.set(c.id, c);

  return { equipos, clubs };
}
