import { NextRequest, NextResponse } from 'next/server';
import { getFases } from '@/services/fmv/api';

export async function GET(req: NextRequest) {
  const divisionId = req.nextUrl.searchParams.get('divisionId');
  if (!divisionId) return NextResponse.json([], { status: 400 });
  try {
    const data = await getFases(divisionId);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'Error al cargar fases' }, { status: 502 });
  }
}
