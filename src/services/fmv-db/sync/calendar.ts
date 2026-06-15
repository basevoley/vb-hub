import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncResult } from '../types';
import { fetchJornadas, fetchPartidosByJornada } from '../fetcher';

export async function syncCalendar(supabase: SupabaseClient): Promise<SyncResult> {
  const result: SyncResult = { inserted: 0, updated: 0, errors: [] };
  const today = new Date().toISOString().slice(0, 10);

  // Find all distinct group_ids that have upcoming jornadas
  const { data: upcoming, error: upcomingError } = await supabase
    .from('fmv_jornadas')
    .select('fmv_id, group_id')
    .gte('fecha', today);

  if (upcomingError) {
    result.errors.push(`fmv_jornadas select: ${upcomingError.message}`);
    return result;
  }
  if (!upcoming || upcoming.length === 0) return result;

  const groupIds = [...new Set(upcoming.map((r: { group_id: string }) => r.group_id))];

  // Re-fetch jornadas for each group — catches reschedules, postponements
  await Promise.all(groupIds.map(async (groupId: string) => {
    try {
      const jornadas = await fetchJornadas(groupId);
      const rows = jornadas.map(j => ({
        fmv_id: String(j.id), group_id: groupId, numero: j.numero, fecha: j.fecha,
      }));
      const { error, count } = await supabase
        .from('fmv_jornadas')
        .upsert(rows, { onConflict: 'fmv_id' })
        .select('*', { count: 'exact', head: true });
      if (error) result.errors.push(`jornadas group ${groupId}: ${error.message}`);
      else result.updated += count ?? 0;

      // Re-fetch fixtures for upcoming jornadas only, never overwrite finished ones
      const upcomingJornadas = jornadas.filter(j => j.fecha >= today);
      await Promise.all(upcomingJornadas.map(async j => {
        try {
          const partidos = await fetchPartidosByJornada(String(j.id));
          const unfinished = partidos.filter(p => !p.finalizado);
          if (unfinished.length === 0) return;

          const fixtureRows = unfinished.map(p => ({
            fmv_id: String(p.id),
            jornada_id: String(j.id),
            group_id: groupId,
            fecha: p.fecha, hora: p.hora,
            pabellon: p.pabellon, pista: p.pista ?? null,
            club_local_id: p.clubLocalId, club_visitante_id: p.clubVisitanteId,
            equipo_local: p.equipo_local, equipo_visitante: p.equipo_visitante,
            img_local: p.img_local, img_visitante: p.img_visitante,
            sets_local: p.sets_local, sets_visitante: p.sets_visitante,
            puntos_local: p.puntos_local, puntos_visitante: p.puntos_visitante,
            finalizado: false, es_aplazado: p.esAplazado ?? false,
          }));
          const { error: fErr, count: fCount } = await supabase
            .from('fmv_fixtures')
            .upsert(fixtureRows, { onConflict: 'fmv_id' })
            .select('*', { count: 'exact', head: true });
          if (fErr) result.errors.push(`fixtures jornada ${j.id}: ${fErr.message}`);
          else result.updated += fCount ?? 0;
        } catch (e) {
          result.errors.push(`fixtures jornada ${j.id}: ${String(e)}`);
        }
      }));
    } catch (e) {
      result.errors.push(`calendar group ${groupId}: ${String(e)}`);
    }
  }));

  return result;
}
