import { NextRequest, NextResponse } from 'next/server';
import { createApiClient } from '@/lib/supabase/api';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createApiClient(req);
    const { data } = await supabase
      .from('categorias')
      .select('id, nombre, genero, tipo')
      .order('nombre')
      .order('genero');
    return NextResponse.json(data ?? []);
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
