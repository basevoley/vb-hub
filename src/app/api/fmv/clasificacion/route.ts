import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { getClasificacion } from '@/services/canonical/queries';

export async function GET(req: NextRequest) {
  const grupoId = req.nextUrl.searchParams.get('grupoId');
  if (!grupoId) return NextResponse.json([], { status: 400 });
  try {
    const supabase = await createApiClient(req);
    const rows = await getClasificacion(supabase, grupoId);
    const content = rows.map(r => ({
      id: r.equipo_id,
      nombre: r.equipo_nombre,
      logo: r.logo ?? null,
      posicion: r.posicion,
      puntos: r.puntos,
    }));
    return NextResponse.json(content);
  } catch {
    return NextResponse.json({ error: 'Error al cargar clasificación' }, { status: 502 });
  }
}
