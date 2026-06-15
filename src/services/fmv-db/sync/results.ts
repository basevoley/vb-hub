import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncResult } from '../types';
import { fetchPartidosByJornada, fetchClasificacion } from '../fetcher';

export async function syncResults(supabase: SupabaseClient): Promise<SyncResult> {
  const result: SyncResult = { inserted: 0, updated: 0, errors: [] };
  const today = new Date().toISOString().slice(0, 10);

  // Find fixtures that should be finished but aren't yet recorded as such
  const { data: pending, error: pendingError } = await supabase
    .from('fmv_fixtures')
    .select('fmv_id, jornada_id, group_id')
    .eq('finalizado', false)
    .lte('fecha', today);

  if (pendingError) {
    result.errors.push(`fmv_fixtures select: ${pendingError.message}`);
    return result;
  }
  if (!pending || pending.length === 0) return result;

  type PendingRow = { fmv_id: string; jornada_id: string; group_id: string };
  const jornadaIds = [...new Set(pending.map((r: PendingRow) => r.jornada_id))];
  const groupIds   = [...new Set(pending.map((r: PendingRow) => r.group_id))];
  let anyFixtureUpdated = false;

  // Re-fetch fixtures for each jornada and update finished ones
  await Promise.all(jornadaIds.map(async (jornadaId: string) => {
    try {
      const partidos = await fetchPartidosByJornada(jornadaId);
      const finished = partidos.filter(p => p.finalizado);
      if (finished.length === 0) return;

      const rows = finished.map(p => ({
        fmv_id: String(p.id),
        sets_local: p.sets_local, sets_visitante: p.sets_visitante,
        puntos_local: p.puntos_local, puntos_visitante: p.puntos_visitante,
        set_scores: buildSetScores(p),
        finalizado: true,
        es_aplazado: p.esAplazado ?? false,
      }));
      // Update only — don't overwrite structural fixture fields
      await Promise.all(rows.map(async row => {
        const { error } = await supabase
          .from('fmv_fixtures')
          .update({
            sets_local: row.sets_local, sets_visitante: row.sets_visitante,
            puntos_local: row.puntos_local, puntos_visitante: row.puntos_visitante,
            set_scores: row.set_scores, finalizado: true, es_aplazado: row.es_aplazado,
          })
          .eq('fmv_id', row.fmv_id);
        if (error) result.errors.push(`fixture ${row.fmv_id}: ${error.message}`);
        else { result.updated++; anyFixtureUpdated = true; }
      }));
    } catch (e) {
      result.errors.push(`results jornada ${jornadaId}: ${String(e)}`);
    }
  }));

  // Refresh standings for all affected groups (runs even on fetch errors — standings may be stale)
  if (!anyFixtureUpdated && result.errors.length === 0) return result;
  await Promise.all(groupIds.map(async (groupId: string) => {
    try {
      const clasificacion = await fetchClasificacion(groupId);
      const rows = clasificacion.map(c => ({
        group_id: groupId, club_id: c.club_Id, equipo_id: c.equipoId,
        nombre: c.nombre, posicion: c.posicion, imagen: c.imagen,
        puntos: c.puntos, jugados: c.jugados,
        ganados: c.ganados, ganados3: c.ganados3, ganados2: c.ganados2,
        perdidos: c.perdidos, perdidos1: c.perdidos1, perdidos0: c.perdidos0,
        sets_a_favor: c.sets_a_favor, sets_en_contra: c.sets_en_contra,
        puntos_a_favor: c.puntos_a_favor, puntos_en_contra: c.puntos_en_contra,
      }));
      const { error, count } = await supabase
        .from('fmv_standings')
        .upsert(rows, { onConflict: 'group_id,club_id' })
        .select('*', { count: 'exact', head: true });
      if (error) result.errors.push(`standings group ${groupId}: ${error.message}`);
      else result.updated += count ?? 0;
    } catch (e) {
      result.errors.push(`standings group ${groupId}: ${String(e)}`);
    }
  }));

  return result;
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
