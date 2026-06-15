import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';
import { getFases } from '@/services/canonical/queries';

export async function GET(req: NextRequest) {
  const competicionId = req.nextUrl.searchParams.get('competicionId') ?? req.nextUrl.searchParams.get('divisionId');
  if (!competicionId) return NextResponse.json([], { status: 400 });
  try {
    const supabase = await createApiClient(req);
    const rows = await getFases(supabase, competicionId);
    return NextResponse.json(rows.map(r => ({ id: r.id, nombre: r.nombre })));
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
