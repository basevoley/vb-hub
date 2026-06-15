import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncResult } from '../types';
import { fetchClasificacion } from '../fetcher';

export async function syncStandings(supabase: SupabaseClient): Promise<SyncResult> {
  const result: SyncResult = { inserted: 0, updated: 0, errors: [] };

  const { data: groups, error } = await supabase
    .from('fmv_groups')
    .select('fmv_id');

  if (error) {
    result.errors.push(`fmv_groups select: ${error.message}`);
    return result;
  }
  if (!groups || groups.length === 0) return result;

  await Promise.all(groups.map(async ({ fmv_id: groupId }: { fmv_id: string }) => {
    try {
      const clasificacion = await fetchClasificacion(groupId);
      if (clasificacion.length === 0) return;

      // Ensure all clubs exist before inserting standings (FK constraint)
      const clubRows = dedup(
        clasificacion.map(c => ({ fmv_id: c.club_Id, nombre: c.nombre })),
        'fmv_id',
      );
      const { error: clubErr } = await supabase
        .from('fmv_clubs')
        .upsert(clubRows, { onConflict: 'fmv_id' });
      if (clubErr) {
        result.errors.push(`clubs group ${groupId}: ${clubErr.message}`);
        return;
      }

      const rows = dedup(
        clasificacion.map(c => ({
          group_id: groupId, club_id: c.club_Id, equipo_id: c.equipoId,
          nombre: c.nombre, posicion: c.posicion, imagen: c.imagen,
          puntos: c.puntos, jugados: c.jugados,
          ganados: c.ganados, ganados3: c.ganados3, ganados2: c.ganados2,
          perdidos: c.perdidos, perdidos1: c.perdidos1, perdidos0: c.perdidos0,
          sets_a_favor: c.sets_a_favor, sets_en_contra: c.sets_en_contra,
          puntos_a_favor: c.puntos_a_favor, puntos_en_contra: c.puntos_en_contra,
        })),
        'group_id', 'club_id',
      );

      const { error: upsertError, count } = await supabase
        .from('fmv_standings')
        .upsert(rows, { onConflict: 'group_id,club_id' })
        .select('*', { count: 'exact', head: true });
      if (upsertError) result.errors.push(`standings group ${groupId}: ${upsertError.message}`);
      else result.updated += count ?? 0;
    } catch (e) {
      result.errors.push(`standings group ${groupId}: ${String(e)}`);
    }
  }));

  return result;
}

function dedup<T extends Record<string, unknown>>(rows: T[], ...keys: string[]): T[] {
  const seen = new Set<string>();
  return rows.filter(row => {
    const key = keys.map(k => String(row[k])).join('\x00');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
