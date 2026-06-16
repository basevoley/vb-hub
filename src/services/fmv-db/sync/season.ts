import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncResult } from '../types';
import {
  fetchTiposCompeticion, fetchCompeticiones, fetchDivisiones,
  fetchFases, fetchGrupos, fetchDatosGrupo, fetchJornadas,
  fetchPartidosByJornada, fetchClasificacion,
} from '../fetcher';

// Throttle only the outbound HTTP calls — never hold a slot while awaiting inner work,
// as nested throttle usage with a shared semaphore causes deadlocks.
function makeSemaphore(limit: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  return async function throttle<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= limit) await new Promise<void>(r => queue.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

export async function syncSeason(
  supabase: SupabaseClient,
  opts: { force?: boolean } = {},
): Promise<SyncResult> {
  const result: SyncResult = { inserted: 0, updated: 0, errors: [] };
  const throttle = makeSemaphore(5);
  const groupSlot = makeSemaphore(10);

  // ── 1. Fetch competition types, find all federadas ──────────────────────
  const tipos = await fetchTiposCompeticion();
  const federadasTipos = tipos.filter(t => t.es_federada === '1');
  if (federadasTipos.length === 0) {
    result.errors.push('No federadas competition type found in FMV response');
    return result;
  }

  await upsert(supabase, 'fmv_competition_types', tipos.map(t => ({
    fmv_id: t.id, nombre: t.nombre,
    es_federada: t.es_federada, tiene_agrupaciones: t.tiene_agrupaciones,
    es_circuito: t.es_circuito,
  })), result);

  // ── 2. Competitions — fetch for every federadas tipo and merge ───────────
  const competiciones = (
    await Promise.all(
      federadasTipos.map(tipo =>
        fetchCompeticiones(tipo.id).then(comps =>
          comps.map(c => ({ ...c, _tipo_id: tipo.id }))
        )
      )
    )
  ).flat();
  await upsert(supabase, 'fmv_competitions', competiciones.map(c => ({
    fmv_id: c.id, tipo_id: c._tipo_id,
    nombre_comp: c.nombre_comp, categoria: c.categoria, sexo: c.sexo,
  })), result);

  // ── 3. Divisions (all competitions in parallel, throttled per HTTP call) ─
  const divisionsByComp = await Promise.all(
    competiciones.map(async comp => {
      try {
        const divisiones = await throttle(() => fetchDivisiones(comp.id));
        return { comp, divisiones };
      } catch (e) {
        result.errors.push(`competition ${comp.id}: ${String(e)}`);
        return { comp, divisiones: [] };
      }
    }),
  );

  await upsert(supabase, 'fmv_season_divisions', divisionsByComp.flatMap(({ comp, divisiones }) =>
    divisiones.map(d => ({ fmv_id: d.id, competition_id: comp.id, nombre: d.nombre })),
  ), result);

  // ── 4. Phases ────────────────────────────────────────────────────────────
  const allDivisiones = divisionsByComp.flatMap(({ divisiones }) => divisiones);

  const fasesByDiv = await Promise.all(
    allDivisiones.map(async div => {
      try {
        const fases = await throttle(() => fetchFases(div.id));
        return { div, fases };
      } catch (e) {
        result.errors.push(`division ${div.id}: ${String(e)}`);
        return { div, fases: [] };
      }
    }),
  );

  await upsert(supabase, 'fmv_phases', fasesByDiv.flatMap(({ div, fases }) =>
    fases.map(f => ({ fmv_id: f.id, season_division_id: div.id, nombre: f.nombre })),
  ), result);

  // ── 5. Groups ────────────────────────────────────────────────────────────
  const allFases = fasesByDiv.flatMap(({ fases }) => fases);

  const gruposByFase = await Promise.all(
    allFases.map(async fase => {
      try {
        const grupos = await throttle(() => fetchGrupos(fase.id));
        const datos = await Promise.all(grupos.map(g => throttle(() => fetchDatosGrupo(g.id))));
        return { fase, grupos, datos };
      } catch (e) {
        result.errors.push(`phase ${fase.id}: ${String(e)}`);
        return { fase, grupos: [], datos: [] };
      }
    }),
  );

  const allGroups = gruposByFase.flatMap(({ fase, grupos, datos }) =>
    grupos.map((g, i) => ({ fmv_id: g.id, phase_id: fase.id, nombre: g.nombre, datos: datos[i] })),
  );

  await upsert(supabase, 'fmv_groups', allGroups.map(g => ({
    fmv_id: g.fmv_id, phase_id: g.phase_id, nombre: g.nombre,
    competicion: g.datos.competicion, division: g.datos.division,
    fase: g.datos.fase, ruta_completa: g.datos.rutaCompleta,
  })), result);

  // ── Season detection (D2) ────────────────────────────────────────────────
  if (!opts.force) {
    const { data: storedGroups } = await supabase.from('fmv_groups').select('fmv_id');
    const storedIds = new Set((storedGroups ?? []).map((r: { fmv_id: string }) => r.fmv_id));
    const fetchedIds = new Set(allGroups.map(g => g.fmv_id));
    const setsMatch = storedIds.size === fetchedIds.size
      && [...fetchedIds].every(id => storedIds.has(id));
    if (storedIds.size > 0 && !setsMatch) {
      return { ...result, newSeasonDetected: true };
    }
  }

  // ── 6. Jornadas + standings + clubs + fixtures (per group) ───────────────
  await Promise.all(allGroups.map(async ({ fmv_id: grupoId }) => groupSlot(async () => {
    try {
      const [jornadas, clasificacion] = await Promise.all([
        throttle(() => fetchJornadas(grupoId)),
        throttle(() => fetchClasificacion(grupoId)),
      ]);

      await upsert(supabase, 'fmv_jornadas', jornadas.map(j => ({
        fmv_id: String(j.id), group_id: grupoId, numero: j.numero, fecha: j.fecha,
      })), result);

      const clubsFromStandings = clasificacion.map(c => ({ fmv_id: c.club_Id, nombre: c.nombre }));
      await upsert(supabase, 'fmv_clubs', clubsFromStandings, result);

      await upsert(supabase, 'fmv_standings', clasificacion.map(c => ({
        group_id: grupoId, club_id: c.club_Id, equipo_id: c.equipoId,
        nombre: c.nombre, posicion: c.posicion, imagen: c.imagen,
        puntos: c.puntos, jugados: c.jugados,
        ganados: c.ganados, ganados3: c.ganados3, ganados2: c.ganados2,
        perdidos: c.perdidos, perdidos1: c.perdidos1, perdidos0: c.perdidos0,
        sets_a_favor: c.sets_a_favor, sets_en_contra: c.sets_en_contra,
        puntos_a_favor: c.puntos_a_favor, puntos_en_contra: c.puntos_en_contra,
      })), result, 'group_id,club_id');

      for (const j of jornadas) {
        try {
          const partidos = await throttle(() => fetchPartidosByJornada(String(j.id)));
          const extraClubs = partidos.flatMap(p => [
            { fmv_id: p.clubLocalId, nombre: p.equipo_local },
            { fmv_id: p.clubVisitanteId, nombre: p.equipo_visitante },
          ]);
          await upsert(supabase, 'fmv_clubs', extraClubs, result);
          await upsert(supabase, 'fmv_fixtures', partidos.map(p => ({
            fmv_id: String(p.id), jornada_id: String(j.id), group_id: grupoId,
            fecha: p.fecha, hora: p.hora, pabellon: p.pabellon, pista: p.pista ?? null,
            club_local_id: p.clubLocalId, club_visitante_id: p.clubVisitanteId,
            equipo_local: p.equipo_local, equipo_visitante: p.equipo_visitante,
            img_local: p.img_local, img_visitante: p.img_visitante,
            sets_local: p.sets_local, sets_visitante: p.sets_visitante,
            puntos_local: p.puntos_local, puntos_visitante: p.puntos_visitante,
            set_scores: buildSetScores(p), finalizado: p.finalizado,
            es_aplazado: p.esAplazado ?? false,
          })), result);
        } catch (e) {
          result.errors.push(`jornada ${j.id}: ${String(e)}`);
        }
      }
    } catch (e) {
      result.errors.push(`group ${grupoId}: ${String(e)}`);
    }
  })));

  return result;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

async function upsert(
  supabase: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  result: SyncResult,
  conflictTarget = 'fmv_id',
) {
  if (rows.length === 0) return;
  // Postgres rejects a single upsert where the same PK appears twice.
  const keys = conflictTarget.split(',').map(k => k.trim());
  const seen = new Set<string>();
  const deduped = rows.filter(row => {
    const key = keys.map(k => String(row[k])).join('\x00');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const { error, count } = await supabase
    .from(table)
    .upsert(deduped, { onConflict: conflictTarget })
    .select('*', { count: 'exact', head: true });
  if (error) result.errors.push(`${table}: ${error.message}`);
  else result.updated += count ?? 0;
}

function buildSetScores(p: {
  puntos_local_juego_1: string; puntos_visitante_juego_1: string;
  puntos_local_juego_2: string; puntos_visitante_juego_2: string;
  puntos_local_juego_3: string; puntos_visitante_juego_3: string;
  puntos_local_juego_4: string; puntos_visitante_juego_4: string;
  puntos_local_juego_5: string; puntos_visitante_juego_5: string;
}) {
  return [1, 2, 3, 4, 5]
    .map(n => ({
      set: n,
      local: Number((p as Record<string, string>)[`puntos_local_juego_${n}`]),
      visitante: Number((p as Record<string, string>)[`puntos_visitante_juego_${n}`]),
    }))
    .filter(s => s.local > 0 || s.visitante > 0);
}
