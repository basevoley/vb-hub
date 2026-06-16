import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { getCompeticiones } from '@/services/canonical/queries';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const federacionId = searchParams.get('federacionId') ?? undefined;
  const categoriaId = searchParams.get('categoriaId') ?? undefined;
  // Resolve current temporada when none is explicitly requested
  let temporadaId = searchParams.get('temporadaId') ?? undefined;

  try {
    const supabase = await createApiClient(req);

    if (!temporadaId) {
      const today = new Date().toISOString().slice(0, 10);
      const { data } = await supabase
        .from('temporadas')
        .select('id')
        .lte('fecha_inicio', today)
        .gte('fecha_fin', today)
        .order('fecha_inicio', { ascending: false })
        .limit(1)
        .single();
      temporadaId = data?.id ?? undefined;
    }

    let rows = await getCompeticiones(supabase, temporadaId);
    if (federacionId) rows = rows.filter(r => r.federacion_id === federacionId);
    if (categoriaId) rows = rows.filter(r => r.categoria_id === categoriaId);

    return NextResponse.json(rows.map(r => ({
      id: r.id,
      nombre: r.nombre,
      categoria_id: r.categoria_id,
      federacion_id: r.federacion_id,
      modalidad: r.modalidad,
      tipo_competicion: r.tipo_competicion,
    })));
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
