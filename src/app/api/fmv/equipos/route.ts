import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';

// Returns all distinct teams registered in any group of a given competition.
export async function GET(req: NextRequest) {
  const competicionId = req.nextUrl.searchParams.get('competicionId');
  if (!competicionId) return NextResponse.json([], { status: 400 });

  try {
    const supabase = await createApiClient(req);

    // competicion → fases → grupos → inscripciones_grupo → equipos → clubes
    const { data: fases } = await supabase
      .from('fases')
      .select('id')
      .eq('competicion_id', competicionId);
    if (!fases?.length) return NextResponse.json([]);

    const { data: grupos } = await supabase
      .from('grupos')
      .select('id')
      .in('fase_id', fases.map(f => f.id));
    if (!grupos?.length) return NextResponse.json([]);

    const { data: inscripciones } = await supabase
      .from('inscripciones_grupo')
      .select('equipo_id')
      .in('grupo_id', grupos.map(g => g.id));
    if (!inscripciones?.length) return NextResponse.json([]);

    const equipoIds = [...new Set(inscripciones.map(i => i.equipo_id))];

    const { data: equipos } = await supabase
      .from('equipos')
      .select('id, nombre_comercial, club_id, color_local')
      .in('id', equipoIds)
      .order('nombre_comercial');
    if (!equipos?.length) return NextResponse.json([]);

    const clubIds = [...new Set(equipos.map(e => e.club_id))];
    const { data: clubes } = await supabase
      .from('clubes')
      .select('id, nombre, logo_url, logo_url_externo')
      .in('id', clubIds);

    const clubMap = new Map((clubes ?? []).map(c => [c.id, c]));

    return NextResponse.json(equipos.map(e => {
      const club = clubMap.get(e.club_id);
      return {
        id: e.id,
        nombre: e.nombre_comercial,
        logo: club?.logo_url ?? club?.logo_url_externo ?? null,
        color_local: e.color_local ?? null,
      };
    }));
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
