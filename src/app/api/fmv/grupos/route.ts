import { NextRequest, NextResponse } from 'next/server';
import { getGrupos } from '@/services/fmv/api';

export async function GET(req: NextRequest) {
  const faseId = req.nextUrl.searchParams.get('faseId');
  if (!faseId) return NextResponse.json([], { status: 400 });
  try {
    const data = await getGrupos(faseId);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'Error al cargar grupos' }, { status: 502 });
  }
}
