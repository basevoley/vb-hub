import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { getCompeticiones } from '@/services/canonical/queries';

export async function GET(req: NextRequest) {
  const temporadaId = req.nextUrl.searchParams.get('temporadaId') ?? undefined;
  const categoriaId = req.nextUrl.searchParams.get('categoriaId') ?? undefined;
  try {
    const supabase = await createApiClient(req);
    let rows = await getCompeticiones(supabase, temporadaId);
    if (categoriaId) rows = rows.filter(r => r.categoria_id === categoriaId);
    return NextResponse.json(rows.map(r => ({
      id: r.id,
      nombre: r.nombre,
      categoria_id: r.categoria_id,
    })));
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
