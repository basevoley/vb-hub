import { NextRequest, NextResponse } from 'next/server';
import { getCompeticiones } from '@/services/fmv/api';

export async function GET(req: NextRequest) {
  const tipoId = req.nextUrl.searchParams.get('tipoId') ?? '1';
  try {
    const data = await getCompeticiones(tipoId);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'Error al cargar categorías' }, { status: 502 });
  }
}
