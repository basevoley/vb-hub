import { NextRequest, NextResponse } from 'next/server';
import { getDivisiones } from '@/services/fmv/api';

export async function GET(req: NextRequest) {
  const competicionId = req.nextUrl.searchParams.get('competicionId');
  if (!competicionId) return NextResponse.json([], { status: 400 });
  try {
    const data = await getDivisiones(competicionId);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'Error al cargar divisiones' }, { status: 502 });
  }
}
