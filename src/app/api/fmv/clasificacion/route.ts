import { NextRequest, NextResponse } from 'next/server';
import { getClasificacion } from '@/services/fmv/api';

export async function GET(req: NextRequest) {
  const grupoId = req.nextUrl.searchParams.get('grupoId');
  if (!grupoId) return NextResponse.json([], { status: 400 });
  try {
    const data = await getClasificacion(grupoId);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'Error al cargar clasificación' }, { status: 502 });
  }
}
