import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { getGrupos } from '@/services/canonical/queries';

export async function GET(req: NextRequest) {
  const faseId = req.nextUrl.searchParams.get('faseId');
  if (!faseId) return NextResponse.json([], { status: 400 });
  try {
    const supabase = await createApiClient(req);
    const rows = await getGrupos(supabase, faseId);
    return NextResponse.json(rows.map(r => ({ id: r.id, nombre: r.nombre })));
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
