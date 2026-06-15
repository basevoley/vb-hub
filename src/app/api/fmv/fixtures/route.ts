import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { getPartidosByJornada } from '@/services/canonical/queries';

function splitFechaHora(fechaReal: string | null): { fecha: string | null; hora: string | null } {
  if (!fechaReal) return { fecha: null, hora: null };
  const d = new Date(fechaReal);
  if (isNaN(d.getTime())) return { fecha: fechaReal, hora: null };
  const fecha = d.toISOString().slice(0, 10);
  const hora = d.toTimeString().slice(0, 5);
  return { fecha, hora };
}

export async function GET(req: NextRequest) {
  const jornadaId = req.nextUrl.searchParams.get('jornadaId');
  if (!jornadaId) return NextResponse.json({ content: [] }, { status: 400 });
  try {
    const supabase = await createApiClient(req);
    const rows = await getPartidosByJornada(supabase, jornadaId);
    const content = rows.map(r => {
      const { fecha, hora } = splitFechaHora(r.fecha_real);
      return {
        id: r.id,
        equipo_local: r.home_nombre,
        equipo_visitante: r.away_nombre,
        img_local: r.home_logo,
        img_visitante: r.away_logo,
        pabellon: r.pabellon,
        fecha,
        hora,
        sets_local: r.sets_local,
        sets_visitante: r.sets_visitante,
        finalizado: r.estado === 'Jugado',
        home_shirt_color: r.home_color_local,
        away_shirt_color: r.away_color_visitante,
      };
    });
    return NextResponse.json({ content });
  } catch {
    return NextResponse.json({ error: 'Error al cargar partidos' }, { status: 502 });
  }
}
