import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { getJornadaActual } from '@/services/canonical/queries';

export async function GET(req: NextRequest) {
  const grupoId = req.nextUrl.searchParams.get('grupoId');
  if (!grupoId) return NextResponse.json({ content: null }, { status: 400 });
  try {
    const supabase = await createApiClient(req);
    const jornada = await getJornadaActual(supabase, grupoId);
    if (!jornada) return NextResponse.json({ content: null }, { status: 404 });
    return NextResponse.json({ content: { id: jornada.id, numero: Number(jornada.numero), fecha: jornada.fecha_teorica } });
  } catch {
    return NextResponse.json({ error: 'Error al cargar jornada actual' }, { status: 502 });
  }
}
